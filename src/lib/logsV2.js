/*
 * Logs explorer (v2): what the screen asks the API and how it shows the answer.
 * Everything here is plain data in, plain data out, so it can be tested alone.
 * Log content is text written by the app and its users: it is only ever placed
 * on the screen as text.
 */
import axios from 'axios';

// "hint" is the sentence shown when the pointer rests on the type.
export const TYPES = [
  { id: 'all', label: 'All', hint: 'Every log of your app, newest first.' },
  { id: 'access', label: 'Access', hint: 'One line per request your app received: route, status and duration.' },
  { id: 'info', label: 'Info', hint: 'What Parse Server did, such as the Cloud Code functions, triggers and jobs that ran.' },
  { id: 'error', label: 'Error', hint: 'What failed in Parse Server and in your Cloud Code, with the error message.' },
  { id: 'system', label: 'System', hint: 'What your Cloud Code printed with console.log() or console.error(), and the messages of the server itself.' },
];

const MINUTE = 60000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const PERIODS = [
  { id: '1h', label: 'Last hour', ms: HOUR, days: 1 },
  { id: '24h', label: 'Last 24 hours', ms: DAY, days: 1 },
  { id: '3d', label: 'Last 3 days', ms: 3 * DAY, days: 3 },
  { id: '7d', label: 'Last 7 days', ms: 7 * DAY, days: 7 },
  { id: '14d', label: 'Last 14 days', ms: 14 * DAY, days: 14 },
  { id: '28d', label: 'Last 28 days', ms: 28 * DAY, days: 28 },
];

// "short" is what the filter button shows; "label" is the line of the menu.
export const STATUS_OPTIONS = [
  { id: '', label: 'Any status', short: 'Any' },
  { id: 'errors', label: 'Errors (4xx and 5xx)', short: 'Errors' },
  { id: '2xx', label: '2xx Success', short: '2xx' },
  { id: '3xx', label: '3xx Redirection', short: '3xx' },
  { id: '4xx', label: '4xx Client error', short: '4xx' },
  { id: '5xx', label: '5xx Server error', short: '5xx' },
];

export const METHOD_OPTIONS = [{ id: '', label: 'Any method', short: 'Any' }]
  .concat(['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS', 'HEAD'].map(m => ({ id: m, label: m, short: m })))
  .concat([{ id: 'OTHER', label: 'Other', short: 'Other' }]);

export const SLOW_OPTIONS = [
  { id: '', label: 'Any duration', short: 'Any' },
  { id: '500', label: '500 ms or more', short: '≥ 500 ms' },
  { id: '1000', label: '1 s or more', short: '≥ 1 s' },
  { id: '3000', label: '3 s or more', short: '≥ 3 s' },
];

// The list stops growing here; past it, a narrower search or the CSV export.
export const MAX_LIST_ROWS = 5000;

// period: one of PERIODS (it ends now, or at "end" after the arrows moved it back) or 'custom' (from, to).
export const DEFAULT_FILTERS = { type: 'all', period: '24h', end: null, from: null, to: null, status: '', method: '', slowerThan: '', q: '' };

// The request filters, as the chips of the filter bar show them.
export const REQUEST_FILTERS = [
  { name: 'status', label: 'Status', options: STATUS_OPTIONS },
  { name: 'method', label: 'Method', options: METHOD_OPTIONS },
  { name: 'slowerThan', label: 'Duration', options: SLOW_OPTIONS },
];

// The periods the plan reaches; the others are shown locked.
export function periodOptions(retentionDays) {
  const days = Number(retentionDays) > 0 ? Number(retentionDays) : 1;
  return PERIODS.map(p => (p.days > days ? { id: p.id, label: p.label, locked: true, plan: planForDays(p.days) } : { id: p.id, label: p.label, locked: false }));
}

// The plan that shows this many days of logs (pricing page): the one a locked period offers.
export function planForDays(days) {
  return days <= 7 ? 'MVP' : days <= 14 ? 'Pay As You Go' : 'Dedicated';
}

export function isPeriodAllowed(period, retentionDays) {
  if (period === 'custom') {
    return true; // the range is kept inside the plan when it is made (customWindow)
  }
  const option = periodOptions(retentionDays).find(p => p.id === period);
  return !!option && !option.locked;
}

/* The window of time */

const isTime = v => typeof v === 'number' && isFinite(v);

// The oldest moment the plan shows.
export function planStart(now, retentionDays) {
  const days = Number(retentionDays) > 0 ? Number(retentionDays) : 1;
  return now - days * DAY;
}

// What the list and the numbers look at: a period of PERIODS that ends now, or at "end" after the
// arrows moved it back, or a custom range. Never past now.
export function windowOf(filters, now) {
  const f = filters || {};
  if (f.period === 'custom' && isTime(f.from) && isTime(f.to) && f.to > f.from) {
    const to = Math.min(f.to, now);
    return { from: Math.min(f.from, to - MINUTE), to };
  }
  const p = PERIODS.find(x => x.id === f.period) || PERIODS[1];
  const end = isTime(f.end) && f.end < now ? f.end : now;
  return { from: end - p.ms, to: end };
}

// The window ends now: a refresh brings the newest logs.
export function isLive(filters, now) {
  return windowOf(filters, now).to >= now - MINUTE;
}

// The same length, one step earlier (dir -1) or later (dir 1). Later stops at now.
export function shiftWindow(filters, dir, now) {
  const w = windowOf(filters, now);
  const len = w.to - w.from;
  if (filters.period === 'custom') {
    let from = w.from + dir * len;
    let to = w.to + dir * len;
    if (to > now) {
      to = now;
      from = now - len;
    }
    return Object.assign({}, filters, { from, to });
  }
  // Whole minutes, as the server rounds the window, so the label and the numbers agree.
  const end = Math.ceil((w.to + dir * len) / MINUTE) * MINUTE;
  return Object.assign({}, filters, { end: end >= now - MINUTE ? null : end });
}

// Earlier: something older inside the plan. Later: something newer before now.
export function canShift(filters, dir, now, retentionDays) {
  const w = windowOf(filters, now);
  return dir < 0 ? w.from > planStart(now, retentionDays) + MINUTE : w.to < now - MINUTE;
}

// A period that ends now, by its name; a custom range as it was chosen; otherwise dates and times.
export function periodLabel(filters, now) {
  if (filters.period === 'custom' && isTime(filters.from) && isTime(filters.to)) {
    return formatSpan(filters.from, filters.to);
  }
  if (isLive(filters, now)) {
    return (PERIODS.find(x => x.id === filters.period) || PERIODS[1]).label;
  }
  const w = windowOf(filters, now);
  return formatSpan(w.from, w.to);
}

// "Dec 15 – Dec 21" for whole days, otherwise dates and times ("Dec 20, 14:00 – 15:00").
export function formatSpan(from, to) {
  const a = new Date(from), b = new Date(to);
  if (isNaN(a.getTime()) || isNaN(b.getTime())) {
    return '';
  }
  const midnight = d => d.getHours() === 0 && d.getMinutes() === 0;
  if (midnight(a) && midnight(b) && to - from >= DAY - HOUR) {
    const last = new Date(to - 1);
    const day = d => MONTHS[d.getMonth()] + ' ' + d.getDate();
    return day(a) === day(last) ? day(a) : day(a) + ' – ' + day(last);
  }
  return formatPeriod(from, to);
}

// The duration and the slowest route are kept by the hour: the whole hours they cover, when that is
// noticeably more than the window (a short or zoomed window); null otherwise.
export function hourSpan(from, to) {
  if (!isTime(from) || !isTime(to) || !(to > from)) {
    return null;
  }
  const a = Math.floor(from / HOUR) * HOUR, b = Math.ceil(to / HOUR) * HOUR;
  return b - a - (to - from) > (to - from) / 10 ? { from: a, to: b } : null;
}

/* The calendar of the custom range (local time) */

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function startOfDay(ms) {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function nextDay(ms) {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
}

// The 42 days (six weeks, Sunday first) the calendar shows for a month, as local midnights.
export function monthGrid(year, month) {
  const first = new Date(year, month, 1).getDay();
  const days = [];
  for (let i = 0; i < 42; i++) {
    days.push(new Date(year, month, 1 - first + i).getTime());
  }
  return days;
}

export function monthLabel(year, month) {
  return MONTH_NAMES[month] + ' ' + year;
}

// "14:30" -> minutes after midnight; null when it is not a time of day.
export function parseClock(text) {
  const m = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(String(text || ''));
  if (!m) {
    return null;
  }
  const h = Number(m[1]), mi = Number(m[2]);
  return h <= 23 && mi <= 59 ? h * 60 + mi : null;
}

export function formatDay(ms) {
  const d = new Date(ms);
  return isNaN(d.getTime()) ? '' : MONTHS[d.getMonth()] + ' ' + d.getDate();
}

// What one bar of the chart covers: "15-minute bars".
export function formatStep(step) {
  if (!(step > 0)) {
    return '';
  }
  if (step % DAY === 0) {
    return step / DAY + '-day bars';
  }
  if (step % HOUR === 0) {
    return step / HOUR + '-hour bars';
  }
  return Math.max(1, Math.round(step / MINUTE)) + '-minute bars';
}

export function formatClock(ms) {
  const d = new Date(ms);
  return pad(d.getHours()) + ':' + pad(d.getMinutes());
}

// A custom range from the first day at its time to the last day at its time; 23:59 means the end
// of that day. It starts no earlier than the plan allows. Null when the times are not valid or
// nothing of it is before now.
export function customWindow(firstDay, fromClock, lastDay, toClock, now, retentionDays) {
  const a = parseClock(fromClock), b = parseClock(toClock);
  if (a === null || b === null || !isTime(firstDay) || !isTime(lastDay)) {
    return null;
  }
  const at = (day, minutes) => {
    const d = new Date(day);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(minutes / 60), minutes % 60).getTime();
  };
  const from = Math.max(at(firstDay, a), Math.ceil(planStart(now, retentionDays) / MINUTE) * MINUTE);
  const to = b === 23 * 60 + 59 ? nextDay(lastDay) : at(lastDay, b);
  return Math.min(to, now) - from >= MINUTE ? { period: 'custom', from, to, end: null } : null;
}

export function widestPeriod(retentionDays) {
  const allowed = periodOptions(retentionDays).filter(p => !p.locked);
  return allowed[allowed.length - 1].id;
}

// Status, method and duration describe requests: they apply in All and Access only.
export function requestFiltersApply(type) {
  return !type || type === 'all' || type === 'access';
}

// A request filter is set where it applies (in All it leaves only the Access logs).
export function hasAccessOnlyFilter(filters) {
  return requestFiltersApply(filters.type) && !!(filters.status || filters.method || filters.slowerThan);
}

// The list holds requests only: the Access tab, or All with a request filter.
export function listIsRequests(filters) {
  return filters.type === 'access' || hasAccessOnlyFilter(filters);
}

// Query string parameters for /rows and /summary. "now" is fixed when a search starts,
// so every page of the same search looks at the same period.
export function buildParams(filters, now) {
  const w = windowOf(filters, now);
  const params = { from: w.from, to: w.to };
  if (filters.type && filters.type !== 'all') {
    params.type = filters.type;
  }
  if (requestFiltersApply(filters.type)) {
    if (filters.status) {
      params.status = filters.status;
    }
    if (filters.method) {
      params.method = filters.method;
    }
    if (filters.slowerThan) {
      params.slowerThan = filters.slowerThan;
    }
  }
  const q = (filters.q || '').trim().slice(0, 100);
  if (q) {
    params.q = q;
  }
  return params;
}

// The numbers and the chart are about requests and follow status, method and duration, not the
// text search: the same search without type and text, so typing does not ask for them again.
export function summaryParams(filters, now) {
  const params = buildParams(filters, now);
  delete params.q;
  delete params.type;
  return params;
}

const plural = (n, word) => formatNumber(n) + ' ' + word + (n === 1 ? '' : 's');

// "Showing X of Y" when the total is known exactly: a list of requests only, whose filters the
// numbers above all follow, with nothing estimated. Otherwise how many are on the screen.
export function listCount(loaded, done, filters, summaryData) {
  const s = summaryData && summaryData.summary;
  const ignored = (summaryData && summaryData.filters && summaryData.filters.ignored) || [];
  const exact = listIsRequests(filters) && !!s && !summaryData.partial && !ignored.length && !(filters.q || '').trim();
  if (exact) {
    const total = Math.max(s.total, loaded);
    return done || loaded >= total ? plural(loaded, 'access log') : 'Showing ' + formatNumber(loaded) + ' of ' + plural(total, 'access log');
  }
  const word = listIsRequests(filters) ? 'access log' : 'log';
  return done ? plural(loaded, word) : plural(loaded, word) + ' loaded';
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

// 12,345: for counts that must read exactly (the list counter).
export function formatNumber(n) {
  if (typeof n !== 'number' || !isFinite(n)) {
    return '-';
  }
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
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

// The period the numbers cover: "Dec 20, 15:01 – Dec 21, 15:01", or one day: "Dec 21, 14:01 – 15:01".
export function formatPeriod(from, to) {
  const a = new Date(from), b = new Date(to);
  if (isNaN(a.getTime()) || isNaN(b.getTime())) {
    return '';
  }
  const day = d => MONTHS[d.getMonth()] + ' ' + d.getDate();
  const hm = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
  if (day(a) === day(b) && a.getFullYear() === b.getFullYear()) {
    return day(a) + ', ' + hm(a) + ' – ' + hm(b);
  }
  return day(a) + ', ' + hm(a) + ' – ' + day(b) + ', ' + hm(b);
}

// The time a bar covers, for its tooltip: "Dec 19, 15:15 – 15:30".
export function formatRange(ms, step) {
  const d = new Date(ms);
  if (isNaN(d.getTime())) {
    return '-';
  }
  const day = MONTHS[d.getMonth()] + ' ' + d.getDate();
  if (step >= DAY) {
    return day;
  }
  const end = new Date(ms + step);
  const hm = x => pad(x.getHours()) + ':' + pad(x.getMinutes());
  return day + ', ' + hm(d) + ' – ' + hm(end);
}

// Vertical axis: a round maximum and 2 to 4 round steps (whole requests).
export function yAxis(maxCount) {
  if (!(maxCount > 0)) {
    return { max: 1, ticks: [0, 1] };
  }
  const raw = maxCount / 3;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = Math.max(1, [1, 2, 5, 10].map(m => m * mag).filter(v => v >= raw)[0]);
  const max = Math.ceil(maxCount / step) * step;
  const ticks = [];
  for (let v = 0; v <= max; v += step) {
    ticks.push(v);
  }
  return { max, ticks };
}

const TICK_STEPS = [60000, 5 * 60000, 10 * 60000, 15 * 60000, 30 * 60000, HOUR, 2 * HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR, DAY, 2 * DAY, 7 * DAY];
const localMs = t => t - new Date(t).getTimezoneOffset() * 60000;

// Marks of the time axis at round local times, at most "max" of them. Each has the index of
// the bar it starts and a label: the time, or the day at midnight.
export function axisTicks(bars, step, max = 6) {
  const list = bars || [];
  if (!list.length) {
    return [];
  }
  for (const every of TICK_STEPS) {
    if (every < step || every % step !== 0) {
      continue;
    }
    const at = [];
    list.forEach((b, i) => {
      if (localMs(b.t) % every === 0) {
        at.push(i);
      }
    });
    if (at.length && at.length <= max) {
      return at.map(i => {
        const d = new Date(list[i].t);
        const midnight = d.getHours() === 0 && d.getMinutes() === 0;
        const label = every >= DAY || midnight ? MONTHS[d.getMonth()] + ' ' + d.getDate() : pad(d.getHours()) + ':' + pad(d.getMinutes());
        return { i, t: list[i].t, label };
      });
    }
  }
  return [{ i: 0, t: list[0].t, label: formatAxis(list[0].t, step, step * list.length) }];
}

// Bar heights in pixels: errors at the bottom, the rest on top, never taller than the plot.
export function chartModel(summary, height) {
  const bars = (summary && summary.bars) || [];
  const axis = yAxis(bars.reduce((m, b) => Math.max(m, b.n || 0), 0));
  return {
    axis,
    bars: bars.map(b => {
      const n = Math.max(0, b.n || 0);
      const e = Math.min(Math.max(0, b.e || 0), n);
      const total = n > 0 ? Math.max(2, Math.round((n / axis.max) * height)) : 0;
      const errorHeight = e > 0 ? Math.min(total, Math.max(2, Math.round((e / n) * total))) : 0;
      return { t: b.t, n, e, height: total, errorHeight, okHeight: total - errorHeight };
    }),
  };
}

// A message with a stack trace written on one line gets one line per frame.
export function formatMessage(text) {
  const s = String(text === undefined || text === null ? '' : text);
  if (s.indexOf('\n') >= 0) {
    return s;
  }
  const frames = s.match(/\sat\s+\S[^]*?:\d+:\d+/g) || [];
  return frames.length >= 2 ? s.replace(/\s+at\s+/g, '\n    at ') : s;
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

/* New logs while the screen is open */

export const FRESH_POLL_MS = 15000;
export const FRESH_IDLE_MS = 10 * MINUTE;

// The time after which a log is new: the newest one on the screen, or shortly before the list was loaded.
export function freshSince(rows, loadedAt) {
  const first = rows && rows[0];
  return first && typeof first.t === 'number' ? first.t : loadedAt - MINUTE;
}

// What the list is filtered by, without the window: the count of new logs has its own start.
export function freshParams(filters, now, since) {
  const params = buildParams(filters, now);
  delete params.from;
  delete params.to;
  params.since = since;
  return params;
}

export function freshLabel(count, more) {
  if (!(count > 0)) {
    return null;
  }
  return more ? formatNumber(count) + '+ new logs' : plural(count, 'new log');
}

// How long ago the list was last known to be complete.
export function agoLabel(at, now) {
  if (typeof at !== 'number' || !isFinite(at)) {
    return '';
  }
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 10) {
    return 'Updated just now';
  }
  if (s < 60) {
    return 'Updated ' + Math.floor(s / 10) * 10 + ' s ago';
  }
  if (s < 3600) {
    return 'Updated ' + Math.floor(s / 60) + ' min ago';
  }
  return 'Updated ' + Math.floor(s / 3600) + ' h ago';
}

// Days the numbers say are too big to read at once: asked for as soon as the period shows them,
// not only when the list scrolls down to them.
export function preparingDays(summaryData) {
  const days = (summaryData && summaryData.days) || [];
  return days.filter(d => d && d.source === 'preparing').map(d => d.day);
}

// What to say about days that are not in the list.
export function gapMessage(gaps) {
  const list = gaps || [];
  const preparing = list.filter(g => g.state === 'preparing').map(g => g.day);
  const failed = list.filter(g => g.state === 'failed');
  const out = [];
  if (preparing.length) {
    out.push({ kind: 'preparing', days: preparing, text: 'Preparing the access logs of ' + preparing.join(', ') + '. This takes a few minutes for busy days; this page updates by itself.' });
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
  const shown = Number(config.retentionDays) === 1 ? '24 hours' : days(config.retentionDays);
  return 'Your plan shows the last ' + shown + ' of logs. ' + config.upgrade.name + ' shows ' + days(config.upgrade.days) + '.';
}

// Under the list, when it reached the oldest log the plan shows.
// The window starts where the plan stops, so the end of the list is the plan's limit.
export function reachesPlanLimit(from, now, retentionDays) {
  return typeof from === 'number' && from <= planStart(now, retentionDays) + MINUTE;
}

export function cutText(config) {
  if (!config || !config.upgrade) {
    return null;
  }
  return 'That is as far back as your plan goes. ' + config.upgrade.name + ' shows ' + config.upgrade.days + ' days.';
}

// Under the list, when the search looked at all the logs one search may (the API says how many).
export function scanLimitText(limit, found) {
  const n = limit && limit.rows > 0 ? formatNumber(limit.rows) + ' ' : '';
  return 'This search looked at the newest ' + n + 'logs of the period' +
    (found ? '.' : ' and found nothing.') + ' Choose a shorter period or add a filter to search older logs.';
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

export function fetchFresh(app, params) {
  return axios.get(base(app) + '/fresh', { withCredentials: true, params }).then(r => r.data);
}

export function prepareDays(app, days) {
  return axios.post(base(app) + '/prepare', { days }, { withCredentials: true }).then(r => r.data);
}

export function exportCsv(app, params) {
  return axios.post(base(app) + '/export', params, { withCredentials: true, responseType: 'blob' }).then(r => r.data);
}
