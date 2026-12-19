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
    expect(logsV2.upgradeText({ retentionDays: 1, upgrade: { name: 'MVP', days: 7 } })).toBe('Your plan shows the last 1 day of logs. MVP shows 7 days.');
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

describe('chartBars', () => {
  it('scales to the tallest bar and never draws errors above the bar', () => {
    const bars = logsV2.chartBars({ bars: [{ t: 1, n: 100, e: 10 }, { t: 2, n: 50, e: 50 }, { t: 3, n: 0, e: 0 }, { t: 4, n: 1, e: 5 }] }, 80);
    expect(bars.map(b => b.height)).toEqual([80, 40, 0, 2]);
    expect(bars.map(b => b.errorHeight)).toEqual([8, 40, 0, 2]);
    bars.forEach(b => expect(b.errorHeight).toBeLessThanOrEqual(b.height));
    expect(logsV2.chartBars(null, 80)).toEqual([]);
    expect(logsV2.chartBars({ bars: [{ t: 1, n: 0, e: 0 }] }, 80)[0].height).toBe(0);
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
