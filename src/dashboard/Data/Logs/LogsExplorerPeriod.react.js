/*
 * The period: a preset that ends now, moved back and forth by its own length with the arrows, or
 * a custom range picked on a calendar. Never earlier than the plan shows (the arrow becomes a lock
 * that offers the upgrade) nor later than now.
 */
import React, { useCallback, useRef, useState } from 'react';
import Icon from 'components/Icon/Icon.react';
import * as logsV2 from 'lib/logsV2';
import { OptionList, useDismiss, cx } from 'dashboard/Data/Logs/LogsExplorerMenu.react';
import styles from 'dashboard/Data/Logs/LogsExplorer.scss';

const CUSTOM = 'custom';
const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const END_OF_DAY = '23:59';

const monthOf = ms => {
  const d = new Date(ms);
  return { y: d.getFullYear(), m: d.getMonth() };
};

// Two clicks pick the first and the last day; the times say where the range starts and ends.
const Calendar = ({ filters, now, retentionDays, oldTitle, onApply, onCancel }) => {
  const shown = filters.period === CUSTOM && filters.from && filters.to ? { from: filters.from, to: filters.to } : logsV2.windowOf(filters, now);
  const endsAtMidnight = logsV2.formatClock(shown.to) === '00:00';
  const [first, setFirst] = useState(() => logsV2.startOfDay(shown.from));
  const [last, setLast] = useState(() => logsV2.startOfDay(endsAtMidnight ? shown.to - 1 : shown.to));
  const [picking, setPicking] = useState(false);
  const [fromText, setFromText] = useState(() => logsV2.formatClock(shown.from));
  const [toText, setToText] = useState(() => (endsAtMidnight ? END_OF_DAY : logsV2.formatClock(shown.to)));
  const [month, setMonth] = useState(() => monthOf(Math.min(shown.to, now)));
  const minDay = logsV2.startOfDay(logsV2.planStart(now, retentionDays));
  const maxDay = logsV2.startOfDay(now);
  const days = logsV2.monthGrid(month.y, month.m);
  const result = logsV2.customWindow(first, fromText, last, toText, now, retentionDays);
  const fromOk = logsV2.parseClock(fromText) !== null;
  const toOk = logsV2.parseClock(toText) !== null;

  const pick = day => {
    if (!picking) {
      setFirst(day);
      setLast(day);
      setPicking(true);
      return;
    }
    if (day < first) {
      setLast(first);
      setFirst(day);
    } else {
      setLast(day);
    }
    setPicking(false);
  };
  const moveMonth = delta => setMonth(({ y, m }) => monthOf(new Date(y, m + delta, 1).getTime()));
  const canPrev = new Date(month.y, month.m, 1).getTime() > minDay;
  const canNext = new Date(month.y, month.m + 1, 1).getTime() <= maxDay;

  return (
    <div className={styles.calendar} role="dialog" aria-label="Custom range">
      <div className={styles.calHead}>
        <button type="button" className={styles.calNav} onClick={() => moveMonth(-1)} disabled={!canPrev} aria-label="Previous month">
          <Icon name="b4a-chevron-down" width={10} height={10} className={styles.chevronLeft} />
        </button>
        <span className={styles.calMonth}>{logsV2.monthLabel(month.y, month.m)}</span>
        <button type="button" className={styles.calNav} onClick={() => moveMonth(1)} disabled={!canNext} aria-label="Next month">
          <Icon name="b4a-chevron-down" width={10} height={10} className={styles.chevronRight} />
        </button>
      </div>
      <div className={styles.calGrid}>
        {WEEKDAYS.map(d => (
          <span key={d} className={styles.calWeekday}>{d}</span>
        ))}
        {days.map(day => {
          const date = new Date(day);
          const off = day < minDay || day > maxDay;
          return (
            <button
              key={day}
              type="button"
              disabled={off}
              title={day < minDay ? oldTitle || 'Older than your plan shows' : undefined}
              className={cx(
                styles.calDay,
                date.getMonth() !== month.m && styles.calDayOutside,
                day > first && day < last && styles.calDayIn,
                (day === first || day === last) && styles.calDayEdge,
                day === maxDay && styles.calDayToday
              )}
              onClick={() => pick(day)}
            >
              {date.getDate()}
            </button>
          );
        })}
      </div>
      <div className={styles.calFields}>
        <label className={styles.calField}>
          <span className={styles.calFieldName}>From</span>
          <span className={styles.calFieldDay}>{logsV2.formatDay(first)}</span>
          <input className={cx(styles.calTime, !fromOk && styles.calTimeBad)} value={fromText} maxLength={5} aria-label="Start time" onChange={e => setFromText(e.target.value)} />
        </label>
        <label className={styles.calField}>
          <span className={styles.calFieldName}>To</span>
          <span className={styles.calFieldDay}>{logsV2.formatDay(last)}</span>
          <input className={cx(styles.calTime, !toOk && styles.calTimeBad)} value={toText} maxLength={5} aria-label="End time" onChange={e => setToText(e.target.value)} />
        </label>
      </div>
      <div className={styles.calActions}>
        <span className={styles.calHint}>{picking ? 'Pick the last day' : 'Local time, 24 h'}</span>
        <button type="button" className={styles.buttonSecondary} onClick={onCancel}>Cancel</button>
        <button type="button" className={styles.buttonPrimary} disabled={!result} onClick={() => (result ? onApply(result) : null)}>Apply</button>
      </div>
    </div>
  );
};

// hideLocked: the periods out of reach are left out instead of shown with a lock (a page with no upgrade).
// endTitle: what the "Earlier" arrow says when there is nothing older and no upgrade to offer.
const PeriodControl = ({ filters, now, retentionDays, canUpgrade, hideLocked, endTitle, onChange, onLocked }) => {
  const [open, setOpen] = useState(null); // null, 'list' or 'custom'
  const ref = useRef(null);
  const close = useCallback(() => setOpen(null), []);
  useDismiss(ref, !!open, close);

  const earlier = logsV2.canShift(filters, -1, now, retentionDays);
  const later = logsV2.canShift(filters, 1, now, retentionDays);
  const options = (hideLocked ? logsV2.reachablePeriods(retentionDays) : logsV2.periodOptions(retentionDays))
    .concat([{ id: CUSTOM, label: 'Custom range', more: true, divider: true }]);
  const value = filters.period === CUSTOM ? CUSTOM : logsV2.isLive(filters, now) ? filters.period : null;

  const choose = option => {
    if (option.id === CUSTOM) {
      setOpen('custom');
      return;
    }
    setOpen(null);
    onChange(Object.assign({}, filters, { period: option.id, end: null, from: null, to: null }));
  };

  return (
    <div className={styles.period} ref={ref}>
      <button
        type="button"
        className={cx(styles.periodStep, styles.periodStepFirst, !earlier && canUpgrade && styles.periodStepLocked)}
        disabled={!earlier && !canUpgrade}
        title={earlier ? 'Earlier' : canUpgrade ? 'Older logs are on a higher plan' : endTitle || 'That is as far back as logs go'}
        aria-label="Earlier"
        onClick={() => (earlier ? onChange(logsV2.shiftWindow(filters, -1, now)) : onLocked())}
      >
        {earlier || !canUpgrade ? <Icon name="b4a-chevron-down" width={10} height={10} className={styles.chevronLeft} /> : <Icon name="b4a-lock-icon" width={11} height={11} />}
      </button>
      <button
        type="button"
        className={cx(styles.periodTrigger, open && styles.menuOpen)}
        aria-haspopup="listbox"
        aria-expanded={!!open}
        aria-label={'Period: ' + logsV2.periodLabel(filters, now)}
        onClick={() => setOpen(open ? null : 'list')}
      >
        <Icon name="calendar-outline" width={14} height={14} className={styles.menuIcon} />
        <span className={styles.menuValue}>{logsV2.periodLabel(filters, now)}</span>
        <Icon name="b4a-chevron-down" width={10} height={10} className={styles.menuChevron} />
      </button>
      <button
        type="button"
        className={cx(styles.periodStep, styles.periodStepLast)}
        disabled={!later}
        title={later ? 'Later' : 'This period ends now'}
        aria-label="Later"
        onClick={() => onChange(logsV2.shiftWindow(filters, 1, now))}
      >
        <Icon name="b4a-chevron-down" width={10} height={10} className={styles.chevronRight} />
      </button>
      {open === 'list' ? (
        <OptionList
          className={styles.menuRight}
          label="Period"
          options={options}
          value={value}
          onChoose={choose}
          onLocked={option => {
            setOpen(null);
            onLocked(option && option.plan);
          }}
        />
      ) : null}
      {open === 'custom' ? (
        <Calendar
          filters={filters}
          now={now}
          retentionDays={retentionDays}
          oldTitle={endTitle}
          onCancel={close}
          onApply={range => {
            setOpen(null);
            onChange(Object.assign({}, filters, range));
          }}
        />
      ) : null}
    </div>
  );
};

export default PeriodControl;
