/*
 * Menus of the logs explorer, in the look of the Overview controls (the native select of the
 * browser does not follow the dashboard style): a list of options that works with the keyboard,
 * and a hook that closes a menu on a click outside it or on Escape.
 */
import React, { useEffect, useRef, useState } from 'react';
import Icon from 'components/Icon/Icon.react';
import styles from 'dashboard/Data/Logs/LogsExplorer.scss';

export const cx = (...names) => names.filter(Boolean).join(' ');

export function useDismiss(ref, open, close) {
  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const outside = e => {
      if (ref.current && !ref.current.contains(e.target)) {
        close();
      }
    };
    const escape = e => {
      if (e.key === 'Escape') {
        close();
      }
    };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [ref, open, close]);
}

// options: [{ id, label, locked, more, divider }]. A locked option calls onLocked instead of onChoose;
// "more" marks an option that opens a next step; "divider" draws a line above it.
// children: a header line above the options.
export const OptionList = ({ options, value, onChoose, onLocked, label, className, children }) => {
  const [active, setActive] = useState(() => Math.max(0, options.findIndex(o => o.id === value)));
  const ref = useRef(null);

  useEffect(() => {
    if (ref.current) {
      ref.current.focus();
    }
  }, []);

  const choose = option => {
    if (option.locked) {
      if (onLocked) {
        onLocked(option);
      }
      return;
    }
    onChoose(option);
  };

  const onKeyDown = e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const delta = e.key === 'ArrowDown' ? 1 : -1;
      setActive(i => (i + delta + options.length) % options.length);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (options[active]) {
        choose(options[active]);
      }
    }
  };

  return (
    <ul ref={ref} className={cx(styles.menuList, className)} role="listbox" aria-label={label} tabIndex={-1} onKeyDown={onKeyDown}>
      {children}
      {options.map((o, i) => (
        <li
          key={o.id || 'any'}
          role="option"
          aria-selected={o.id === value}
          aria-disabled={o.locked ? true : undefined}
          className={cx(styles.menuItem, i === active && styles.menuItemActive, o.id === value && styles.menuItemSelected, o.locked && styles.menuItemLocked, o.divider && styles.menuItemDivider)}
          onMouseEnter={() => setActive(i)}
          onMouseDown={e => e.preventDefault()}
          onClick={() => choose(o)}
        >
          <span className={styles.menuCheck}>{o.id === value ? <Icon name="check" width={11} height={11} /> : null}</span>
          <span className={styles.menuText}>{o.label}</span>
          {o.locked ? (
            <span className={styles.menuLock} title={'Available on ' + (o.plan || 'a higher plan')}>
              <Icon name="b4a-lock-icon" width={12} height={12} />
            </span>
          ) : null}
          {o.more ? (
            <span className={styles.menuMore}>
              <Icon name="b4a-chevron-down" width={9} height={9} className={styles.chevronRight} />
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
};
