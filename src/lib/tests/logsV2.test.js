jest.dontMock('../logsV2');
jest.mock('axios');
const logsV2 = require('../logsV2');

const NOW = Date.parse('2026-12-19T15:00:00Z');

describe('periods and plan', () => {
  it('locks the periods the plan does not reach', () => {
    const locked = days => logsV2.periodOptions(days).filter(p => p.locked).map(p => p.id);
    expect(locked(1)).toEqual(['3d', '7d', '14d', '28d']);
    expect(locked(7)).toEqual(['14d', '28d']);
    expect(locked(14)).toEqual(['28d']);
    expect(locked(28)).toEqual([]);
    expect(locked(undefined)).toEqual(['3d', '7d', '14d', '28d']);
    expect(locked('x')).toEqual(['3d', '7d', '14d', '28d']);
  });

  it('knows the widest period of a plan and refuses a locked one', () => {
    expect(logsV2.widestPeriod(1)).toBe('24h');
    expect(logsV2.widestPeriod(7)).toBe('7d');
    expect(logsV2.widestPeriod(28)).toBe('28d');
    expect(logsV2.isPeriodAllowed('7d', 1)).toBe(false);
    expect(logsV2.isPeriodAllowed('7d', 7)).toBe(true);
    expect(logsV2.isPeriodAllowed('nope', 28)).toBe(false);
  });

  it('writes the upgrade line from what the API says', () => {
    expect(logsV2.upgradeText({ retentionDays: 1, upgrade: { name: 'MVP', days: 7 } })).toBe('Your plan shows the last 24 hours of logs. MVP shows 7 days.');
    expect(logsV2.upgradeText({ retentionDays: 7, upgrade: { name: 'Pay As You Go', days: 14 } })).toBe('Your plan shows the last 7 days of logs. Pay As You Go shows 14 days.');
    expect(logsV2.upgradeText({ retentionDays: 28, upgrade: null })).toBe(null);
    expect(logsV2.upgradeText(null)).toBe(null);
  });
});

describe('buildParams', () => {
  it('sends only the filters that are set, as plain values', () => {
    expect(logsV2.buildParams(logsV2.DEFAULT_FILTERS, NOW)).toEqual({ from: NOW - 86400000, to: NOW });
    expect(logsV2.buildParams({ type: 'access', period: '1h', status: '5xx', method: 'POST', slowerThan: '1000', q: '  checkout ' }, NOW))
      .toEqual({ from: NOW - 3600000, to: NOW, type: 'access', status: '5xx', method: 'POST', slowerThan: '1000', q: 'checkout' });
    const long = logsV2.buildParams({ period: '7d', q: 'x'.repeat(500) }, NOW);
    expect(long.q.length).toBe(100);
    Object.values(long).forEach(v => expect(['string', 'number']).toContain(typeof v));
  });

  it('falls back to 24 hours for a period it does not know', () => {
    expect(logsV2.buildParams({ period: 'forever' }, NOW).from).toBe(NOW - 86400000);
  });
});

describe('formatting', () => {
  it('formats counts, durations, sizes and rates', () => {
    expect([0, 999, 9999, 12345, 250000, 1500000, 25000000].map(logsV2.formatCount)).toEqual(['0', '999', '9999', '12.3K', '250K', '1.5M', '25M']);
    expect([0, 12.4, 999, 1000, 2500, 12000].map(logsV2.formatDuration)).toEqual(['0 ms', '12 ms', '999 ms', '1.0 s', '2.5 s', '12 s']);
    expect([0, 1023, 1024, 1048576].map(logsV2.formatBytes)).toEqual(['0 B', '1023 B', '1.0 KB', '1.0 MB']);
    expect([0, 0.0001, 0.012, 0.5].map(logsV2.formatPercent)).toEqual(['0%', '<0.1%', '1.2%', '50%']);
    expect([undefined, null, NaN, 'x'].map(logsV2.formatCount)).toEqual(['-', '-', '-', '-']);
    expect(logsV2.formatDuration(undefined)).toBe('-');
    expect(logsV2.formatTime('x')).toBe('-');
  });

  it('shows the day on the chart axis when the chart covers more than half a day', () => {
    const t = new Date(2026, 11, 19, 15, 15).getTime();
    expect(logsV2.formatAxis(t, 60000, 3600000)).toBe('15:15');
    expect(logsV2.formatAxis(t, 720000, 86400000)).toBe('Dec 19 15:15');
    expect(logsV2.formatAxis(t, 3600000, 3 * 86400000)).toBe('Dec 19 15:00');
    expect(logsV2.formatAxis(t, 86400000, 28 * 86400000)).toBe('Dec 19');
  });

  it('colours by status and type', () => {
    expect([200, 304, 404, 500].map(logsV2.statusTone)).toEqual(['ok', 'ok', 'warning', 'error']);
    expect(logsV2.rowTone({ type: 'error' })).toBe('error');
    expect(logsV2.rowTone({ type: 'info' })).toBe('ok');
    expect(logsV2.rowTone({ type: 'access', status: 503 })).toBe('error');
  });

  it('treats log content as text, whatever it holds', () => {
    const evil = '<img src=x onerror=alert(1)>';
    expect(logsV2.rowText({ type: 'access', route: evil })).toBe(evil);
    expect(logsV2.rowText({ type: 'error', message: evil })).toBe(evil);
    expect(logsV2.rowText({ type: 'info' })).toBe('');
    expect(logsV2.rowText({ type: 'info', message: { a: 1 } })).toBe('[object Object]');
  });
});

describe('chart', () => {
  it('rounds the vertical scale to whole requests', () => {
    expect(logsV2.yAxis(0)).toEqual({ max: 1, ticks: [0, 1] });
    expect(logsV2.yAxis(1)).toEqual({ max: 1, ticks: [0, 1] });
    expect(logsV2.yAxis(3)).toEqual({ max: 3, ticks: [0, 1, 2, 3] });
    expect(logsV2.yAxis(10)).toEqual({ max: 10, ticks: [0, 5, 10] });
    expect(logsV2.yAxis(287)).toEqual({ max: 300, ticks: [0, 100, 200, 300] });
    expect(logsV2.yAxis(45210)).toEqual({ max: 60000, ticks: [0, 20000, 40000, 60000] });
  });

  it('stacks the errors under the rest and never draws taller than the plot', () => {
    const m = logsV2.chartModel({ bars: [{ t: 1, n: 100, e: 10 }, { t: 2, n: 50, e: 50 }, { t: 3, n: 0, e: 0 }, { t: 4, n: 1, e: 5 }] }, 120);
    expect(m.axis.max).toBe(100);
    expect(m.bars.map(b => b.height)).toEqual([120, 60, 0, 2]);
    expect(m.bars.map(b => b.errorHeight)).toEqual([12, 60, 0, 2]);
    m.bars.forEach(b => {
      expect(b.okHeight + b.errorHeight).toBe(b.height);
      expect(b.e).toBeLessThanOrEqual(b.n);
    });
    expect(logsV2.chartModel(null, 120).bars).toEqual([]);
  });

  it('marks the time axis at round local times, at most six', () => {
    const day = Array.from({ length: 96 }, (_, i) => ({ t: new Date(2026, 11, 19, 15, 0).getTime() + i * 900000 }));
    const ticks = logsV2.axisTicks(day, 900000);
    expect(ticks.map(t => t.i)).toEqual([12, 36, 60, 84]);
    expect(ticks.map(t => t.label)).toEqual(['18:00', 'Dec 20', '06:00', '12:00']);
    const hour = Array.from({ length: 60 }, (_, i) => ({ t: new Date(2026, 11, 19, 14, 7).getTime() + i * 60000 }));
    expect(logsV2.axisTicks(hour, 60000).map(t => t.label)).toEqual(['14:10', '14:20', '14:30', '14:40', '14:50', '15:00']);
    const month = Array.from({ length: 28 }, (_, i) => ({ t: new Date(2026, 10, 22).getTime() + i * 86400000 }));
    const monthTicks = logsV2.axisTicks(month, 86400000);
    expect(monthTicks.length).toBeLessThanOrEqual(6);
    monthTicks.forEach(t => expect(t.label).toMatch(/^(Nov|Dec) \d+$/));
    expect(logsV2.axisTicks([], 60000)).toEqual([]);
  });

  it('names the time of a bar and of the whole period', () => {
    expect(logsV2.formatRange(new Date(2026, 11, 19, 15, 15).getTime(), 900000)).toBe('Dec 19, 15:15 – 15:30');
    expect(logsV2.formatRange(new Date(2026, 11, 19).getTime(), 86400000)).toBe('Dec 19');
    expect(logsV2.formatPeriod(new Date(2026, 11, 20, 15, 1).getTime(), new Date(2026, 11, 21, 15, 1).getTime())).toBe('Dec 20, 15:01 – Dec 21, 15:01');
    expect(logsV2.formatPeriod(new Date(2026, 11, 21, 14, 1).getTime(), new Date(2026, 11, 21, 15, 1).getTime())).toBe('Dec 21, 14:01 – 15:01');
  });
});

describe('request filters', () => {
  it('apply in All and Access only, and are not sent from the other tabs', () => {
    expect(['all', 'access', 'info', 'error', 'system'].map(logsV2.requestFiltersApply)).toEqual([true, true, false, false, false]);
    const f = { type: 'error', period: '24h', status: 'errors', method: 'POST', slowerThan: '500', q: 'boom' };
    expect(logsV2.buildParams(f, NOW)).toEqual({ from: NOW - 86400000, to: NOW, type: 'error', q: 'boom' });
    expect(logsV2.hasAccessOnlyFilter(f)).toBe(false);
    expect(logsV2.hasAccessOnlyFilter(Object.assign({}, f, { type: 'all' }))).toBe(true);
    expect(logsV2.listIsRequests({ type: 'all', status: '' })).toBe(false);
    expect(logsV2.listIsRequests({ type: 'all', status: '5xx' })).toBe(true);
    expect(logsV2.listIsRequests({ type: 'access' })).toBe(true);
  });

  it('asks the numbers for the same search without the text and the type', () => {
    expect(logsV2.summaryParams({ type: 'access', period: '1h', status: '4xx', method: 'GET', slowerThan: '1000', q: 'x' }, NOW))
      .toEqual({ from: NOW - 3600000, to: NOW, status: '4xx', method: 'GET', slowerThan: '1000' });
    expect(logsV2.summaryParams({ type: 'all', period: '24h', q: 'x' }, NOW)).toEqual({ from: NOW - 86400000, to: NOW });
  });

  it('offers every method the API knows', () => {
    expect(logsV2.METHOD_OPTIONS.map(o => o.id)).toEqual(['', 'GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS', 'HEAD', 'OTHER']);
    expect(logsV2.SLOW_OPTIONS.map(o => o.id)).toEqual(['', '500', '1000', '3000']);
  });
});

describe('listCount', () => {
  const sum = (total, extra) => Object.assign({ summary: { total }, partial: false, filters: { applied: [], ignored: [] } }, extra);
  const access = { type: 'access', q: '' };

  it('says "X of Y" only when Y is exact', () => {
    expect(logsV2.listCount(100, false, access, sum(287))).toBe('Showing 100 of 287 access logs');
    expect(logsV2.listCount(287, true, access, sum(287))).toBe('287 access logs');
    expect(logsV2.listCount(12000, false, { type: 'all', status: '5xx' }, sum(45210))).toBe('Showing 12,000 of 45,210 access logs');
  });

  it('counts what is on the screen when the total is not exact', () => {
    expect(logsV2.listCount(100, false, { type: 'access', q: 'login' }, sum(287))).toBe('100 access logs loaded');
    expect(logsV2.listCount(100, false, access, sum(287, { partial: true }))).toBe('100 access logs loaded');
    expect(logsV2.listCount(100, false, access, sum(287, { filters: { applied: [], ignored: ['path'] } }))).toBe('100 access logs loaded');
    expect(logsV2.listCount(100, false, access, null)).toBe('100 access logs loaded');
    expect(logsV2.listCount(100, false, { type: 'all' }, sum(287))).toBe('100 logs loaded');
    expect(logsV2.listCount(1, true, { type: 'error' }, sum(287))).toBe('1 log');
  });
});

describe('messages', () => {
  it('puts each frame of a one-line stack trace on its own line', () => {
    const one = 'Error: boom at f (/app/main.js:10:5) at g (/app/x.js:3:1) at process (node:internal/x:1:2)';
    expect(logsV2.formatMessage(one)).toBe('Error: boom\n    at f (/app/main.js:10:5)\n    at g (/app/x.js:3:1)\n    at process (node:internal/x:1:2)');
    expect(logsV2.formatMessage('Login failed at the gate')).toBe('Login failed at the gate');
    expect(logsV2.formatMessage('Error: x at f (/a.js:1:2)')).toBe('Error: x at f (/a.js:1:2)');
    expect(logsV2.formatMessage('a\n  at b (/a.js:1:2) at c (/b.js:3:4)')).toBe('a\n  at b (/a.js:1:2) at c (/b.js:3:4)');
    expect(logsV2.formatMessage(undefined)).toBe('');
  });

  it('writes exact counts and the line under the list at the plan limit', () => {
    expect([0, 999, 1000, 1234567].map(logsV2.formatNumber)).toEqual(['0', '999', '1,000', '1,234,567']);
    expect(logsV2.cutText({ retentionDays: 1, upgrade: { name: 'MVP', days: 7 } })).toBe('That is as far back as your plan goes. MVP shows 7 days.');
    expect(logsV2.cutText({ retentionDays: 28, upgrade: null })).toBe(null);
  });
});

describe('gapMessage', () => {
  it('says what is being prepared and what failed', () => {
    expect(logsV2.gapMessage([])).toEqual([]);
    expect(logsV2.gapMessage(undefined)).toEqual([]);
    const out = logsV2.gapMessage([{ day: '2026-12-17', state: 'preparing' }, { day: '2026-12-19', state: 'failed', source: 'recent' }, { day: '2026-12-10', state: 'failed' }]);
    expect(out.map(o => o.kind)).toEqual(['preparing', 'failed', 'failed']);
    expect(out[0].days).toEqual(['2026-12-17']);
    expect(out[2].text).toContain('2026-12-10');
  });
});

describe('errors', () => {
  it('never shows what the server said, only a fixed sentence', () => {
    const err = status => ({ response: { status, data: { error: 'internal detail s3://bucket' } } });
    [400, 401, 403, 429, 500, 503].forEach(s => {
      expect(logsV2.errorMessage(err(s))).not.toContain('bucket');
      expect(logsV2.exportErrorMessage(err(s))).not.toContain('bucket');
    });
    expect(logsV2.errorMessage(new Error('Network Error s3://bucket'))).toBe('Logs are temporarily unavailable. Try again in a moment.');
  });
});

describe('plan limit', () => {
  const DAY = 24 * 3600000;
  it('the list ends at the plan limit only when the window starts where the plan stops', () => {
    const now = new Date(2026, 11, 21, 15, 48).getTime();
    expect(logsV2.reachesPlanLimit(now - DAY, now, 1)).toBe(true);
    expect(logsV2.reachesPlanLimit(now - 3600000, now, 1)).toBe(false);
    expect(logsV2.reachesPlanLimit(now - 3 * DAY, now, 7)).toBe(false);
    expect(logsV2.reachesPlanLimit(now - 7 * DAY, now, 7)).toBe(true);
    expect(logsV2.reachesPlanLimit(now - DAY, now, undefined)).toBe(true);
    expect(logsV2.reachesPlanLimit(undefined, now, 7)).toBe(false);
  });
});

describe('window of time', () => {
  const HOUR = 3600000;
  const DAY = 24 * HOUR;
  const now = new Date(2026, 11, 21, 15, 48).getTime();
  const base = Object.assign({}, logsV2.DEFAULT_FILTERS);
  const at = (d, h = 0, m = 0) => new Date(2026, 11, d, h, m).getTime();

  it('a period ends now, or where the arrows left it', () => {
    expect(logsV2.windowOf(base, now)).toEqual({ from: now - DAY, to: now });
    expect(logsV2.windowOf(Object.assign({}, base, { end: now - DAY }), now)).toEqual({ from: now - 2 * DAY, to: now - DAY });
    expect(logsV2.windowOf(Object.assign({}, base, { end: now + DAY }), now)).toEqual({ from: now - DAY, to: now });
    expect(logsV2.buildParams(Object.assign({}, base, { period: '1h', end: now - HOUR }), now)).toMatchObject({ from: now - 2 * HOUR, to: now - HOUR });
  });

  it('a custom range keeps its dates, never past now', () => {
    const custom = Object.assign({}, base, { period: 'custom', from: at(20, 14), to: at(20, 15) });
    expect(logsV2.windowOf(custom, now)).toEqual({ from: at(20, 14), to: at(20, 15) });
    expect(logsV2.windowOf(Object.assign({}, custom, { to: at(22) }), now)).toEqual({ from: at(20, 14), to: now });
    expect(logsV2.buildParams(custom, now)).toMatchObject({ from: at(20, 14), to: at(20, 15) });
  });

  it('the arrows move the window by its length, and stop at now and at the plan', () => {
    const back = logsV2.shiftWindow(base, -1, now);
    expect(back.end).toBe(now - DAY);
    expect(logsV2.isLive(back, now)).toBe(false);
    expect(logsV2.shiftWindow(back, 1, now).end).toBe(null);
    expect(logsV2.canShift(base, 1, now, 7)).toBe(false);
    expect(logsV2.canShift(back, 1, now, 7)).toBe(true);
    expect(logsV2.canShift(base, -1, now, 7)).toBe(true);
    expect(logsV2.canShift(base, -1, now, 1)).toBe(false);
    const custom = Object.assign({}, base, { period: 'custom', from: at(20, 14), to: at(20, 15) });
    expect(logsV2.shiftWindow(custom, -1, now)).toMatchObject({ from: at(20, 13), to: at(20, 14) });
    const late = Object.assign({}, base, { period: 'custom', from: at(21, 14), to: at(21, 15) });
    expect(logsV2.shiftWindow(late, 1, now)).toMatchObject({ from: now - HOUR, to: now });
  });

  it('names a live period by the menu and any other window by its dates', () => {
    expect(logsV2.periodLabel(base, now)).toBe('Last 24 hours');
    expect(logsV2.periodLabel(Object.assign({}, base, { period: '1h', end: at(20, 15) }), now)).toBe('Dec 20, 14:00 – 15:00');
    expect(logsV2.periodLabel(Object.assign({}, base, { period: 'custom', from: at(15), to: at(22) }), now)).toBe('Dec 15 – Dec 21');
    expect(logsV2.periodLabel(Object.assign({}, base, { period: 'custom', from: at(20), to: at(21) }), now)).toBe('Dec 20');
    expect(logsV2.formatSpan(at(19, 15, 48), at(20, 15, 48))).toBe('Dec 19, 15:48 – Dec 20, 15:48');
  });
});

describe('hours of the duration and the routes', () => {
  const at = (d, h = 0, m = 0) => new Date(2026, 11, d, h, m).getTime();
  it('names the whole hours only when they are noticeably more than the window', () => {
    const span = logsV2.hourSpan(at(19, 14, 10), at(19, 14, 21));
    expect(span.to - span.from).toBe(3600000);
    expect(span.from).toBeLessThanOrEqual(at(19, 14, 10));
    expect(logsV2.hourSpan(at(19, 14), at(19, 15))).toBe(null);
    expect(logsV2.hourSpan(at(20, 16, 38), at(21, 16, 38))).toBe(null);
    expect(logsV2.hourSpan(undefined, at(21))).toBe(null);
  });
});

describe('calendar', () => {
  const now = new Date(2026, 11, 21, 15, 48).getTime();
  const at = (d, h = 0, m = 0) => new Date(2026, 11, d, h, m).getTime();

  it('shows six weeks from the Sunday before the first day', () => {
    const grid = logsV2.monthGrid(2026, 11);
    expect(grid.length).toBe(42);
    expect(new Date(grid[0]).getDay()).toBe(0);
    expect(grid.indexOf(at(1))).toBe(new Date(2026, 11, 1).getDay());
    expect(logsV2.monthLabel(2026, 11)).toBe('December 2026');
  });

  it('reads times of day', () => {
    expect(logsV2.parseClock('14:30')).toBe(14 * 60 + 30);
    expect(logsV2.parseClock(' 9:05 ')).toBe(9 * 60 + 5);
    expect(logsV2.parseClock('24:00')).toBe(null);
    expect(logsV2.parseClock('12:60')).toBe(null);
    expect(logsV2.parseClock('noon')).toBe(null);
    expect(logsV2.formatClock(at(20, 7, 5))).toBe('07:05');
  });

  it('makes a custom range: 23:59 ends the day, the start stays inside the plan, empty ranges are refused', () => {
    expect(logsV2.customWindow(at(15), '00:00', at(21), '23:59', now, 28)).toEqual({ period: 'custom', from: at(15), to: at(22), end: null });
    expect(logsV2.customWindow(at(20), '14:00', at(20), '15:00', now, 28)).toEqual({ period: 'custom', from: at(20, 14), to: at(20, 15), end: null });
    const clamped = logsV2.customWindow(at(10), '00:00', at(20), '23:59', now, 7);
    expect(clamped.from).toBe(Math.ceil((now - 7 * 24 * 3600000) / 60000) * 60000);
    expect(logsV2.customWindow(at(20), '15:00', at(20), '15:00', now, 28)).toBe(null);
    expect(logsV2.customWindow(at(22), '00:00', at(23), '23:59', now, 28)).toBe(null);
    expect(logsV2.customWindow(at(20), '25:00', at(20), '15:00', now, 28)).toBe(null);
  });
});

describe('new logs while the screen is open', () => {
  const now = Date.UTC(2026, 11, 22, 14, 0, 0);

  it('counts from the newest log on the screen, or from a minute before the list was loaded', () => {
    expect(logsV2.freshSince([{ t: 500 }, { t: 400 }], now)).toBe(500);
    expect(logsV2.freshSince([], now)).toBe(now - 60000);
    expect(logsV2.freshSince(undefined, now)).toBe(now - 60000);
  });

  it('asks with the filters of the list and its own start, not the window', () => {
    const filters = Object.assign({}, logsV2.DEFAULT_FILTERS, { type: 'access', status: 'errors', method: 'POST', q: ' boom ' });
    expect(logsV2.freshParams(filters, now, 123)).toEqual({ type: 'access', status: 'errors', method: 'POST', q: 'boom', since: 123 });
    expect(logsV2.freshParams(logsV2.DEFAULT_FILTERS, now, 5)).toEqual({ since: 5 });
    // Request filters do not apply to the other types.
    expect(logsV2.freshParams(Object.assign({}, logsV2.DEFAULT_FILTERS, { type: 'error', status: 'errors' }), now, 5)).toEqual({ type: 'error', since: 5 });
  });

  it('says how many, and nothing when there is none', () => {
    expect(logsV2.freshLabel(0, false)).toBe(null);
    expect(logsV2.freshLabel(undefined, false)).toBe(null);
    expect(logsV2.freshLabel(1, false)).toBe('1 new log');
    expect(logsV2.freshLabel(12, false)).toBe('12 new logs');
    expect(logsV2.freshLabel(100, true)).toBe('100+ new logs');
  });

  it('says how long ago the list was complete', () => {
    expect(logsV2.agoLabel(now, now)).toBe('Updated just now');
    expect(logsV2.agoLabel(now - 9000, now)).toBe('Updated just now');
    expect(logsV2.agoLabel(now - 25000, now)).toBe('Updated 20 s ago');
    expect(logsV2.agoLabel(now - 59000, now)).toBe('Updated 50 s ago');
    expect(logsV2.agoLabel(now - 61000, now)).toBe('Updated 1 min ago');
    expect(logsV2.agoLabel(now - 3 * 3600000, now)).toBe('Updated 3 h ago');
    expect(logsV2.agoLabel(now + 5000, now)).toBe('Updated just now');
    expect(logsV2.agoLabel(null, now)).toBe('');
  });

  it('finds the big days in the numbers, before the list reaches them', () => {
    expect(logsV2.preparingDays(null)).toEqual([]);
    expect(logsV2.preparingDays({ days: [{ day: '2026-12-21', source: 'recent' }, { day: '2026-12-19', source: 'preparing' }, { day: '2026-12-18', source: 'preparing' }, { day: '2026-12-17', source: 'derived' }] })).toEqual(['2026-12-19', '2026-12-18']);
  });
});

describe('locked periods and the search limit', () => {
  it('a locked period names the plan that shows it', () => {
    const by = days => logsV2.periodOptions(days).filter(o => o.locked).map(o => o.id + ':' + o.plan);
    expect(by(1)).toEqual(['3d:MVP', '7d:MVP', '14d:Pay As You Go', '28d:Dedicated']);
    expect(by(7)).toEqual(['14d:Pay As You Go', '28d:Dedicated']);
    expect(by(14)).toEqual(['28d:Dedicated']);
    expect(by(28)).toEqual([]);
    expect(logsV2.periodOptions(7).filter(o => !o.locked).every(o => o.plan === undefined)).toBe(true);
  });

  it('says how much a search looked at and what to do next', () => {
    expect(logsV2.scanLimitText({ rows: 2000000 }, false)).toBe('This search looked at the newest 2,000,000 logs of the period and found nothing. Choose a shorter period or add a filter to search older logs.');
    expect(logsV2.scanLimitText({ rows: 2000000 }, true)).toContain('logs of the period. Choose a shorter period');
    expect(logsV2.scanLimitText(null, true)).toContain('the newest logs of the period.');
  });
});
