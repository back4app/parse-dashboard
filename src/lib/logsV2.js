/*
 * Logs explorer (v2): what the screen asks the API and how it shows the answer.
 * Everything here is plain data in, plain data out, so it can be tested alone.
 * Log content is text written by the app and its users: it is only ever placed
 * on the screen as text.
 */
import axios from 'axios';

export const TYPES = [
  { id: 'all', label: 'All' },
  { id: 'access', label: 'Access' },
  { id: 'info', label: 'Info' },
  { id: 'error', label: 'Error' },
  { id: 'system', label: 'System' },
];

const HOUR = 3600000;
const DAY = 24 * HOUR;

export const PERIODS = [
  { id: '1h', label: 'Last hour', ms: HOUR, days: 1 },
  { id: '24h', label: 'Last 24 hours', ms: DAY, days: 1 },
  { id: '3d', label: 'Last 3 days', ms: 3 * DAY, days: 3 },
  { id: '7d', label: 'Last 7 days', ms: 7 * DAY, days: 7 },
  { id: '14d', label: 'Last 14 days', ms: 14 * DAY, days: 14 },
  { id: '28d', label: 'Last 28 days', ms: 28 * DAY, days: 28 },
];

export const STATUS_OPTIONS = [
  { id: '', label: 'Any status' },
  { id: 'errors', label: 'Errors (4xx and 5xx)' },
  { id: '2xx', label: '2xx' },
  { id: '3xx', label: '3xx' },
  { id: '4xx', label: '4xx' },
  { id: '5xx', label: '5xx' },
];

export const METHOD_OPTIONS = ['', 'GET', 'POST', 'PUT', 'DELETE'];

export const SLOW_OPTIONS = [
  { id: '', label: 'Any duration' },
  { id: '500', label: 'Slower than 500 ms' },
  { id: '1000', label: 'Slower than 1 s' },
  { id: '3000', label: 'Slower than 3 s' },
];

export const DEFAULT_FILTERS = { type: 'all', period: '24h', status: '', method: '', slowerThan: '', q: '' };

// The periods the plan reaches; the others are shown locked.
export function periodOptions(retentionDays) {
  const days = Number(retentionDays) > 0 ? Number(retentionDays) : 1;
  return PERIODS.map(p => ({ id: p.id, label: p.label, locked: p.days > days }));
}

export function isPeriodAllowed(period, retentionDays) {
  const option = periodOptions(retentionDays).find(p => p.id === period);
  return !!option && !option.locked;
}

export function widestPeriod(retentionDays) {
  const allowed = periodOptions(retentionDays).filter(p => !p.locked);
  return allowed[allowed.length - 1].id;
}

// Filters that only make sense for requests.
export function hasAccessOnlyFilter(filters) {
  return !!(filters.status || filters.method || filters.slowerThan);
}

// Query string parameters for /rows and /summary. "now" is fixed when a search starts,
// so every page of the same search looks at the same period.
export function buildParams(filters, now) {
  const period = PERIODS.find(p => p.id === filters.period) || PERIODS[1];
  const params = { from: now - period.ms, to: now };
  if (filters.type && filters.type !== 'all') {
    params.type = filters.type;
  }
  if (filters.status) {
    params.status = filters.status;
  }
  if (filters.method) {
    params.method = filters.method;
  }
  if (filters.slowerThan) {
    params.slowerThan = filters.slowerThan;
  }
  const q = (filters.q || '').trim().slice(0, 100);
  if (q) {
    params.q = q;
  }
  return params;
}

export function formatCount(n) {
  if (typeof n !== 'number' || !isFinite(n)) {
    return '-';
  }
  if (n >= 1e6) {
    return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M';
  }
  if (n >= 1e4) {
    return (n / 1e3).toFixed(n >= 1e5 ? 0 : 1) + 'K';
  }
  return String(n);
}

export function formatDuration(ms) {
  if (typeof ms !== 'number' || !isFinite(ms)) {
    return '-';
  }
  if (ms >= 10000) {
    return Math.round(ms / 1000) + ' s';
  }
  if (ms >= 1000) {
    return (ms / 1000).toFixed(1) + ' s';
  }
  return Math.round(ms) + ' ms';
}

export function formatBytes(n) {
  if (typeof n !== 'number' || !isFinite(n)) {
    return '-';
  }
  if (n >= 1048576) {
    return (n / 1048576).toFixed(1) + ' MB';
  }
  if (n >= 1024) {
    return (n / 1024).toFixed(1) + ' KB';
  }
  return n + ' B';
}

export function formatPercent(ratio) {
  if (typeof ratio !== 'number' || !isFinite(ratio)) {
    return '-';
  }
  const pct = ratio * 100;
  if (pct === 0) {
    return '0%';
  }
  if (pct < 0.1) {
    return '<0.1%';
  }
  return (pct >= 10 ? pct.toFixed(0) : pct.toFixed(1)) + '%';
}

const pad = (n, size = 2) => String(n).padStart(size, '0');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Local time of the browser, to the millisecond.
export function formatTime(ms) {
  const d = new Date(ms);
  if (isNaN(d.getTime())) {
    return '-';
  }
  return MONTHS[d.getMonth()] + ' ' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()) + '.' + pad(d.getMilliseconds(), 3);
}

export function formatUtc(ms) {
  const d = new Date(ms);
  return isNaN(d.getTime()) ? '' : d.toISOString();
}

// A point of the chart's time axis. "span" is the time the whole chart covers: from 12 hours up,
// the hour alone would not say which day it is.
export function formatAxis(ms, step, span) {
  const d = new Date(ms);
  if (step >= DAY) {
    return MONTHS[d.getMonth()] + ' ' + d.getDate();
  }
  const time = pad(d.getHours()) + ':' + (step >= HOUR ? '00' : pad(d.getMinutes()));
  if (step >= HOUR || span >= 12 * HOUR) {
    return MONTHS[d.getMonth()] + ' ' + d.getDate() + ' ' + time;
  }
  return time;
}

export function statusTone(status) {
  if (status >= 500) {
    return 'error';
  }
  if (status >= 400) {
    return 'warning';
  }
  return 'ok';
}

export function rowTone(row) {
  if (row.type === 'access') {
    return statusTone(row.status);
  }
  return row.type === 'error' ? 'error' : 'ok';
}

// One line of text for the list.
export function rowText(row) {
  return row.type === 'access' ? String(row.route || '') : String(row.message || '');
}

// Bars scaled to a height, with the error share of each bar.
export function chartBars(summary, height) {
  const bars = (summary && summary.bars) || [];
  const max = bars.reduce((m, b) => Math.max(m, b.n), 0);
  return bars.map(b => {
    const h = max > 0 ? Math.max(b.n > 0 ? 2 : 0, Math.round((b.n / max) * height)) : 0;
    const errors = Math.min(b.e || 0, b.n);
    const eh = b.n > 0 ? Math.min(h, Math.max(errors > 0 ? 2 : 0, Math.round((errors / b.n) * h))) : 0;
    return { t: b.t, n: b.n, e: errors, height: h, errorHeight: eh };
  });
}

// What to say about days that are not in the list.
export function gapMessage(gaps) {
  const list = gaps || [];
  const preparing = list.filter(g => g.state === 'preparing').map(g => g.day);
  const failed = list.filter(g => g.state === 'failed');
  const out = [];
  if (preparing.length) {
    out.push({ kind: 'preparing', days: preparing, text: 'Preparing the access logs of ' + preparing.join(', ') + '. This takes a few minutes for busy days; the list updates by itself.' });
  }
  if (failed.some(g => g.source === 'recent')) {
    out.push({ kind: 'failed', text: 'The most recent logs could not be loaded right now. Older logs are shown; try again in a moment.' });
  }
  const failedDays = failed.filter(g => g.source !== 'recent').map(g => g.day);
  if (failedDays.length) {
    out.push({ kind: 'failed', text: 'The access logs of ' + failedDays.join(', ') + ' could not be loaded right now.' });
  }
  return out;
}

// The sentence of the upgrade line, from what the API said about the plan.
export function upgradeText(config) {
  if (!config || !config.upgrade) {
    return null;
  }
  const days = n => n + (n === 1 ? ' day' : ' days');
  return 'Your plan shows the last ' + days(config.retentionDays) + ' of logs. ' + config.upgrade.name + ' shows ' + days(config.upgrade.days) + '.';
}

export function errorMessage(err) {
  const status = err && err.response && err.response.status;
  if (status === 429) {
    return 'Too many requests. Wait a minute and try again.';
  }
  if (status === 400) {
    return 'This search is not valid. Change the filters and try again.';
  }
  if (status === 401 || status === 403) {
    return 'You do not have access to the logs of this app.';
  }
  return 'Logs are temporarily unavailable. Try again in a moment.';
}

export function exportErrorMessage(err) {
  const status = err && err.response && err.response.status;
  if (status === 429) {
    return 'Export limit reached for today.';
  }
  return 'The export is temporarily unavailable. Try again in a moment.';
}

/* API */

// eslint-disable-next-line no-undef
const base = app => `${b4aSettings.BACK4APP_API_PATH}/parse-app/${app.slug}/logs/v2`;

const configCache = {};

// Whether the new screen is on for this app. Asked once per app and page load; "off" on any failure.
export function fetchConfig(app) {
  if (!app || !app.slug) {
    return Promise.resolve({ enabled: false });
  }
  if (!configCache[app.slug]) {
    configCache[app.slug] = axios.get(base(app) + '/config', { withCredentials: true })
      .then(r => (r.data && typeof r.data === 'object' ? r.data : { enabled: false }), () => ({ enabled: false }))
      .then(config => {
        configCache[app.slug].value = config;
        return config;
      });
  }
  return configCache[app.slug];
}

export function cachedConfig(app) {
  const entry = app && app.slug && configCache[app.slug];
  return (entry && entry.value) || null;
}

export function fetchSummary(app, params) {
  return axios.get(base(app) + '/summary', { withCredentials: true, params }).then(r => r.data);
}

export function fetchRows(app, params, cursor) {
  return axios.get(base(app) + '/rows', { withCredentials: true, params: Object.assign({ limit: 100 }, params, cursor ? { cursor } : {}) }).then(r => r.data);
}

export function fetchLocked(app) {
  return axios.get(base(app) + '/locked', { withCredentials: true }).then(r => r.data);
}

export function prepareDays(app, days) {
  return axios.post(base(app) + '/prepare', { days }, { withCredentials: true }).then(r => r.data);
}

export function exportCsv(app, params) {
  return axios.post(base(app) + '/export', params, { withCredentials: true, responseType: 'blob' }).then(r => r.data);
}
