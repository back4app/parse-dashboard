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
    // In Live a failure is of a type of log, not of the most recent days.
    const failedNow = [{ day: '2026-12-19', state: 'failed', source: 'recent' }];
    expect(logsV2.gapMessage(failedNow)[0].text).toBe('The most recent logs could not be loaded right now. Older logs are shown; try again in a moment.');
    expect(logsV2.gapMessage(failedNow, 'history')[0].text).toBe('The most recent logs could not be loaded right now. Older logs are shown; try again in a moment.');
    expect(logsV2.gapMessage(failedNow, 'live')).toEqual([{ kind: 'failed', text: 'Some of the logs could not be loaded right now, so this list may be incomplete. Refresh in a moment.' }]);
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

describe('the three pages: Live, History and Exports', () => {
  const now = Date.UTC(2026, 11, 23, 15, 30, 0);

  it('Live goes back the same on every plan; History and Exports as far as the plan shows, or not at all', () => {
    expect(logsV2.liveDaysOf({ liveDays: 7 })).toBe(7);
    expect(logsV2.liveDaysOf({})).toBe(7);
    expect(logsV2.liveDaysOf(null)).toBe(7);
    expect(logsV2.historyDaysOf({ historyDays: 0, retentionDays: 1 })).toBe(0);
    expect(logsV2.historyDaysOf({ historyDays: 14, retentionDays: 14 })).toBe(14);
    expect(logsV2.historyDaysOf(null)).toBe(0);
    // An API that does not say it yet: what the plan shows, and nothing on the free plan.
    expect(logsV2.historyDaysOf({ retentionDays: 1 })).toBe(0);
    expect(logsV2.historyDaysOf({ retentionDays: 28 })).toBe(28);
    expect(logsV2.viewDays({ liveDays: 7, historyDays: 28 }, 'live')).toBe(7);
    expect(logsV2.viewDays({ liveDays: 7, historyDays: 28 }, 'history')).toBe(28);
    expect(logsV2.viewDays({ liveDays: 7, historyDays: 0 }, 'exports')).toBe(0);
  });

  it('Live shows all it holds and History opens on the last 3 days; every request says its page', () => {
    expect(logsV2.defaultFilters('live')).toEqual(Object.assign({}, logsV2.DEFAULT_FILTERS, { period: '7d' }));
    expect(logsV2.defaultFilters('history')).toEqual(Object.assign({}, logsV2.DEFAULT_FILTERS, { period: '3d' }));
    expect(logsV2.defaultFilters('live')).not.toBe(logsV2.DEFAULT_FILTERS);
    expect(logsV2.isPeriodAllowed(logsV2.defaultFilters('history').period, 7)).toBe(true);
    // Live never sends a window: the server sets it, so every screen of the app asks the same question.
    const asked = { from: 1, to: 2, type: 'access', q: 'x' };
    expect(logsV2.viewParams('live', asked)).toEqual({ type: 'access', q: 'x', view: 'live' });
    expect(asked).toEqual({ from: 1, to: 2, type: 'access', q: 'x' });
    expect(logsV2.viewParams('history', { from: 1, to: 2 })).toEqual({ from: 1, to: 2, view: 'history' });
    expect(logsV2.viewParams(undefined, { from: 1 })).toEqual({ from: 1 });
    expect(Object.keys(logsV2.VIEWS)).toEqual(['live', 'history', 'exports']);
    expect(logsV2.VIEWS.history).toEqual({ id: 'history', label: 'History', path: 'logs/history' });
  });

  it('Live: the other type tabs of a whole list are filtered on the screen, while the list was seen complete a moment ago', () => {
    const rows = [{ type: 'error', t: 5, message: 'e' }, { type: 'access', t: 4, route: '/a' }, { type: 'system', t: 3, message: 's' }, { type: 'access', t: 2, route: '/b' }];
    const all = logsV2.defaultFilters('live');
    const settled = { loading: false, rows, done: true, error: null, capped: false, limit: null, busy: false, gaps: [] };
    expect(logsV2.isWholeList(all, settled)).toBe(true);
    // Not whole: another tab, a request filter, more pages, a list cut short or missing something.
    expect(logsV2.isWholeList(Object.assign({}, all, { type: 'access' }), settled)).toBe(false);
    expect(logsV2.isWholeList(Object.assign({}, all, { status: 'errors' }), settled)).toBe(false);
    expect(logsV2.isWholeList(Object.assign({}, all, { method: 'GET' }), settled)).toBe(false);
    expect(logsV2.isWholeList(Object.assign({}, all, { slowerThan: '500' }), settled)).toBe(false);
    [{ done: false }, { error: 'x' }, { capped: true }, { limit: { rows: 1 } }, { busy: true }, { gaps: [{ day: '2026-12-19', state: 'failed', source: 'recent' }] }]
      .forEach(over => expect(logsV2.isWholeList(all, Object.assign({}, settled, over))).toBe(false));
    expect(logsV2.isWholeList(all, null)).toBe(false);
    // A search text is part of the whole list: the server applied it to every type.
    expect(logsV2.isWholeList(Object.assign({}, all, { q: 'boom' }), settled)).toBe(true);

    const whole = { q: '', rows, at: NOW };
    const tab = (type, over) => Object.assign({}, all, { type }, over);
    expect(logsV2.rowsOfType(whole, tab('access'), NOW + 1000)).toEqual([rows[1], rows[3]]);
    expect(logsV2.rowsOfType(whole, tab('error'), NOW + 1000)).toEqual([rows[0]]);
    expect(logsV2.rowsOfType(whole, tab('info'), NOW + 1000)).toEqual([]);
    expect(logsV2.rowsOfType(whole, tab('all'), NOW + 1000)).toBe(rows);
    expect(logsV2.rowsOfType(whole, tab('access', { q: '  ' }), NOW + 1000)).toEqual([rows[1], rows[3]]);
    // Asked from the server: another text, a request filter where it applies, a list seen too long ago, no list.
    expect(logsV2.rowsOfType(whole, tab('access', { q: 'x' }), NOW + 1000)).toBe(null);
    expect(logsV2.rowsOfType(whole, tab('access', { status: '5xx' }), NOW + 1000)).toBe(null);
    expect(logsV2.rowsOfType(whole, tab('all', { method: 'POST' }), NOW + 1000)).toBe(null);
    expect(logsV2.rowsOfType(whole, tab('access'), NOW + logsV2.WHOLE_FRESH_MS + 1)).toBe(null);
    expect(logsV2.rowsOfType(whole, tab('access'), NOW + logsV2.WHOLE_FRESH_MS)).toEqual([rows[1], rows[3]]);
    expect(logsV2.rowsOfType(null, tab('access'), NOW)).toBe(null);
    expect(logsV2.rowsOfType({ q: '', rows }, tab('access'), NOW)).toBe(null);
    // A request filter left set does not apply in Info, Error and System: those tabs are still filtered here.
    expect(logsV2.rowsOfType(whole, tab('error', { status: '5xx' }), NOW + 1000)).toEqual([rows[0]]);
    // The look for new logs of the search of the whole list is the one that says it is still whole.
    expect(logsV2.isWholeSearch(whole, all)).toBe(true);
    expect(logsV2.isWholeSearch(whole, tab('access'))).toBe(false);
    expect(logsV2.isWholeSearch(whole, tab('all', { q: 'x' }))).toBe(false);
    expect(logsV2.isWholeSearch(whole, tab('all', { status: 'errors' }))).toBe(false);
    expect(logsV2.isWholeSearch(null, all)).toBe(false);
  });

  it('coming back to a page: what it showed is kept for a while, per app and page, within a limit', () => {
    const app = { slug: 'app-keep' };
    const many = [];
    for (let i = 0; i < logsV2.KEEP_ROWS + 50; i++) {
      many.push({ type: 'access', t: 1000 - i, route: '/r' + i });
    }
    const filters = Object.assign({}, logsV2.defaultFilters('live'), { type: 'error', q: 'boom' });
    expect(logsV2.keptPage(app, 'live', NOW)).toBe(null);
    logsV2.keepPage(app, 'live', { filters, rows: many, window: { from: 1, to: 2 }, summary: null, coverage: null }, NOW);
    const kept = logsV2.keptPage(app, 'live', NOW + 60000);
    expect(kept.filters).toEqual(filters);
    expect(kept.filters).not.toBe(filters);
    expect(kept.rows.length).toBe(logsV2.KEEP_ROWS);
    expect(kept.rows[0]).toBe(many[0]);
    expect(kept.window).toEqual({ from: 1, to: 2 });
    // Another page of the same app, and the same page of another app, have nothing of it.
    expect(logsV2.keptPage(app, 'history', NOW)).toBe(null);
    expect(logsV2.keptPage({ slug: 'other-app' }, 'live', NOW)).toBe(null);
    logsV2.keepPage(app, 'history', { filters: logsV2.defaultFilters('history'), rows: [], summary: { summary: { total: 3 } }, coverage: { newestDay: '2026-12-18' } }, NOW);
    expect(logsV2.keptPage(app, 'history', NOW + 1).summary).toEqual({ summary: { total: 3 } });
    expect(logsV2.keptPage(app, 'history', NOW + 1).coverage).toEqual({ newestDay: '2026-12-18' });
    expect(logsV2.keptPage(app, 'live', NOW + 1).filters.type).toBe('error');
    // Too old: gone, and it stays gone.
    expect(logsV2.keptPage(app, 'live', NOW + logsV2.KEEP_MS + 1)).toBe(null);
    expect(logsV2.keptPage(app, 'live', NOW + 1)).toBe(null);
    // Nothing is kept without an app, a page or filters; and only the most recent pages stay.
    logsV2.keepPage(null, 'live', { filters }, NOW);
    logsV2.keepPage(app, '', { filters }, NOW);
    logsV2.keepPage(app, 'live', { rows: many }, NOW);
    expect(logsV2.keptPage(app, 'live', NOW)).toBe(null);
    for (let i = 0; i < 25; i++) {
      logsV2.keepPage({ slug: 'app-' + i }, 'live', { filters, rows: [] }, NOW);
    }
    expect(logsV2.keptPage({ slug: 'app-0' }, 'live', NOW)).toBe(null);
    expect(logsV2.keptPage({ slug: 'app-24' }, 'live', NOW)).not.toBe(null);
  });

  it('new logs are asked for when the server says, within limits, and a remembered answer is as old as its reading', () => {
    expect(logsV2.freshDelay({ next: 15000 })).toBe(15000);
    expect(logsV2.freshDelay({ next: 60000 })).toBe(60000);
    expect(logsV2.freshDelay({ next: '30000' })).toBe(30000);
    [undefined, null, {}, { next: 0 }, { next: 100 }, { next: -5 }, { next: 'soon' }, { next: 3600000 }, { next: {} }]
      .forEach(answer => expect(logsV2.freshDelay(answer)).toBe(logsV2.FRESH_POLL_MS));
    expect(logsV2.FRESH_RETRY_MS).toBe(2 * logsV2.FRESH_POLL_MS);
    expect(logsV2.freshAge({ now: 10000, readAt: 4000 })).toBe(6000);
    expect(logsV2.freshAge({ now: 10000, readAt: 10000 })).toBe(0);
    [undefined, {}, { now: 5, readAt: 10 }, { now: 1e9, readAt: 1 }, { now: 'x', readAt: 1 }].forEach(answer => expect(logsV2.freshAge(answer)).toBe(0));
  });

  it('Live offers only the periods it reaches, with no lock', () => {
    expect(logsV2.reachablePeriods(7).map(p => p.id)).toEqual(['1h', '24h', '3d', '7d']);
    expect(logsV2.reachablePeriods(7).some(p => p.locked)).toBe(false);
    expect(logsV2.reachablePeriods(28).map(p => p.id)).toEqual(['1h', '24h', '3d', '7d', '14d', '28d']);
  });

  it('History says how far the log files go, whatever they hold', () => {
    const received = new Date(2026, 11, 23, 3, 19).getTime();
    expect(logsV2.coverageText(null)).toBe(null);
    expect(logsV2.coverageText({ newestDay: null, receivedAt: null, types: [] }))
      .toBe('History shows the logs stored in log files, and this app has none yet. Its most recent logs are in Live.');
    expect(logsV2.coverageText({ newestDay: '2026-12-22', receivedAt: received, types: ['access'] }))
      .toBe('History shows the logs stored in log files. The newest file is of Dec 22 (UTC), received Dec 23, 03:19. More recent logs are in Live.');
    expect(logsV2.coverageText({ newestDay: '2026-12-22', receivedAt: null, types: ['access'] }))
      .toBe('History shows the logs stored in log files. The newest file is of Dec 22 (UTC). More recent logs are in Live.');
    expect(logsV2.coverageText({ newestDay: '<b>x</b>', receivedAt: 1, types: [] })).toContain('has none yet');
  });

  it('History names the types that have no log file yet, for the tab that is open', () => {
    const onlyAccess = { newestDay: '2026-12-22', receivedAt: 1, types: ['access'] };
    const all = { newestDay: '2026-12-22', receivedAt: 1, types: ['access', 'info', 'error', 'system'] };
    expect(logsV2.missingTypesText(onlyAccess, 'all')).toBe('Info, Error and System logs are not stored in log files yet. They are in Live.');
    expect(logsV2.missingTypesText(onlyAccess, 'info')).toBe('Info logs are not stored in log files yet. They are in Live.');
    expect(logsV2.missingTypesText(onlyAccess, 'access')).toBe(null);
    expect(logsV2.missingTypesText({ newestDay: '2026-12-22', receivedAt: 1, types: ['access', 'info', 'error'] }, 'all')).toBe('System logs are not stored in log files yet. They are in Live.');
    expect(logsV2.missingTypesText({ newestDay: '2026-12-22', receivedAt: 1, types: ['access', 'system'] }, undefined)).toBe('Info and Error logs are not stored in log files yet. They are in Live.');
    expect(logsV2.missingTypesText(all, 'all')).toBe(null);
    // Nothing is said when it is not known, or when there is no file at all (the other sentence says that).
    expect(logsV2.missingTypesText(null, 'all')).toBe(null);
    expect(logsV2.missingTypesText({ newestDay: null, receivedAt: null, types: [] }, 'all')).toBe(null);
    expect(logsV2.typesWithoutFiles(onlyAccess, 'nope')).toEqual([]);
  });

  it('an export asks for whole UTC days inside the plan', () => {
    expect(logsV2.utcDay(now)).toBe('2026-12-23');
    expect(logsV2.addUtcDays('2026-12-23', -1)).toBe('2026-12-22');
    expect(logsV2.addUtcDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(logsV2.addUtcDays('x', 1)).toBe('');
    expect(logsV2.countUtcDays('2026-12-16', '2026-12-22')).toBe(7);
    expect(logsV2.countUtcDays('2026-12-22', '2026-12-22')).toBe(1);
    expect(logsV2.countUtcDays('2026-12-22', '2026-12-21')).toBe(0);
    expect(logsV2.countUtcDays('', '2026-12-21')).toBe(0);
    expect(logsV2.exportBounds(now, 7)).toEqual({ min: '2026-12-16', max: '2026-12-23' });
    expect(logsV2.exportBounds(now, 28)).toEqual({ min: '2026-11-25', max: '2026-12-23' });
    expect(logsV2.exportPresets(now, 7)).toEqual([
      { id: 'yesterday', label: 'Yesterday', from: '2026-12-22', to: '2026-12-22' },
      { id: '7d', label: 'Last 7 days', from: '2026-12-16', to: '2026-12-23' },
    ]);
    expect(logsV2.exportPresets(now, 28).map(p => p.id)).toEqual(['yesterday', '7d', '14d', '28d']);
    expect(logsV2.exportPresets(now, 28)[3]).toEqual({ id: '28d', label: 'Last 28 days', from: '2026-11-25', to: '2026-12-23' });
    // Every preset is a request the plan accepts.
    [7, 14, 28].forEach(days => logsV2.exportPresets(now, days).forEach(p => expect(logsV2.exportProblem(p.from, p.to, ['access'], now, days)).toBe(null)));
  });

  it('says what is wrong with a request for an export before it is sent', () => {
    expect(logsV2.exportProblem('2026-12-20', '2026-12-22', ['access'], now, 7)).toBe(null);
    expect(logsV2.exportProblem('2026-12-22', '2026-12-20', ['access'], now, 7)).toBe('Choose the first and the last day.');
    expect(logsV2.exportProblem('', '', ['access'], now, 7)).toBe('Choose the first and the last day.');
    expect(logsV2.exportProblem('2026-12-10', '2026-12-22', ['access'], now, 7)).toBe('Choose days between Dec 16 and Dec 23 (UTC): that is what your plan shows.');
    expect(logsV2.exportProblem('2026-12-20', '2026-12-24', ['access'], now, 7)).toContain('Choose days between');
    expect(logsV2.exportProblem('2026-12-20', '2026-12-22', [], now, 7)).toBe('Choose at least one type of log.');
  });

  it('a new export starts with the types that have log files, and says what it gives', () => {
    const onlyAccess = { newestDay: '2026-12-22', receivedAt: null, types: ['access'] };
    const none = { newestDay: null, receivedAt: null, types: [] };
    expect(logsV2.exportDefaultTypes(null)).toEqual(['access', 'info', 'error', 'system']);
    expect(logsV2.exportDefaultTypes(none)).toEqual(['access', 'info', 'error', 'system']);
    expect(logsV2.exportDefaultTypes(onlyAccess)).toEqual(['access']);
    expect(logsV2.exportDefaultTypes({ types: ['system', 'access', 'odd'] })).toEqual(['access', 'system']);
    expect(logsV2.exportTypesNote(onlyAccess, ['access'])).toBe(null);
    expect(logsV2.exportTypesNote(onlyAccess, ['access', 'error', 'system'])).toBe('Error and System logs are not stored in log files yet: the export will have no file for them.');
    expect(logsV2.exportTypesNote(null, ['info'])).toBe(null);
    expect(logsV2.exportTypesNote(none, ['info'])).toBe(null);
    expect(logsV2.exportPlanText('2026-12-22', '2026-12-22', ['access'])).toBe('One compressed CSV file (.csv.gz).');
    expect(logsV2.exportPlanText('2026-12-09', '2026-12-23', ['access', 'info', 'error'])).toBe('Up to 45 files: one compressed CSV (.csv.gz) per day and type.');
    expect(logsV2.exportPlanText('2026-12-23', '2026-12-09', ['access'])).toBe('');
    expect(logsV2.exportPlanText('2026-12-22', '2026-12-22', [])).toBe('');
    expect(logsV2.coverageText(onlyAccess, 'exports')).toBe('Exports are made from the logs stored in log files. The newest file is of Dec 22 (UTC). More recent logs are in Live.');
    expect(logsV2.coverageText(none, 'exports')).toBe('Exports are made from the logs stored in log files, and this app has none yet. Its most recent logs are in Live.');
    expect(logsV2.LIVE_TEXT).toBe('Live shows the most recent logs of your app. Whole days of logs are in History.');
  });

  it('describes an export: days, types, state, size and how long it is kept', () => {
    expect(logsV2.exportDaysText('2026-12-16', '2026-12-22')).toBe('Dec 16 – Dec 22');
    expect(logsV2.exportDaysText('2026-12-22', '2026-12-22')).toBe('Dec 22');
    expect(logsV2.exportTypesText(['system', 'access', 'error', 'info'])).toBe('All types');
    expect(logsV2.exportTypesText(['error', 'access'])).toBe('Access, Error');
    expect(logsV2.exportStatus({ status: 'queued' })).toEqual({ text: 'Waiting to start', tone: 'wait' });
    expect(logsV2.exportStatus({ status: 'running', done: 7, total: 28 })).toEqual({ text: 'Preparing: 25%', tone: 'wait', progress: 0.25 });
    expect(logsV2.exportStatus({ status: 'running', done: 0, total: 0 })).toEqual({ text: 'Preparing', tone: 'wait', progress: 0 });
    // The server's own measure (by the size of the log files) wins over the number of files done.
    expect(logsV2.exportStatus({ status: 'running', done: 1, total: 8, progress: 0.624 })).toEqual({ text: 'Preparing: 62%', tone: 'wait', progress: 0.624 });
    expect(logsV2.exportStatus({ status: 'running', done: 1, total: 8, progress: 7 }).progress).toBe(1);
    const running = { status: 'running', done: 4, total: 8, progress: 0.5, startedAt: now - 120000, current: { day: '2026-12-19', type: 'access', phase: 'reading' } };
    expect(logsV2.exportCurrentText(running)).toBe('Access logs of Dec 19 · file 5 of 8');
    expect(logsV2.exportCurrentText(Object.assign({}, running, { total: 1, done: 0 }))).toBe('Access logs of Dec 19');
    expect(logsV2.exportCurrentText(Object.assign({}, running, { current: null }))).toBe('');
    expect(logsV2.exportCurrentText(Object.assign({}, running, { current: { day: 'x', type: 'access' } }))).toBe('');
    expect(logsV2.exportCurrentText(Object.assign({}, running, { status: 'ready' }))).toBe('');
    expect(logsV2.exportEtaText(running, now)).toBe('about 2 min left');
    expect(logsV2.exportEtaText(Object.assign({}, running, { progress: 0.8 }), now)).toBe('less than a minute left');
    expect(logsV2.exportEtaText(Object.assign({}, running, { progress: 0.01, startedAt: now - 3 * 3600000 }), now)).toBe('');
    expect(logsV2.exportEtaText(Object.assign({}, running, { progress: 0.1, startedAt: now - 3600000 }), now)).toBe('about 9 h left');
    expect(logsV2.exportEtaText(Object.assign({}, running, { startedAt: now - 5000 }), now)).toBe('');          // too early to say
    expect(logsV2.exportEtaText(Object.assign({}, running, { startedAt: null }), now)).toBe('');
    expect(logsV2.exportEtaText({ status: 'queued', progress: 0.5, startedAt: now - 60000 }, now)).toBe('');
    expect(logsV2.exportDayState({ files: [], ready: false, exportId: null })).toBe('new');
    expect(logsV2.exportDayState({ files: [{}], ready: false, exportId: 'x' })).toBe('preparing');
    expect(logsV2.exportDayState({ files: [{}], ready: false, exportId: null })).toBe('files');
    expect(logsV2.exportDayState({ files: [], ready: true, exportId: null })).toBe('none');
    expect(logsV2.exportDayState(null)).toBe('new');
    expect(logsV2.exportStatus({ status: 'ready', files: [{ name: 'a' }] })).toEqual({ text: 'Ready', tone: 'ok' });
    expect(logsV2.exportStatus({ status: 'ready', files: [] })).toEqual({ text: 'No logs found', tone: 'none' });
    expect(logsV2.exportStatus({ status: 'failed' })).toEqual({ text: 'Could not be completed', tone: 'error' });
    expect(logsV2.isExportActive({ status: 'queued' })).toBe(true);
    expect(logsV2.isExportActive({ status: 'running' })).toBe(true);
    expect(logsV2.isExportActive({ status: 'ready' })).toBe(false);
    expect(logsV2.isExportActive(null)).toBe(false);
    expect(logsV2.exportSizeText({ files: [{}, {}, {}], bytes: 1288490189, rows: 1234567 })).toBe('3 files, 1.2 GB, 1,234,567 logs');
    expect(logsV2.exportSizeText({ files: [{}], bytes: 2048, rows: 1 })).toBe('1 file, 2.0 KB, 1 log');
    expect(logsV2.exportSizeText({ files: [] })).toBe('');
    expect(logsV2.keptText(now + 23.5 * 3600000, now)).toBe('Kept for 24 h more');
    expect(logsV2.keptText(now + 2 * 3600000, now)).toBe('Kept for 2 h more');
    expect(logsV2.keptText(now + 40 * 60000, now)).toBe('Kept for 40 min more');
    expect(logsV2.keptText(now + 1000, now)).toBe('Kept for 1 min more');
    expect(logsV2.keptText(now - 1, now)).toBe('Being removed');
    expect(logsV2.keptText(null, now)).toBe('');
  });

  it('groups the files of an export by day, newest first, types in the order of the tabs', () => {
    const files = [
      { name: 'logs-2026-12-21-system.csv.gz', day: '2026-12-21', type: 'system', rows: 1, bytes: 10 },
      { name: 'logs-2026-12-22-error.csv.gz', day: '2026-12-22', type: 'error', rows: 2, bytes: 20 },
      { name: 'logs-2026-12-22-access.csv.gz', day: '2026-12-22', type: 'access', rows: 3, bytes: 30 },
      { name: 'odd', day: '2026-12-22', type: 'other', rows: 3, bytes: 30 },
      null,
    ];
    const grouped = logsV2.filesByDay(files);
    expect(grouped.map(g => g.day)).toEqual(['2026-12-22', '2026-12-21']);
    expect(grouped[0].files.map(f => f.label + ':' + f.name)).toEqual(['Access:logs-2026-12-22-access.csv.gz', 'Error:logs-2026-12-22-error.csv.gz']);
    expect(grouped[1].files.map(f => f.label)).toEqual(['System']);
    expect(logsV2.filesByDay(undefined)).toEqual([]);
  });

  it('explains why an export was refused', () => {
    const err = (status, data) => ({ response: { status, data } });
    expect(logsV2.createExportError(err(429, { reason: 'active' }), 2)).toBe('There are 2 exports in progress already. Wait for one to end, or cancel it.');
    expect(logsV2.createExportError(err(429, { reason: 'active' }), 1)).toBe('An export is already in progress. They run one at a time: wait for it to end, or cancel it.');
    expect(logsV2.createExportError(err(429, { reason: 'active' }))).toBe(logsV2.EXPORT_BUSY_TEXT);
    expect(logsV2.createExportError(err(409, { reason: 'empty' }))).toBe('There are no log files of these days yet.');
    expect(logsV2.createExportError(err(429, { reason: 'count' }))).toBe('Export limit reached for today. Try again tomorrow (UTC).');
    expect(logsV2.createExportError(err(429, {}))).toBe('Too many requests. Wait a minute and try again.');
    expect(logsV2.createExportError(err(400, { error: 'Invalid period' }))).toBe('These days are not valid for an export. Choose them again.');
    expect(logsV2.createExportError(err(403, { reason: 'plan' }))).toBe('Exports are on paid plans.');
    expect(logsV2.createExportError(err(403, {}))).toBe('You do not have access to the logs of this app.');
    expect(logsV2.createExportError(err(503, { reason: 'unavailable' }))).toBe('Exports are temporarily unavailable. Try again in a moment.');
    expect(logsV2.createExportError(new Error('Network Error'))).toBe('Exports are temporarily unavailable. Try again in a moment.');
  });

  it('asks the API for the page it is on, and builds the address of a file without anything of the app in it but its id', () => {
    const axios = require('axios');
    global.b4aSettings = { BACK4APP_API_PATH: 'https://api.example' };
    axios.get.mockReturnValue(Promise.resolve({ data: { ok: true } }));
    axios.post.mockReturnValue(Promise.resolve({ data: { ok: true } }));
    const app = { slug: 'app1' };
    logsV2.fetchCoverage(app);
    expect(axios.get).toHaveBeenLastCalledWith('https://api.example/parse-app/app1/logs/v2/coverage', { withCredentials: true });
    logsV2.fetchExports(app);
    expect(axios.get).toHaveBeenLastCalledWith('https://api.example/parse-app/app1/logs/v2/exports', { withCredentials: true });
    logsV2.createExport(app, { from: '2026-12-20', to: '2026-12-22', types: ['access'], extra: 'no' });
    expect(axios.post).toHaveBeenLastCalledWith('https://api.example/parse-app/app1/logs/v2/exports', { from: '2026-12-20', to: '2026-12-22', types: ['access'] }, { withCredentials: true });
    logsV2.removeExport(app, 'abc/../x');
    expect(axios.post).toHaveBeenLastCalledWith('https://api.example/parse-app/app1/logs/v2/exports/abc%2F..%2Fx/cancel', {}, { withCredentials: true });
    logsV2.prepareDays(app, ['2026-12-20'], 'history');
    expect(axios.post).toHaveBeenLastCalledWith('https://api.example/parse-app/app1/logs/v2/prepare', { days: ['2026-12-20'], view: 'history' }, { withCredentials: true });
    logsV2.prepareDays(app, ['2026-12-20']);
    expect(axios.post).toHaveBeenLastCalledWith('https://api.example/parse-app/app1/logs/v2/prepare', { days: ['2026-12-20'] }, { withCredentials: true });
    expect(logsV2.exportFileUrl(app, 'mb1x2y3z-0123456789abcdef', 'logs-2026-12-22-access.csv.gz'))
      .toBe('https://api.example/parse-app/app1/logs/v2/exports/mb1x2y3z-0123456789abcdef/files/logs-2026-12-22-access.csv.gz');
    expect(logsV2.exportFileUrl(app, 'a b', '../x?y')).toBe('https://api.example/parse-app/app1/logs/v2/exports/a%20b/files/..%2Fx%3Fy');
  });
});
