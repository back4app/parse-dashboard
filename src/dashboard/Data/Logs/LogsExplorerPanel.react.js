/*
 * Logs explorer: one list for access, info, error and system logs, with the plan
 * as the limit of how far back it goes.
 *
 * Log content is written by the app and by whoever calls it. It is rendered as
 * text only: no HTML, no links built from it.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import B4aEmptyState from 'components/B4aEmptyState/B4aEmptyState.react';
import B4aLoaderContainer from 'components/B4aLoaderContainer/B4aLoaderContainer.react';
import Icon from 'components/Icon/Icon.react';
import Toolbar from 'components/Toolbar/Toolbar.react';
import { UpgradeGateButton } from 'components/UpgradeCheckout/UpgradeCheckout.react';
import { UpgradeGate } from 'lib/upgradeEvents';
import * as logsV2 from 'lib/logsV2';
import styles from 'dashboard/Data/Logs/LogsExplorer.scss';

const CHART_HEIGHT = 72;
const PREPARE_POLL_MS = 10000;
const PREPARE_MAX_POLLS = 60;
const AUTO_CONTINUE = 5;
const DOCS_URL = 'https://www.back4app.com/docs/platform/parse-server-logs';

const cx = (...names) => names.filter(Boolean).join(' ');

const Select = ({ label, value, options, onChange }) => (
  <label className={styles.field}>
    <span className={styles.fieldLabel}>{label}</span>
    <select className={styles.select} value={value} onChange={e => onChange(e.target.value)}>
      {options.map(o => (
        <option key={o.id} value={o.id} disabled={!!o.locked}>
          {o.locked ? o.label + ' (upgrade)' : o.label}
        </option>
      ))}
    </select>
  </label>
);

const Stat = ({ label, value, detail, tone }) => (
  <div className={styles.stat}>
    <div className={styles.statLabel}>{label}</div>
    <div className={cx(styles.statValue, tone && styles[tone])} title={typeof value === 'string' ? value : undefined}>{value}</div>
    <div className={styles.statDetail}>{detail}</div>
  </div>
);

const Summary = ({ data }) => {
  const s = (data && data.summary) || {};
  const slow = s.slowestRoute;
  return (
    <div className={styles.stats}>
      <Stat label="Requests" value={logsV2.formatCount(s.total)} detail={data && data.partial ? 'Recent part is an estimate' : 'In the selected period'} />
      <Stat
        label="Errors"
        value={logsV2.formatCount(s.errors)}
        tone={s.errors > 0 ? 'toneError' : null}
        detail={s.total > 0 ? logsV2.formatPercent(s.errorRate) + ' of requests' + (s.errors5xx > 0 ? ', ' + logsV2.formatCount(s.errors5xx) + ' are 5xx' : '') : 'No requests'}
      />
      <Stat label="Duration (p95)" value={s.total > 0 ? logsV2.formatDuration(s.p95) : '-'} detail="95% of requests are faster" />
      <Stat
        label="Slowest route"
        value={slow ? String(slow.path) : '-'}
        detail={slow ? 'Average ' + logsV2.formatDuration(slow.avg) + ', slowest ' + logsV2.formatDuration(slow.max) + ', ' + logsV2.formatCount(slow.count) + ' requests' : 'Not enough requests'}
      />
    </div>
  );
};

const Chart = ({ data }) => {
  const summary = data && data.summary;
  const bars = logsV2.chartBars(summary, CHART_HEIGHT);
  if (!bars.length) {
    return null;
  }
  const step = summary.step || 60000;
  const first = bars[0], last = bars[bars.length - 1];
  const span = last.t - first.t;
  return (
    <div className={styles.chart}>
      <div className={styles.chartTitle}>
        Requests over time
        <span className={styles.legend}><i className={styles.legendOk} /> requests <i className={styles.legendError} /> errors</span>
      </div>
      <div className={styles.bars} style={{ height: CHART_HEIGHT }}>
        {bars.map(b => (
          <div
            key={b.t}
            className={styles.barSlot}
            title={logsV2.formatAxis(b.t, step, span) + ': ' + b.n + ' requests, ' + b.e + ' errors'}
          >
            <div className={styles.bar} style={{ height: b.height }}>
              <div className={styles.barError} style={{ height: b.errorHeight }} />
            </div>
          </div>
        ))}
      </div>
      <div className={styles.axis}>
        <span>{logsV2.formatAxis(first.t, step, span)}</span>
        <span>{logsV2.formatAxis(last.t, step, span)}</span>
      </div>
    </div>
  );
};

const Detail = ({ row }) => {
  const items = row.type === 'access'
    ? [
      ['Time', logsV2.formatTime(row.t) + ' (UTC ' + logsV2.formatUtc(row.t) + ')'],
      ['Method', row.method],
      ['Status', String(row.status)],
      ['Route', row.route],
      ['Duration', logsV2.formatDuration(row.duration)],
      ['Client IP', row.ip || '-'],
      ['Request size', logsV2.formatBytes(row.bytesIn)],
      ['Response size', logsV2.formatBytes(row.bytesOut)],
    ]
    : [
      ['Time', logsV2.formatTime(row.t) + ' (UTC ' + logsV2.formatUtc(row.t) + ')'],
      ['Message', logsV2.rowText(row) + (row.truncated ? ' [cut]' : '')],
    ];
  return (
    <div className={styles.detail}>
      {items.map(([name, value]) => (
        <div key={name} className={styles.detailRow}>
          <span className={styles.detailName}>{name}</span>
          <span className={styles.detailValue}>{value}</span>
        </div>
      ))}
    </div>
  );
};

const Row = ({ row, open, onToggle }) => {
  const tone = logsV2.rowTone(row);
  return (
    <li className={cx(styles.row, open && styles.rowOpen)}>
      <div className={styles.rowLine} onClick={onToggle} role="button" tabIndex={0} onKeyDown={e => (e.key === 'Enter' ? onToggle() : null)}>
        <span className={styles.time} title={'UTC ' + logsV2.formatUtc(row.t)}>{logsV2.formatTime(row.t)}</span>
        <span className={cx(styles.badge, styles['type_' + row.type])}>{row.type}</span>
        {row.type === 'access' ? (
          <span className={cx(styles.status, styles['tone_' + tone])}>{row.status}</span>
        ) : (
          <span className={styles.status} />
        )}
        <span className={styles.method}>{row.type === 'access' ? row.method : ''}</span>
        <span className={cx(styles.text, tone === 'error' && row.type !== 'access' && styles.tone_error)}>{logsV2.rowText(row)}</span>
        <span className={styles.duration}>{row.type === 'access' ? logsV2.formatDuration(row.duration) : ''}</span>
      </div>
      {open ? <Detail row={row} /> : null}
    </li>
  );
};

const UpgradeLine = ({ config }) => {
  const text = logsV2.upgradeText(config);
  if (!text) {
    return null;
  }
  return (
    <div className={styles.upgrade}>
      <Icon name="b4a-lock-icon" width={16} height={16} fill="#C1E2FF" />
      <span>{text}</span>
      <UpgradeGateButton
        gate={UpgradeGate.LOGS_RETENTION}
        plan={config.upgrade.name}
        logView
        renderTrigger={open => (
          <a href="#" className={styles.upgradeLink} onClick={open}>Upgrade to {config.upgrade.name}</a>
        )}
      />
    </div>
  );
};

const LogsExplorerPanel = ({ app, config }) => {
  const [filters, setFilters] = useState(() => {
    const initial = Object.assign({}, logsV2.DEFAULT_FILTERS);
    return initial;
  });
  const [text, setText] = useState('');
  const [search, setSearch] = useState(() => ({ filters: logsV2.DEFAULT_FILTERS, now: Date.now(), n: 0 }));
  const [summary, setSummary] = useState({ loading: true, data: null });
  const [list, setList] = useState({ loading: true, rows: [], cursor: null, done: false, gaps: [], error: null, more: false });
  const [openRow, setOpenRow] = useState(null);
  const [exporting, setExporting] = useState({ busy: false, message: null });
  const run = useRef(0);
  const polls = useRef(0);
  const prepared = useRef({});

  const start = useCallback(next => {
    polls.current = 0;
    setFilters(next);
    setSearch(prev => ({ filters: next, now: Date.now(), n: prev.n + 1 }));
  }, []);

  const change = (name, value) => {
    const next = Object.assign({}, filters, { [name]: value, q: text });
    if (name === 'period' && !logsV2.isPeriodAllowed(value, config.retentionDays)) {
      return;
    }
    start(next);
  };

  const refresh = e => {
    if (e && e.preventDefault) {
      e.preventDefault();
    }
    start(Object.assign({}, filters, { q: text }));
  };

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
      };
      if (!page.done && page.cursor && !(page.rows || []).length && tries < AUTO_CONTINUE) {
        return loadPages(id, params, page.cursor, merged, tries + 1);
      }
      return merged;
    });
  }, [app]);

  useEffect(() => {
    const id = ++run.current;
    const params = logsV2.buildParams(search.filters, search.now);
    const quiet = polls.current > 0;
    if (!quiet) {
      setOpenRow(null);
      setSummary(prev => ({ loading: true, data: prev.data }));
      setList(prev => Object.assign({}, prev, { loading: true, error: null }));
    }
    logsV2.fetchSummary(app, params).then(
      data => (run.current === id ? setSummary({ loading: false, data }) : null),
      () => (run.current === id ? setSummary({ loading: false, data: null }) : null)
    );
    loadPages(id, params, null, { rows: [], gaps: [] }, 0).then(
      page => (page ? setList({ loading: false, rows: page.rows, cursor: page.cursor, done: page.done, gaps: page.gaps, error: null, more: false }) : null),
      err => (run.current === id ? setList({ loading: false, rows: [], cursor: null, done: true, gaps: [], error: logsV2.errorMessage(err), more: false }) : null)
    );
  }, [search, app, loadPages]);

  // Days too big to read at once are prepared in the background: ask for them once and look again.
  useEffect(() => {
    const days = list.gaps.filter(g => g.state === 'preparing').map(g => g.day);
    if (!days.length || list.loading || polls.current >= PREPARE_MAX_POLLS) {
      return undefined;
    }
    const fresh = days.filter(d => !prepared.current[d]);
    if (fresh.length) {
      fresh.forEach(d => {
        prepared.current[d] = true;
      });
      logsV2.prepareDays(app, fresh).catch(() => undefined);
    }
    const timer = setTimeout(() => {
      polls.current += 1;
      setSearch(prev => ({ filters: prev.filters, now: prev.now, n: prev.n + 1 }));
    }, PREPARE_POLL_MS);
    return () => clearTimeout(timer);
  }, [list.gaps, list.loading, app]);

  const loadMore = e => {
    e.preventDefault();
    if (list.more || !list.cursor) {
      return;
    }
    const id = run.current;
    const params = logsV2.buildParams(search.filters, search.now);
    setList(prev => Object.assign({}, prev, { more: true }));
    loadPages(id, params, list.cursor, { rows: [], gaps: [] }, 0).then(
      page => (page ? setList(prev => ({ loading: false, rows: prev.rows.concat(page.rows), cursor: page.cursor, done: page.done, gaps: prev.gaps.concat(page.gaps), error: null, more: false })) : null),
      err => (run.current === id ? setList(prev => Object.assign({}, prev, { more: false, error: logsV2.errorMessage(err) })) : null)
    );
  };

  const download = e => {
    e.preventDefault();
    if (exporting.busy) {
      return;
    }
    setExporting({ busy: true, message: null });
    logsV2.exportCsv(app, logsV2.buildParams(search.filters, search.now)).then(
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

  const notices = logsV2.gapMessage(list.gaps.filter((g, i, all) => all.findIndex(o => o.day === g.day && o.state === g.state) === i));
  const accessOnly = logsV2.hasAccessOnlyFilter(search.filters);
  const showsAccess = search.filters.type === 'all' || search.filters.type === 'access';
  const busy = list.loading || summary.loading;

  return (
    <div>
      <B4aLoaderContainer loading={list.loading && !list.rows.length} solid={false}>
        <div className={styles.content}>
          <div className={styles.filters}>
            <div className={styles.types}>
              {logsV2.TYPES.map(t => (
                <button
                  key={t.id}
                  type="button"
                  className={cx(styles.typeButton, filters.type === t.id && styles.typeActive)}
                  onClick={() => change('type', t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <Select label="Period" value={filters.period} options={logsV2.periodOptions(config.retentionDays)} onChange={v => change('period', v)} />
            <Select label="Status" value={filters.status} options={logsV2.STATUS_OPTIONS} onChange={v => change('status', v)} />
            <Select label="Method" value={filters.method} options={logsV2.METHOD_OPTIONS.map(m => ({ id: m, label: m || 'Any method' }))} onChange={v => change('method', v)} />
            <Select label="Duration" value={filters.slowerThan} options={logsV2.SLOW_OPTIONS} onChange={v => change('slowerThan', v)} />
            <form
              className={styles.searchForm}
              onSubmit={e => {
                e.preventDefault();
                start(Object.assign({}, filters, { q: text }));
              }}
            >
              <label className={styles.field}>
                <span className={styles.fieldLabel}>Search</span>
                <input
                  className={styles.input}
                  type="search"
                  maxLength={100}
                  placeholder="Route or message, then Enter"
                  value={text}
                  onChange={e => setText(e.target.value)}
                />
              </label>
            </form>
          </div>

          <UpgradeLine config={config} />

          {showsAccess ? (
            <div className={cx(styles.overview, summary.loading && styles.dim)}>
              <Summary data={summary.data} />
              <Chart data={summary.data} />
            </div>
          ) : null}

          {accessOnly && search.filters.type !== 'access' ? (
            <div className={styles.notice}>Status, method and duration apply to requests, so only Access logs are listed.</div>
          ) : null}
          {notices.map(n => (
            <div key={n.text} className={cx(styles.notice, n.kind === 'failed' && styles.noticeWarn)}>{n.text}</div>
          ))}
          {exporting.message ? <div className={cx(styles.notice, styles.noticeWarn)}>{exporting.message}</div> : null}
          {list.error ? <div className={cx(styles.notice, styles.noticeWarn)}>{list.error}</div> : null}

          {!list.loading && !list.error && !list.rows.length && list.done ? (
            <div className={styles.empty}>
              <B4aEmptyState
                title="No logs for this search"
                description="Try a wider period or fewer filters. Requests, console output and errors of your app show up here."
                cta="Learn more"
                action={DOCS_URL}
              />
            </div>
          ) : null}

          {list.rows.length ? (
            <div className={cx(styles.list, list.loading && styles.dim)}>
              <div className={styles.listHead}>
                <span className={styles.time}>Time</span>
                <span className={styles.badgeHead}>Type</span>
                <span className={styles.status}>Status</span>
                <span className={styles.method}>Method</span>
                <span className={styles.text}>Route or message</span>
                <span className={styles.duration}>Duration</span>
              </div>
              <ul className={styles.rows}>
                {list.rows.map((row, i) => (
                  <Row key={i} row={row} open={openRow === i} onToggle={() => setOpenRow(openRow === i ? null : i)} />
                ))}
              </ul>
            </div>
          ) : null}

          {!list.loading && !list.done && list.cursor ? (
            <div className={styles.more}>
              <a href="#" className={cx(styles.moreButton, list.more && styles.moreBusy)} onClick={loadMore}>
                {list.more ? 'Loading...' : list.rows.length ? 'Load older logs' : 'Keep searching older logs'}
              </a>
            </div>
          ) : null}

          {!list.loading && list.done && list.rows.length ? (
            <div className={styles.end}>
              End of the logs for this period.{' '}
              {config.upgrade ? null : 'Logs are kept for ' + config.retentionDays + ' days.'}
            </div>
          ) : null}
          {!list.loading && list.done ? <UpgradeLine config={config} /> : null}
        </div>
      </B4aLoaderContainer>
      <Toolbar section="Logs" subsection="Explorer">
        <a className={cx(styles.toolbarButton, exporting.busy && styles.toolbarButtonDisabled)} onClick={download} title="Export this search as CSV">
          <Icon name="b4a-download" width={18} height={18} />
        </a>
        <a className={cx(styles.toolbarButton, busy && styles.toolbarButtonDisabled)} onClick={!busy ? refresh : undefined} title="Refresh">
          <Icon name="b4a-refresh-icon" width={18} height={18} />
        </a>
      </Toolbar>
    </div>
  );
};

export default LogsExplorerPanel;
