/*
 * Logs > Exports: whole days of the log files as compressed CSV files to download.
 * The page asks for an export, follows it while the server prepares it and links its files.
 * A file comes from the API with the session of the dashboard: no address of the storage, no key
 * and no signed link reaches the browser.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from 'components/Icon/Icon.react';
import Toolbar from 'components/Toolbar/Toolbar.react';
import * as logsV2 from 'lib/logsV2';
import styles from 'dashboard/Data/Logs/LogsExplorer.scss';

const CLOCK_TICK_MS = 30000;
const CONFIRM_MS = 4000;
const TYPES = logsV2.TYPES.filter(t => t.id !== 'all');

const cx = (...names) => names.filter(Boolean).join(' ');

const Spinner = () => (
  <span className={styles.spinner}>
    <Icon name="status-spinner" width={16} height={16} fill="#1377B8" />
  </span>
);

const Notice = ({ warn, children }) => (
  <div className={cx(styles.notice, warn && styles.noticeWarn)}>
    <Icon name="b4a-info-circle" width={14} height={14} />
    <span>{children}</span>
  </div>
);

// The files of a finished export: one line per day, one link per type.
const Files = ({ app, item }) => {
  const days = logsV2.filesByDay(item.files);
  return (
    <div className={styles.exportFiles}>
      {item.truncated ? (
        <Notice>This export stopped at the size limit of one export, so its oldest days are missing. Ask for them in another export.</Notice>
      ) : null}
      {days.map(d => (
        <div key={d.day} className={styles.exportDay}>
          <span className={styles.exportDayName}>{logsV2.formatUtcDay(d.day)}</span>
          <span className={styles.exportDayFiles}>
            {d.files.map(f => (
              <a
                key={f.name}
                className={styles.fileLink}
                href={logsV2.exportFileUrl(app, item.id, f.name)}
                target="_blank"
                rel="noopener noreferrer"
                title={f.name + ' (' + logsV2.formatNumber(f.rows) + (f.rows === 1 ? ' log)' : ' logs)')}
              >
                <Icon name="b4a-download" width={13} height={13} />
                <span>{f.label}</span>
                <span className={styles.fileSize}>{logsV2.formatSize(f.bytes)}</span>
              </a>
            ))}
          </span>
        </div>
      ))}
    </div>
  );
};

const LogsExports = ({ app: currentApp, config, links = {} }) => {
  // Same app, new object (the context replaces it while the dashboard loads): nothing to load again.
  const app = useMemo(() => currentApp, [currentApp.slug]);
  const days = logsV2.historyDaysOf(config);
  const settings = (config && config.exports) || null;
  const keepHours = settings && settings.keepHours > 0 ? settings.keepHours : 24;
  // The clock of the server, so "today" and "kept for" do not depend on the clock of this computer.
  const skew = useRef(0);
  const [tick, setTick] = useState(() => Date.now());
  const now = tick + skew.current;
  const today = logsV2.utcDay(now);
  const bounds = useMemo(() => logsV2.exportBounds(Date.parse(today + 'T12:00:00Z'), days), [today, days]);
  const presets = useMemo(() => logsV2.exportPresets(Date.parse(today + 'T12:00:00Z'), days), [today, days]);
  const [range, setRange] = useState(() => ({ from: presets[0].from, to: presets[0].to }));
  const [types, setTypes] = useState(() => logsV2.exportDefaultTypes(null));
  const typesTouched = useRef(false);
  const [coverage, setCoverage] = useState(null);
  const [state, setState] = useState({ loading: true, list: [], error: null, maxActive: (settings && settings.maxActive) || 2 });
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState(null);
  const [open, setOpen] = useState({});
  const [confirm, setConfirm] = useState(null);
  const [removing, setRemoving] = useState({});
  const mounted = useRef(true);
  const seq = useRef(0);

  const load = useCallback(quiet => {
    const id = ++seq.current;
    if (!quiet) {
      setState(prev => Object.assign({}, prev, { loading: true }));
    }
    return logsV2.fetchExports(app).then(
      data => {
        if (!mounted.current || seq.current !== id) {
          return;
        }
        if (data && typeof data.now === 'number') {
          skew.current = data.now - Date.now();
        }
        setTick(Date.now());
        setState(prev => ({ loading: false, list: Array.isArray(data && data.exports) ? data.exports : [], error: null, maxActive: (data && data.maxActive) || prev.maxActive }));
      },
      err => {
        if (mounted.current && seq.current === id) {
          // A look that fails while the list is on the screen leaves it there.
          setState(prev => Object.assign({}, prev, { loading: false, error: quiet && prev.list.length ? prev.error : logsV2.errorMessage(err) }));
        }
      }
    );
  }, [app]);

  useEffect(() => {
    mounted.current = true;
    load(false);
    logsV2.fetchCoverage(app).then(c => {
      if (!mounted.current || !c || typeof c !== 'object') {
        return;
      }
      setCoverage(c);
      if (!typesTouched.current) {
        setTypes(logsV2.exportDefaultTypes(c));
      }
    }, () => undefined);
    const clock = setInterval(() => setTick(Date.now()), CLOCK_TICK_MS);
    return () => {
      mounted.current = false;
      clearInterval(clock);
    };
  }, [app, load]);

  // While an export is waiting or being prepared, look again every few seconds (not from a hidden tab).
  const active = state.list.some(logsV2.isExportActive);
  useEffect(() => {
    if (!active) {
      return undefined;
    }
    const timer = setInterval(() => (document.hidden ? null : load(true)), logsV2.EXPORT_POLL_MS);
    return () => clearInterval(timer);
  }, [active, load]);

  // "Delete" asks once more, for a few seconds.
  useEffect(() => {
    if (!confirm) {
      return undefined;
    }
    const timer = setTimeout(() => setConfirm(null), CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [confirm]);

  const problem = logsV2.exportProblem(range.from, range.to, types, now, days);

  const toggleType = id => {
    typesTouched.current = true;
    setTypes(prev => TYPES.map(t => t.id).filter(t => (t === id ? prev.indexOf(t) < 0 : prev.indexOf(t) >= 0)));
  };

  const create = e => {
    e.preventDefault();
    if (creating) {
      return;
    }
    if (problem) {
      setMessage({ warn: true, text: problem });
      return;
    }
    setCreating(true);
    setMessage(null);
    logsV2.createExport(app, { from: range.from, to: range.to, types }).then(
      data => {
        if (!mounted.current) {
          return;
        }
        setCreating(false);
        const made = data && data.export;
        if (made && made.id) {
          setState(prev => Object.assign({}, prev, { list: [made].concat(prev.list.filter(x => x.id !== made.id)) }));
          setOpen(prev => Object.assign({}, prev, { [made.id]: true }));
        }
        load(true);
      },
      err => {
        if (mounted.current) {
          setCreating(false);
          setMessage({ warn: true, text: logsV2.createExportError(err, state.maxActive) });
        }
      }
    );
  };

  const remove = id => {
    setConfirm(null);
    setRemoving(prev => Object.assign({}, prev, { [id]: true }));
    const done = () => {
      if (mounted.current) {
        setRemoving(prev => {
          const next = Object.assign({}, prev);
          delete next[id];
          return next;
        });
      }
    };
    logsV2.removeExport(app, id).then(() => load(true), () => undefined).then(done, done);
  };

  const refresh = e => {
    if (e && e.preventDefault) {
      e.preventDefault();
    }
    load(false);
  };

  const newestReady = state.list.filter(x => x.status === 'ready' && (x.files || []).length)[0];
  const isOpen = item => (open[item.id] !== undefined ? open[item.id] : !!newestReady && newestReady.id === item.id);
  const coverageLine = logsV2.coverageText(coverage, 'exports');
  const typesNote = logsV2.exportTypesNote(coverage, types);
  const planText = logsV2.exportPlanText(range.from, range.to, types);
  const mailed = state.list.some(x => logsV2.isExportActive(x) && x.notify);

  return (
    <div>
      <div className={styles.content}>
        {coverageLine ? (
          <div className={styles.hint}>
            <Icon name="b4a-info-circle" width={14} height={14} />
            <span>
              {coverageLine}{' '}
              {links.live ? <Link className={styles.linkButton} to={links.live}>Open Live</Link> : null}
            </span>
          </div>
        ) : null}

        <section className={styles.card}>
          <div className={styles.cardHead}>
            <span className={styles.cardTitle}>New export</span>
            <span className={styles.cardMeta}>{'Files are kept for ' + keepHours + ' hours'}</span>
          </div>
          {settings ? (
            <form className={styles.exportForm} onSubmit={create}>
              <div className={styles.formRow}>
                <span className={styles.formLabel}>Days (UTC)</span>
                <div className={styles.formControls}>
                  <input
                    type="date"
                    className={styles.dateInput}
                    aria-label="First day"
                    min={bounds.min}
                    max={bounds.max}
                    value={range.from}
                    onChange={e => setRange({ from: e.target.value, to: range.to < e.target.value ? e.target.value : range.to })}
                  />
                  <span className={styles.formTo}>to</span>
                  <input
                    type="date"
                    className={styles.dateInput}
                    aria-label="Last day"
                    min={bounds.min}
                    max={bounds.max}
                    value={range.to}
                    onChange={e => setRange({ from: range.from > e.target.value && e.target.value ? e.target.value : range.from, to: e.target.value })}
                  />
                  <span className={styles.presets}>
                    {presets.map(p => (
                      <button
                        key={p.id}
                        type="button"
                        className={cx(styles.preset, p.from === range.from && p.to === range.to && styles.presetActive)}
                        onClick={() => setRange({ from: p.from, to: p.to })}
                      >
                        {p.label}
                      </button>
                    ))}
                  </span>
                </div>
              </div>
              <div className={styles.formRow}>
                <span className={styles.formLabel}>Log types</span>
                <div className={styles.formControls}>
                  <div className={styles.typeToggles} role="group" aria-label="Log types">
                    {TYPES.map(t => {
                      const on = types.indexOf(t.id) >= 0;
                      return (
                        <button key={t.id} type="button" aria-pressed={on} title={t.hint} className={cx(styles.typeToggle, on && styles.typeToggleOn)} onClick={() => toggleType(t.id)}>
                          <Icon name={on ? 'b4a-checked' : 'b4a-unchecked'} width={15} height={15} fill={on ? '#15A9FF' : 'rgba(255, 255, 255, 0.45)'} />
                          <span>{t.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  {typesNote ? <span className={styles.formNote}>{typesNote}</span> : null}
                </div>
              </div>
              <div className={styles.formRow}>
                <span className={styles.formLabel} />
                <div className={styles.formControls}>
                  <button type="submit" className={styles.buttonPrimary} disabled={creating || !!problem} title={problem || undefined}>
                    {creating ? 'Starting...' : 'Export'}
                  </button>
                  <span className={styles.formNote}>{problem || planText}</span>
                </div>
              </div>
            </form>
          ) : (
            <div className={styles.cardNote}>Exports are not available on this server right now.</div>
          )}
          {message ? <div className={styles.formMessage}><Notice warn={message.warn}>{message.text}</Notice></div> : null}
        </section>

        <section className={styles.listCard}>
          <div className={cx(styles.listHead, styles.exportLine)}>
            <span className={styles.exWhen}>Requested</span>
            <span className={styles.exDays}>Days (UTC)</span>
            <span className={styles.exTypes}>Types</span>
            <span className={styles.exStatus}>Status</span>
            <span className={styles.exActions} />
          </div>

          {state.loading && !state.list.length ? (
            <div className={styles.listFoot}><Spinner /><span>Loading exports...</span></div>
          ) : null}
          {!state.loading && state.error && !state.list.length ? (
            <div className={styles.listFoot}>
              <span>{state.error} <a href="#" className={styles.linkButton} onClick={refresh}>Try again</a></span>
            </div>
          ) : null}
          {!state.loading && !state.error && !state.list.length ? (
            <div className={styles.listFoot}><span>No exports yet. Choose the days above and click Export.</span></div>
          ) : null}

          {state.list.length ? (
            <ul className={styles.rows}>
              {state.list.map(item => {
                const status = logsV2.exportStatus(item);
                const running = logsV2.isExportActive(item);
                const hasFiles = item.status === 'ready' && (item.files || []).length > 0;
                const shown = hasFiles && isOpen(item);
                const busy = !!removing[item.id];
                return (
                  <li key={item.id} className={cx(styles.row, shown && styles.rowOpen, busy && styles.dim)}>
                    <div className={cx(styles.exportLine, styles.exportRow)}>
                      <span className={styles.exWhen} title={'UTC ' + logsV2.formatUtc(item.createdAt)}>{logsV2.formatMoment(item.createdAt)}</span>
                      <span className={styles.exDays}>{logsV2.exportDaysText(item.from, item.to)}</span>
                      <span className={styles.exTypes}>{logsV2.exportTypesText(item.types)}</span>
                      <span className={styles.exStatus}>
                        <span className={cx(styles.exState, styles['exState_' + status.tone])}>
                          {running ? <Spinner /> : null}
                          <span>{status.text}</span>
                        </span>
                        {item.status === 'running' ? (
                          <span className={styles.progress} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((status.progress || 0) * 100)}>
                            <span className={styles.progressFill} style={{ width: Math.round((status.progress || 0) * 100) + '%' }} />
                          </span>
                        ) : null}
                        {hasFiles ? <span className={styles.exDetail}>{logsV2.exportSizeText(item)}</span> : null}
                        {item.status === 'ready' && !hasFiles ? <span className={styles.exDetail}>The log files of these days have no log of these types.</span> : null}
                        {item.status === 'failed' ? <span className={styles.exDetail}>Ask for it again in a moment.</span> : null}
                        {hasFiles ? <span className={styles.exDetail}>{logsV2.keptText(item.expiresAt, now)}</span> : null}
                      </span>
                      <span className={styles.exActions}>
                        {hasFiles ? (
                          <button type="button" className={styles.buttonSecondary} aria-expanded={shown} onClick={() => setOpen(prev => Object.assign({}, prev, { [item.id]: !shown }))}>
                            {shown ? 'Hide files' : 'Files'}
                          </button>
                        ) : null}
                        {running ? (
                          <button type="button" className={styles.buttonSecondary} disabled={busy} onClick={() => remove(item.id)}>Cancel</button>
                        ) : confirm === item.id ? (
                          <button type="button" className={cx(styles.buttonSecondary, styles.buttonDanger)} disabled={busy} onClick={() => remove(item.id)}>Confirm</button>
                        ) : (
                          <button type="button" className={styles.buttonSecondary} disabled={busy} title="Delete this export and its files" onClick={() => setConfirm(item.id)}>Delete</button>
                        )}
                      </span>
                    </div>
                    {shown ? <Files app={app} item={item} /> : null}
                  </li>
                );
              })}
            </ul>
          ) : null}

          {state.list.length ? (
            <div className={styles.listFoot}>
              <span>
                {'The files of an export are removed ' + keepHours + ' hours after it is ready.'}
                {mailed ? ' You can leave this page: an export that takes more than a minute sends you an e-mail when it ends.' : ''}
              </span>
            </div>
          ) : null}
        </section>
      </div>
      <Toolbar section="Logs" subsection="Exports">
        <a className={cx(styles.toolbarButton, state.loading && styles.toolbarButtonDisabled)} onClick={!state.loading ? refresh : undefined} title="Refresh">
          <Icon name="b4a-refresh-icon" width={18} height={18} />
        </a>
      </Toolbar>
    </div>
  );
};

export default LogsExports;
