/*
 * Logs explorer: one list for access, info, error and system logs, in two pages.
 *   Live     the most recent logs, read from the log database: the same on every plan.
 *   History  the logs stored in log files, with the numbers and the chart of the period:
 *            paid plans, as far back as the plan shows.
 *
 * Log content is written by the app and by whoever calls it. It is rendered as
 * text only: no HTML, no links built from it.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import B4aEmptyState from 'components/B4aEmptyState/B4aEmptyState.react';
import Icon from 'components/Icon/Icon.react';
import Toolbar from 'components/Toolbar/Toolbar.react';
import { UpgradeGateButton } from 'components/UpgradeCheckout/UpgradeCheckout.react';
import { UpgradeGate } from 'lib/upgradeEvents';
import * as logsV2 from 'lib/logsV2';
import PeriodControl from 'dashboard/Data/Logs/LogsExplorerPeriod.react';
import { AddFilter, FilterChip } from 'dashboard/Data/Logs/LogsExplorerFilters.react';
import LogsChart from 'dashboard/Data/Logs/LogsExplorerChart.react';
import styles from 'dashboard/Data/Logs/LogsExplorer.scss';

const PREPARE_POLL_MS = 10000;
const PREPARE_MAX_POLLS = 60;
const AGO_TICK_MS = 5000;
const AUTO_CONTINUE = 5;
const EMPTY_LOADS_BEFORE_ASKING = 3;
const SCROLL_AHEAD = 600; // px: the next page loads when the end of the list is this close to the screen
const SEARCH_DELAY_MS = 600;
const DOCS_URL = 'https://www.back4app.com/docs/platform/parse-server-logs';
const TYPE_LABELS = { access: 'Access', info: 'Info', error: 'Error', system: 'System' };
// Header of the text column: only routes in Access, only messages in the other types.
const TEXT_HEADS = { access: 'Route', info: 'Message', error: 'Message', system: 'Message' };
// Short enough for the search box on a 1280 px screen.
const SEARCH_HINTS = { access: 'Search route or IP', info: 'Search message', error: 'Search message', system: 'Search message' };
const REQUEST_FILTERS_TITLE = 'Status, method and duration apply to access logs: use All or Access.';

const cx = (...names) => names.filter(Boolean).join(' ');

const Spinner = () => (
  <span className={styles.spinner}>
    <Icon name="status-spinner" width={16} height={16} fill="#1377B8" />
  </span>
);

const Stat = ({ label, value, detail, tone, route }) => (
  <div className={styles.stat}>
    <div className={styles.statLabel}>{label}</div>
    <div className={cx(styles.statValue, route && styles.statRoute, tone && styles[tone])} title={typeof value === 'string' ? value : undefined}>{value}</div>
    <div className={styles.statDetail} title={typeof detail === 'string' ? detail : undefined}>{detail}</div>
  </div>
);

const Overview = ({ state, search, onRange }) => {
  const data = state.data;
  const s = (data && data.summary) || null;
  const slow = s && s.slowestRoute;
  const filtered = logsV2.hasAccessOnlyFilter(search.filters);
  const q = (search.filters.q || '').trim();
  const hours = s && s.total > 0 && data.window ? logsV2.hourSpan(data.window.from, data.window.to) : null;
  return (
    <section className={cx(styles.card, state.loading && styles.dim)}>
      <div className={styles.cardHead}>
        <span className={styles.cardTitle}>Access logs</span>
        <span className={styles.cardMeta}>{data && data.window ? logsV2.formatPeriod(data.window.from, data.window.to) : ''}</span>
      </div>
      <div className={styles.stats}>
        <Stat label="Access logs" value={s ? logsV2.formatNumber(s.total) : '-'} detail={filtered ? 'Matching the filters' : 'In this period'} />
        <Stat
          label="Errors"
          value={s ? logsV2.formatNumber(s.errors) : '-'}
          tone={s && s.errors > 0 ? 'toneError' : null}
          detail={s && s.total > 0 ? logsV2.formatPercent(s.errorRate) + ' of access logs' + (s.errors5xx > 0 ? ', ' + logsV2.formatNumber(s.errors5xx) + ' are 5xx' : '') : 'No access logs'}
        />
        <Stat label="Duration (p95)" value={s && s.total > 0 ? logsV2.formatDuration(s.p95) : '-'} detail="95% took this or less" />
        <Stat
          label="Slowest route"
          route
          value={slow ? String(slow.path) : '-'}
          detail={slow ? 'Avg ' + logsV2.formatDuration(slow.avg) + ', max ' + logsV2.formatDuration(slow.max) + ', ' + logsV2.formatNumber(slow.count) + (slow.count === 1 ? ' access log' : ' access logs') : 'Not enough access logs'}
        />
      </div>
      <LogsChart summary={s} onRange={onRange} />
      {state.error ? <div className={styles.cardNote}>The numbers are temporarily unavailable.</div> : null}
      {data && data.partial ? <div className={styles.cardNote}>The most recent days count only their latest access logs: the numbers may be lower than the real ones.</div> : null}
      {hours ? <div className={styles.cardNote}>{'Duration and slowest route are kept by the hour, so they cover ' + logsV2.formatPeriod(hours.from, hours.to) + '.'}</div> : null}
      {q ? <div className={styles.cardNote}>The text search applies to the list below, not to these numbers.</div> : null}
    </section>
  );
};

const Detail = ({ row }) => {
  const time = logsV2.formatTime(row.t) + ' (UTC ' + logsV2.formatUtc(row.t) + ')';
  if (row.type !== 'access') {
    return (
      <div className={styles.detail}>
        <div className={styles.detailGrid}>
          <span className={styles.detailName}>Time</span>
          <span className={styles.detailValue}>{time}</span>
        </div>
        <pre className={styles.message}>{logsV2.formatMessage(logsV2.rowText(row))}</pre>
        {row.truncated ? <div className={styles.detailNote}>The message is longer than 8 KB: only its start is shown.</div> : null}
      </div>
    );
  }
  const items = [
    ['Time', time],
    ['Method', row.method],
    ['Status', String(row.status)],
    ['Route', row.route],
    ['Duration', logsV2.formatDuration(row.duration)],
    ['Client IP', row.ip || '-'],
    ['Request size', logsV2.formatBytes(row.bytesIn)],
    ['Response size', logsV2.formatBytes(row.bytesOut)],
  ];
  return (
    <div className={styles.detail}>
      <div className={styles.detailGrid}>
        {items.map(([name, value]) => (
          <React.Fragment key={name}>
            <span className={styles.detailName}>{name}</span>
            <span className={styles.detailValue}>{value}</span>
          </React.Fragment>
        ))}
      </div>
    </div>
  );
};

const Row = ({ row, open, onToggle, requestCols }) => {
  const tone = logsV2.rowTone(row);
  const access = row.type === 'access';
  return (
    <li className={cx(styles.row, open && styles.rowOpen)}>
      <div
        className={styles.rowLine}
        onClick={onToggle}
        role="button"
        tabIndex={0}
        aria-expanded={open}
        onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onToggle();
          }
        }}
      >
        <span className={styles.colTime} title={'UTC ' + logsV2.formatUtc(row.t)}>{logsV2.formatTime(row.t)}</span>
        <span className={styles.colType}><span className={cx(styles.pill, styles['pill_' + row.type])}>{TYPE_LABELS[row.type] || row.type}</span></span>
        {requestCols ? <span className={cx(styles.colStatus, access && styles['tone_' + tone])}>{access ? row.status : ''}</span> : null}
        {requestCols ? <span className={styles.colMethod}>{access ? row.method : ''}</span> : null}
        <span className={cx(styles.colText, !access && tone === 'error' && styles.textError)}>{logsV2.rowText(row)}</span>
        {requestCols ? <span className={styles.colDuration}>{access ? logsV2.formatDuration(row.duration) : ''}</span> : null}
      </div>
      {open ? <Detail row={row} /> : null}
    </li>
  );
};

// onTrigger receives the function that opens the upgrade, for the locked periods of the menu.
const UpgradeLine = ({ config, logView, onTrigger, text, bottom }) => {
  const sentence = text || logsV2.upgradeText(config);
  if (!sentence || !config.upgrade) {
    return null;
  }
  return (
    <div className={cx(styles.banner, bottom && styles.bannerBottom)}>
      <span className={styles.bannerIcon}><Icon name="b4a-lock-icon" width={14} height={14} /></span>
      <span className={styles.bannerText}>{sentence}</span>
      <UpgradeGateButton
        gate={UpgradeGate.LOGS_RETENTION}
        plan={config.upgrade.name}
        logView={!!logView}
        renderTrigger={open => {
          if (onTrigger) {
            onTrigger(open);
          }
          return (
            <a href="#" className={styles.bannerCta} onClick={open}>Upgrade to {config.upgrade.name}</a>
          );
        }}
      />
    </div>
  );
};

// Its own clock, so the list is not drawn again every few seconds.
const UpdatedAgo = ({ at }) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), AGO_TICK_MS);
    return () => clearInterval(timer);
  }, [at]);
  return <span className={styles.toolbarNote}>{logsV2.agoLabel(at, now)}</span>;
};

const NO_FRESH = { count: 0, more: false };

// The type tab the list on the screen was asked with.
const shownType = search => (search.filters && search.filters.type) || 'all';

const EMPTY_LIST = { loading: true, rows: [], cursor: null, done: false, gaps: [], window: null, error: null, more: false, emptyLoads: 0, capped: false, busy: false, limit: null };

// view: 'live' or 'history'. links: where the other pages of Logs are ({ live, history, classic }).
const LogsExplorerPanel = ({ app: currentApp, config, view = 'live', links = {} }) => {
  // Same app, new object (the context replaces it while the dashboard loads): nothing to load again.
  const app = useMemo(() => currentApp, [currentApp.slug]);
  const navigate = useNavigate();
  const liveView = view === 'live';
  // How far back this page goes: Live the same for everyone, History what the plan shows.
  const days = logsV2.viewDays(config, view);
  // Coming back to the page: what it showed is on the screen at once (same tab, same filters), dimmed
  // while the list is loaded again behind it.
  const [kept] = useState(() => logsV2.keptPage(currentApp, view, Date.now()));
  const [filters, setFilters] = useState(() => (kept ? kept.filters : logsV2.defaultFilters(view)));
  const [text, setText] = useState(() => (kept ? kept.filters.q || '' : ''));
  const [search, setSearch] = useState(() => ({ filters: kept ? kept.filters : logsV2.defaultFilters(view), now: Date.now(), n: 0, reason: 'start' }));
  // The numbers and the chart are of History, and about requests: Live never asks for them.
  const [summary, setSummary] = useState(() => ({ loading: !liveView && logsV2.requestFiltersApply(kept ? kept.filters.type : 'all'), data: kept ? kept.summary : null, key: null, error: false }));
  const [coverage, setCoverage] = useState(() => (kept ? kept.coverage : null));
  const [refreshes, setRefreshes] = useState(0);
  const [list, setList] = useState(() => (kept && kept.rows.length ? Object.assign({}, EMPTY_LIST, { rows: kept.rows, window: kept.window }) : EMPTY_LIST));
  const [openRow, setOpenRow] = useState(null);
  const [exporting, setExporting] = useState({ busy: false, message: null });
  const [inView, setInView] = useState(false);
  const [fresh, setFresh] = useState(NO_FRESH);
  const [asOf, setAsOf] = useState(null);
  const [summaryTick, setSummaryTick] = useState(0);
  const active = useRef(Date.now());
  const summaryPolls = useRef(0);
  const run = useRef(0);
  const summaryRun = useRef(0);
  const summaryKey = useRef(null);
  const polls = useRef(0);
  const prepared = useRef({});
  const openUpgrade = useRef(null);
  // A locked period offers the plan that shows it, which is not always the next plan up.
  const openPlan = useRef({});
  const otherPlans = config.upgrade && !liveView
    ? logsV2.periodOptions(days).map(o => o.plan).filter((name, i, all) => name && name !== config.upgrade.name && all.indexOf(name) === i)
    : [];
  const observer = useRef(null);
  const sentinelEl = useRef(null);
  const latest = useRef({ list, search, summary, coverage });
  latest.current = { list, search, summary, coverage };
  // Live: the list when it is everything the app has for its search text ({ q, rows, window, at }). The
  // other type tabs are then the same rows, filtered here instead of asked again.
  const whole = useRef(null);
  // The search (its number) whose rows were filtered here instead of asked.
  const [filteredHere, setFilteredHere] = useState(null);

  // Leaving the page: what it shows is kept for when the person comes back.
  useEffect(() => () => {
    const cur = latest.current;
    const settled = !cur.list.loading && !cur.list.error;
    logsV2.keepPage(app, view, { filters: cur.search.filters, rows: settled ? cur.list.rows : [], window: settled ? cur.list.window : null, summary: cur.summary.data, coverage: cur.coverage });
  }, [app, view]);

  // reason: 'filters', 'text', 'refresh' or 'poll' (a quiet look again while days are prepared).
  const start = useCallback((next, reason) => {
    if (reason !== 'poll') {
      polls.current = 0;
      summaryPolls.current = 0;
    }
    setFilters(next);
    setSearch(prev => ({ filters: next, now: Date.now(), n: prev.n + 1, reason }));
  }, []);

  const change = (name, value) => {
    if (name === 'period' && !logsV2.isPeriodAllowed(value, days)) {
      return;
    }
    start(Object.assign({}, filters, { [name]: value, q: text }), 'filters');
  };

  const refresh = e => {
    if (e && e.preventDefault) {
      e.preventDefault();
    }
    setRefreshes(n => n + 1);
    start(Object.assign({}, filters, { q: text }), 'refresh');
  };

  // A new window of time, from the period control or from the chart.
  const setWindow = next => start(Object.assign({}, next, { q: text }), 'filters');
  const zoom = (from, to) => setWindow(Object.assign({}, filters, { period: 'custom', from, to, end: null }));

  const clearFilters = () => {
    setText('');
    start(Object.assign({}, filters, { status: '', method: '', slowerThan: '', q: '' }), 'filters');
  };

  // The text is applied when typing stops, or at once with Enter.
  useEffect(() => {
    if (text.trim() === (filters.q || '').trim()) {
      return undefined;
    }
    const timer = setTimeout(() => start(Object.assign({}, filters, { q: text }), 'text'), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text, filters, start]);

  // Loads pages until there is something to show (a page can come back empty when the scan limit is reached).
  const loadPages = useCallback((id, params, cursor, acc, tries) => {
    return logsV2.fetchRows(app, params, cursor).then(page => {
      if (run.current !== id) {
        return null;
      }
      const merged = {
        rows: acc.rows.concat(page.rows || []),
        gaps: acc.gaps.concat(page.gaps || []),
        cursor: page.cursor || null,
        done: !!page.done,
        window: page.window || acc.window || null,
        busy: !!page.busy,
        limit: page.limit || null,
      };
      // A busy server is not asked again right away: the list says so and offers to try again.
      if (!page.done && page.cursor && !page.busy && !(page.rows || []).length && tries < AUTO_CONTINUE) {
        return loadPages(id, params, page.cursor, merged, tries + 1);
      }
      return merged;
    });
  }, [app]);

  // The numbers are about requests and do not follow the text: typing does not ask for them again.
  const loadSummary = useCallback((s, quiet) => {
    if (liveView || !logsV2.requestFiltersApply(s.filters.type)) {
      return;
    }
    const sp = logsV2.viewParams(view, logsV2.summaryParams(s.filters, s.now));
    const key = [sp.from, sp.to, sp.status, sp.method, sp.slowerThan].map(v => (typeof v === 'number' ? Math.ceil(v / 60000) : v)).join('|');
    if (key === summaryKey.current && s.reason === 'text' && !quiet) {
      return;
    }
    summaryKey.current = key;
    const sid = ++summaryRun.current;
    if (!quiet) {
      setSummary(prev => ({ loading: true, data: prev.data, key: prev.key, error: false }));
    }
    logsV2.fetchSummary(app, sp).then(
      data => (summaryRun.current === sid ? setSummary({ loading: false, data, key, error: false }) : null),
      () => (summaryRun.current === sid ? setSummary(prev => (quiet && prev.data ? prev : { loading: false, data: null, key, error: true })) : null)
    );
  }, [app, view, liveView]);

  useEffect(() => {
    const id = ++run.current;
    const quiet = search.reason === 'poll';
    // Another type tab of a list that is whole and was seen complete not long ago: its rows are already here.
    const local = liveView && search.reason === 'filters' ? logsV2.rowsOfType(whole.current, search.filters, Date.now()) : null;
    if (local) {
      setOpenRow(null);
      setFresh(NO_FRESH);
      // The rows are as old as the whole list: the look for new logs of this tab goes out right away.
      setFilteredHere(search.n);
      setList(Object.assign({}, EMPTY_LIST, { loading: false, rows: local, done: true, window: whole.current.window }));
      return;
    }
    const params = logsV2.viewParams(view, logsV2.buildParams(search.filters, search.now));
    if (liveView && search.reason === 'refresh') {
      // The person asked to look again: the server reads the log database instead of what it remembers.
      params.refresh = 1;
    }
    if (!quiet) {
      setOpenRow(null);
      setFresh(NO_FRESH);
      setList(prev => Object.assign({}, prev, { loading: true, error: null }));
    }
    loadSummary(search, quiet);
    loadPages(id, params, null, { rows: [], gaps: [], window: null }, 0).then(
      page => {
        if (!page) {
          return;
        }
        const rows = page.rows.slice(0, logsV2.MAX_LIST_ROWS);
        const loaded = { loading: false, rows, cursor: page.cursor, done: page.done, gaps: page.gaps, window: page.window, error: null, more: false, emptyLoads: 0, capped: page.rows.length >= logsV2.MAX_LIST_ROWS && !page.done, busy: page.busy, limit: page.limit };
        setList(loaded);
        whole.current = liveView && logsV2.isWholeList(search.filters, loaded) ? { q: (search.filters.q || '').trim(), rows, window: page.window, at: Date.now() } : null;
        if (!quiet) {
          setAsOf(Date.now());
        }
      },
      err => (run.current === id ? setList(Object.assign({}, EMPTY_LIST, { loading: false, done: true, error: logsV2.errorMessage(err) })) : null)
    );
  }, [search, app, view, loadPages, loadSummary]);

  // History says how far the log files go: asked when the page opens and on every refresh.
  useEffect(() => {
    if (liveView) {
      return undefined;
    }
    let on = true;
    logsV2.fetchCoverage(app).then(c => (on ? setCoverage(c && typeof c === 'object' ? c : null) : null), () => undefined);
    return () => {
      on = false;
    };
  }, [app, liveView, refreshes]);

  // Big days the numbers know about before the list reaches them: ask for them as soon as the period
  // shows them, and look at the numbers again (not the list, which would lose its place).
  const summaryDays = !summary.loading && summary.key === summaryKey.current ? logsV2.preparingDays(summary.data).join(',') : '';
  useEffect(() => {
    if (!summaryDays || summaryPolls.current >= PREPARE_MAX_POLLS) {
      return undefined;
    }
    const wanted = summaryDays.split(',').filter(d => !prepared.current[d]);
    if (wanted.length) {
      wanted.forEach(d => {
        prepared.current[d] = true;
      });
      logsV2.prepareDays(app, wanted, view).catch(() => undefined);
    }
    const timer = setTimeout(() => {
      summaryPolls.current += 1;
      setSummaryTick(n => n + 1);
    }, PREPARE_POLL_MS);
    return () => clearTimeout(timer);
  }, [summaryDays, summaryTick, app, view]);

  useEffect(() => {
    if (summaryTick > 0) {
      loadSummary(latest.current.search, true);
    }
  }, [summaryTick, loadSummary]);

  // New logs (Live only: log files do not change by the minute): while the period ends now, the tab is
  // on the screen and someone is using it, ask every few seconds how many arrived. The list does not
  // move by itself: the count is shown and a click loads them.
  const newestShown = list.rows.length ? list.rows[0].t : null;
  const listSettled = !list.loading && !list.error;
  useEffect(() => {
    if (!liveView || !listSettled || !logsV2.isLive(search.filters, Date.now())) {
      return undefined;
    }
    const params = logsV2.viewParams(view, logsV2.freshParams(search.filters, search.now, logsV2.freshSince(newestShown === null ? [] : [{ t: newestShown }], search.now)));
    let stopped = false;
    let asking = false;
    let timer = null;
    let lastAsk = Date.now();
    let delay = logsV2.FRESH_POLL_MS;
    // The next question goes out when the server says (it asks for longer when the log database is slow).
    const again = (ms, fn) => {
      clearTimeout(timer);
      delay = ms;
      timer = setTimeout(fn, ms);
    };
    const ask = () => {
      if (stopped || asking) {
        return;
      }
      // Nobody is looking: nothing is asked, and the clock keeps going for when someone comes back.
      if (document.hidden || Date.now() - active.current > logsV2.FRESH_IDLE_MS) {
        again(logsV2.FRESH_POLL_MS, ask);
        return;
      }
      asking = true;
      lastAsk = Date.now();
      logsV2.fetchFresh(app, params).then(
        r => {
          asking = false;
          if (stopped) {
            return;
          }
          again(logsV2.freshDelay(r), ask);
          // "busy": the server did not look this time; the screen keeps what it has.
          if (!r || r.busy) {
            return;
          }
          const count = Number(r.count) || 0;
          setFresh(prev => (prev.count === count && prev.more === !!r.more ? prev : { count, more: !!r.more }));
          if (count) {
            // There is something the whole list does not have: the next tab is asked, not filtered here.
            whole.current = null;
          } else if (!r.partial) {
            const at = Date.now() - logsV2.freshAge(r);
            setAsOf(prev => Math.max(prev || 0, at));
            if (logsV2.isWholeSearch(whole.current, search.filters)) {
              whole.current.at = Math.max(whole.current.at, at);
            }
          }
        },
        () => {
          asking = false;
          if (!stopped) {
            again(logsV2.FRESH_RETRY_MS, ask);
          }
        }
      );
    };
    const wake = () => {
      const idle = Date.now() - active.current > logsV2.FRESH_IDLE_MS;
      active.current = Date.now();
      if (idle || (!document.hidden && Date.now() - lastAsk > delay)) {
        ask();
      }
    };
    // A list that was filtered here, not loaded, is as old as the list it came from: ask right away.
    // (Its rows reach the screen one render after its search, so the search alone does not say it.)
    again(filteredHere === search.n ? 0 : logsV2.FRESH_POLL_MS, ask);
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('mousemove', wake);
    window.addEventListener('keydown', wake);
    window.addEventListener('scroll', wake, true);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('mousemove', wake);
      window.removeEventListener('keydown', wake);
      window.removeEventListener('scroll', wake, true);
    };
  }, [listSettled, newestShown, search, filteredHere, app, view, liveView]);

  // Days too big to read at once are prepared in the background: ask for them once and look again.
  useEffect(() => {
    const days = list.gaps.filter(g => g.state === 'preparing').map(g => g.day);
    if (!days.length || list.loading || polls.current >= PREPARE_MAX_POLLS) {
      return undefined;
    }
    const wanted = days.filter(d => !prepared.current[d]);
    if (wanted.length) {
      wanted.forEach(d => {
        prepared.current[d] = true;
      });
      logsV2.prepareDays(app, wanted, view).catch(() => undefined);
    }
    const timer = setTimeout(() => {
      polls.current += 1;
      const current = latest.current.search;
      setSearch({ filters: current.filters, now: current.now, n: current.n + 1, reason: 'poll' });
    }, PREPARE_POLL_MS);
    return () => clearTimeout(timer);
  }, [list.gaps, list.loading, app, view]);

  const loadMore = useCallback(() => {
    const cur = latest.current.list;
    const s = latest.current.search;
    if (cur.loading || cur.more || cur.done || !cur.cursor || cur.capped) {
      return;
    }
    const id = run.current;
    setList(prev => Object.assign({}, prev, { more: true }));
    loadPages(id, logsV2.viewParams(view, logsV2.buildParams(s.filters, s.now)), cur.cursor, { rows: [], gaps: [], window: cur.window }, 0).then(
      page => {
        if (!page) {
          return;
        }
        setList(prev => {
          const all = prev.rows.concat(page.rows);
          const capped = all.length >= logsV2.MAX_LIST_ROWS && !page.done;
          return Object.assign({}, prev, {
            rows: all.slice(0, logsV2.MAX_LIST_ROWS),
            cursor: page.cursor,
            done: page.done,
            gaps: prev.gaps.concat(page.gaps),
            more: false,
            capped,
            busy: page.busy,
            limit: page.limit,
            emptyLoads: page.rows.length ? 0 : prev.emptyLoads + 1,
          });
        });
      },
      err => (run.current === id ? setList(prev => Object.assign({}, prev, { more: false, error: logsV2.errorMessage(err) })) : null)
    );
  }, [loadPages, view]);

  // Infinite scroll: the next page loads when the end of the list comes near the screen.
  const sentinel = useCallback(el => {
    sentinelEl.current = el;
    if (observer.current) {
      observer.current.disconnect();
      observer.current = null;
    }
    if (el && typeof window.IntersectionObserver === 'function') {
      observer.current = new window.IntersectionObserver(entries => setInView(entries[entries.length - 1].isIntersecting), { rootMargin: '0px 0px ' + SCROLL_AHEAD + 'px 0px' });
      observer.current.observe(el);
    } else {
      setInView(false);
    }
  }, []);

  const canScrollLoad = !list.loading && !list.more && !list.done && !!list.cursor && !list.error && !list.capped && !list.busy && !list.limit && list.emptyLoads < EMPTY_LOADS_BEFORE_ASKING;
  useEffect(() => {
    if (!inView || !canScrollLoad) {
      return;
    }
    // The observer reports a frame late: right after a page lands it can still say the end is near,
    // so the position is checked again (without this, every scroll loaded two pages).
    const el = sentinelEl.current;
    if (el && el.getBoundingClientRect().top > window.innerHeight + SCROLL_AHEAD) {
      return;
    }
    loadMore();
  }, [inView, canScrollLoad, loadMore]);

  const keepSearching = e => {
    e.preventDefault();
    setList(prev => Object.assign({}, prev, { emptyLoads: 0 }));
    loadMore();
  };

  const download = e => {
    if (e && e.preventDefault) {
      e.preventDefault();
    }
    // The CSV of a search comes from the log files, like every export: it is offered in History.
    if (exporting.busy || liveView) {
      return;
    }
    setExporting({ busy: true, message: null });
    logsV2.exportCsv(app, logsV2.viewParams(view, logsV2.buildParams(search.filters, search.now))).then(
      blob => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'logs-' + new Date(search.now).toISOString().slice(0, 10) + '.csv';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(url);
        setExporting({ busy: false, message: null });
      },
      err => setExporting({ busy: false, message: logsV2.exportErrorMessage(err) })
    );
  };

  const allGaps = list.gaps.concat(summaryDays ? summaryDays.split(',').map(day => ({ day, state: 'preparing' })) : []);
  const notices = logsV2.gapMessage(allGaps.filter((g, i, all) => all.findIndex(o => o.day === g.day && o.state === g.state) === i).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0)), view);
  const freshText = liveView ? logsV2.freshLabel(fresh.count, fresh.more) : null;
  // The period ends now, so a refresh brings newer logs.
  const endsNow = logsV2.isLive(search.filters, Date.now());
  const coverageLine = liveView ? null : logsV2.coverageText(coverage);
  const missingTypes = liveView ? null : logsV2.missingTypesText(coverage, shownType(search));
  const requestsView = logsV2.requestFiltersApply(filters.type);
  const shownFilters = search.filters;
  const requestCols = logsV2.requestFiltersApply(shownFilters.type);
  const accessOnlyInAll = shownFilters.type === 'all' && logsV2.hasAccessOnlyFilter(shownFilters);
  const summaryForCount = !summary.loading && summary.key === summaryKey.current ? summary.data : null;
  const busy = list.loading || (!liveView && summary.loading);
  const ioMissing = typeof window.IntersectionObserver !== 'function';
  const reachedCut = !liveView && list.done && list.window && (list.window.cut || logsV2.reachesPlanLimit(logsV2.windowOf(shownFilters, search.now).from, search.now, days));
  const searched = !!(shownFilters.q || '').trim() || logsV2.hasAccessOnlyFilter(shownFilters);
  const countText = list.loading && !list.rows.length ? 'Loading logs' : logsV2.listCount(list.rows.length, list.done, shownFilters, summaryForCount);

  return (
    <div>
      <div className={styles.content}>
        <div className={styles.headRow}>
          <div className={styles.segmented} role="tablist" aria-label="Log type">
            {logsV2.TYPES.map(t => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={filters.type === t.id}
                aria-describedby={'logs-type-hint-' + t.id}
                className={cx(styles.segment, filters.type === t.id && styles.segmentActive)}
                onClick={() => (filters.type === t.id ? null : change('type', t.id))}
              >
                {t.label}
                <span id={'logs-type-hint-' + t.id} role="tooltip" className={styles.segmentHint}>{t.hint}</span>
              </button>
            ))}
          </div>
          {liveView ? null : <PeriodControl
            filters={filters}
            now={Date.now()}
            retentionDays={days}
            canUpgrade={!!config.upgrade}
            onChange={setWindow}
            onLocked={plan => {
              const open = (plan && openPlan.current[plan]) || openUpgrade.current;
              return open ? open() : null;
            }}
          />}
        </div>

        {liveView ? null : <UpgradeLine config={config} logView onTrigger={open => { openUpgrade.current = open; }} />}
        {otherPlans.map(name => (
          <UpgradeGateButton
            key={name}
            gate={UpgradeGate.LOGS_RETENTION}
            plan={name}
            renderTrigger={open => {
              openPlan.current[name] = open;
              return null;
            }}
          />
        ))}

        <div className={styles.filterRow}>
          <form
            className={styles.search}
            role="search"
            onSubmit={e => {
              e.preventDefault();
              start(Object.assign({}, filters, { q: text }), 'text');
            }}
          >
            <span className={styles.searchIcon}><Icon name="search-outline" width={14} height={14} /></span>
            <input
              className={styles.searchInput}
              type="search"
              maxLength={100}
              placeholder={SEARCH_HINTS[filters.type] || 'Search logs'}
              title="Searches the route, the IP and the message"
              aria-label="Search"
              value={text}
              onChange={e => setText(e.target.value)}
            />
            {text ? (
              <button
                type="button"
                className={styles.searchClear}
                title="Clear the search"
                onClick={() => {
                  setText('');
                  start(Object.assign({}, filters, { q: '' }), 'text');
                }}
              >
                <Icon name="close" width={10} height={10} />
              </button>
            ) : null}
          </form>
          <AddFilter filters={filters} disabled={!requestsView} disabledTitle={REQUEST_FILTERS_TITLE} onSet={change} />
          {logsV2.REQUEST_FILTERS.filter(f => filters[f.name]).map(f => (
            <FilterChip key={f.name} field={f} value={filters[f.name]} disabled={!requestsView} disabledTitle={REQUEST_FILTERS_TITLE} onSet={change} />
          ))}
          <span className={styles.resultCount} aria-live="polite">{countText}</span>
        </div>

        {liveView ? (
          <div className={styles.hint}>
            <Icon name="b4a-info-circle" width={14} height={14} />
            <span>
              {logsV2.LIVE_TEXT}{' '}
              {links.history ? <Link className={styles.linkButton} to={links.history}>Open History</Link> : null}
            </span>
          </div>
        ) : null}
        {coverageLine ? (
          <div className={styles.hint}>
            <Icon name="b4a-info-circle" width={14} height={14} />
            <span>
              {coverageLine}{' '}
              {links.live ? <Link className={styles.linkButton} to={links.live}>Open Live</Link> : null}
            </span>
          </div>
        ) : null}
        {missingTypes ? (
          <div className={styles.notice}>
            <Icon name="b4a-info-circle" width={14} height={14} />
            <span>{missingTypes}</span>
          </div>
        ) : null}

        {liveView ? null : requestsView ? (
          <Overview state={summary} search={search} onRange={zoom} />
        ) : (
          <div className={styles.hint}>
            <Icon name="b4a-info-circle" width={14} height={14} />
            <span>The numbers, the chart and the Status, Method and Duration filters are about access logs: they are in All and Access.</span>
          </div>
        )}

        {accessOnlyInAll ? (
          <div className={styles.notice}>
            <Icon name="b4a-info-circle" width={14} height={14} />
            <span>Status, method and duration apply to access logs, so only those are listed.</span>
          </div>
        ) : null}
        {notices.map(n => (
          <div key={n.text} className={cx(styles.notice, n.kind === 'failed' && styles.noticeWarn)}>
            <Icon name="b4a-info-circle" width={14} height={14} />
            <span>{n.text}</span>
          </div>
        ))}
        {exporting.message ? <div className={cx(styles.notice, styles.noticeWarn)}><Icon name="b4a-info-circle" width={14} height={14} /><span>{exporting.message}</span></div> : null}
        {list.error && list.rows.length ? <div className={cx(styles.notice, styles.noticeWarn)}><Icon name="b4a-info-circle" width={14} height={14} /><span>{list.error}</span></div> : null}

        <section className={styles.listCard}>
          <div className={styles.listHead}>
            <span className={styles.colTime} title="Newest first">Time<span className={styles.sortMark}>↓</span></span>
            <span className={styles.colType}>Type</span>
            {requestCols ? <span className={styles.colStatus}>Status</span> : null}
            {requestCols ? <span className={styles.colMethod}>Method</span> : null}
            <span className={styles.colText}>{TEXT_HEADS[shownFilters.type] || 'Route or message'}</span>
            {requestCols ? <span className={styles.colDuration}>Duration</span> : null}
          </div>

          {freshText && !list.loading ? (
            <button type="button" className={styles.freshBar} onClick={refresh} aria-live="polite">
              <Icon name="b4a-refresh-icon" width={14} height={14} />
              <span>{freshText}</span>
              <span className={styles.freshAction}>Show</span>
            </button>
          ) : null}

          {list.loading && !list.rows.length ? (
            <div className={styles.listFoot}><Spinner /><span>Loading logs...</span></div>
          ) : null}

          {!list.loading && !list.rows.length && list.done ? (
            <div className={styles.empty}>
              {list.error ? (
                <B4aEmptyState title="Logs are unavailable right now" description={list.error} cta="Try again" action={refresh} />
              ) : searched ? (
                <B4aEmptyState
                  title="No logs match this search"
                  description={liveView ? 'Nothing in Live matches the search or the filters. Clear them, or look in History.' : 'Nothing in this period matches the search or the filters. Try a longer period, or clear the filters.'}
                  cta={logsV2.hasAccessOnlyFilter(shownFilters) ? 'Clear filters' : 'Clear search'}
                  action={clearFilters}
                  secondaryCta="Refresh"
                  secondaryAction={refresh}
                />
              ) : liveView ? (
                <React.Fragment>
                  <B4aEmptyState
                    title="No logs yet"
                    description="Access logs, console output and errors of your app show up here as they arrive, which can take a few minutes. Whole days of logs are in History."
                    cta="Refresh"
                    action={refresh}
                    secondaryCta="Learn more"
                    secondaryAction={DOCS_URL}
                  />
                  {links.classic ? (
                    <div className={styles.emptyNote}>
                      The previous log pages are still there: <Link className={styles.linkButton} to={links.classic}>open System, Info, Error and Access</Link>.
                    </div>
                  ) : null}
                </React.Fragment>
              ) : (
                <B4aEmptyState
                  title="No logs in this period"
                  description="History shows the logs stored in log files. The most recent logs of your app are in Live."
                  cta="Open Live"
                  action={() => (links.live ? navigate(links.live) : null)}
                  secondaryCta="Refresh"
                  secondaryAction={refresh}
                />
              )}
            </div>
          ) : null}

          {list.rows.length ? (
            <ul className={cx(styles.rows, list.loading && styles.dim)}>
              {list.rows.map((row, i) => (
                <Row key={i} row={row} open={openRow === i} onToggle={() => setOpenRow(openRow === i ? null : i)} requestCols={requestCols} />
              ))}
            </ul>
          ) : null}

          {list.rows.length || (!list.loading && !list.done) ? (
            <div className={styles.listFoot}>
              {list.more ? (
                <React.Fragment><Spinner /><span>Loading older logs...</span></React.Fragment>
              ) : list.capped && liveView ? (
                <span>The list stops at {logsV2.formatNumber(logsV2.MAX_LIST_ROWS)} logs. Use the search or the filters to find older ones.</span>
              ) : list.capped ? (
                <span>
                  The list stops at {logsV2.formatNumber(logsV2.MAX_LIST_ROWS)} logs. Narrow the period or the filters to see older ones, or{' '}
                  <a href="#" className={styles.linkButton} onClick={download}>export them as CSV</a>.
                </span>
              ) : list.limit ? (
                <span>{logsV2.scanLimitText(list.limit, list.rows.length > 0)}</span>
              ) : list.busy && !list.loading ? (
                <span>
                  Many searches are running right now.{' '}
                  <a href="#" className={styles.linkButton} onClick={keepSearching}>Try again</a>
                </span>
              ) : list.done && liveView ? (
                <span>
                  End of the live logs.{' '}
                  {links.history ? <Link className={styles.linkButton} to={links.history}>Older logs are in History</Link> : null}
                </span>
              ) : list.done ? (
                <span>End of the logs for this period.</span>
              ) : !list.loading && !list.error && (ioMissing || list.emptyLoads >= EMPTY_LOADS_BEFORE_ASKING) ? (
                <span>
                  {list.emptyLoads >= EMPTY_LOADS_BEFORE_ASKING ? 'Nothing more found in the days searched so far. ' : ''}
                  <a href="#" className={styles.linkButton} onClick={keepSearching}>{list.rows.length ? 'Load older logs' : 'Keep searching older logs'}</a>
                </span>
              ) : (
                <span />
              )}
            </div>
          ) : null}
          {!list.done && !list.capped && !list.limit && !list.loading ? <div ref={sentinel} className={styles.sentinel} /> : null}
        </section>

        {reachedCut ? <UpgradeLine config={config} text={logsV2.cutText(config)} bottom /> : null}
      </div>
      <Toolbar section="Logs" subsection={logsV2.VIEWS[view] ? logsV2.VIEWS[view].label : ''}>
        {liveView && endsNow && !busy && freshText ? (
          <a className={styles.toolbarFresh} onClick={refresh} title="Load the new logs">{freshText}</a>
        ) : liveView && endsNow && !busy && asOf ? (
          <UpdatedAgo at={asOf} />
        ) : null}
        {liveView ? null : (
          <a className={cx(styles.toolbarButton, exporting.busy && styles.toolbarButtonDisabled)} onClick={download} title="Export this search as CSV">
            <Icon name="b4a-download" width={18} height={18} />
          </a>
        )}
        <a className={cx(styles.toolbarButton, busy && styles.toolbarButtonDisabled)} onClick={!busy ? refresh : undefined} title="Refresh">
          <Icon name="b4a-refresh-icon" width={18} height={18} />
        </a>
      </Toolbar>
    </div>
  );
};

export default LogsExplorerPanel;
