/*
 * A compact filter button with its menu, in the look of the Overview controls
 * (the native select of the browser does not follow the dashboard style).
 */
import React, { useEffect, useRef, useState } from 'react';
import Icon from 'components/Icon/Icon.react';
import styles from 'dashboard/Data/Logs/LogsExplorer.scss';

const cx = (...names) => names.filter(Boolean).join(' ');

// options: [{ id, label, short, locked }]. A locked option calls onLocked instead of onChange.
// highlight: the value is a filter that is set. The button then shows the value, in the accent colour,
// in place of the label (the width stays about the same, so the bar keeps to one line).
// showLabel false: the button always shows the value, after the icon (the period).
const FilterMenu = ({ label, value, options, onChange, onLocked, disabled, disabledTitle, highlight, icon, showLabel = true }) => {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const ref = useRef(null);
  const current = options.find(o => o.id === value) || options[0];
  const set = highlight && !disabled; // a filter that does not apply here shows its label
  const text = current.short || current.label;

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const outside = e => {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', outside);
    return () => document.removeEventListener('mousedown', outside);
  }, [open]);

  useEffect(() => {
    if (disabled) {
      setOpen(false);
    }
  }, [disabled]);

  const show = () => {
    setActive(options.indexOf(current));
    setOpen(true);
  };

  const choose = option => {
    setOpen(false);
    if (option.locked) {
      if (onLocked) {
        onLocked(option);
      }
      return;
    }
    if (option.id !== value) {
      onChange(option.id);
    }
  };

  const onKeyDown = e => {
    if (disabled) {
      return;
    }
    if (e.key === 'Escape') {
      if (open) {
        e.preventDefault();
        setOpen(false);
      }
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        show();
        return;
      }
      const delta = e.key === 'ArrowDown' ? 1 : -1;
      setActive(i => (i + delta + options.length) % options.length);
      return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && open && active >= 0) {
      e.preventDefault();
      choose(options[active]);
    }
  };

  return (
    <div className={styles.menu} ref={ref} onKeyDown={onKeyDown}>
      <button
        type="button"
        className={cx(styles.menuTrigger, open && styles.menuOpen, set && styles.menuSet)}
        disabled={disabled}
        title={disabled ? disabledTitle : label + ': ' + current.label}
        aria-label={label + ': ' + text}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : show())}
      >
        {icon ? <Icon name={icon} width={14} height={14} className={styles.menuIcon} /> : null}
        {showLabel && !set ? <span className={styles.menuLabel}>{label}</span> : <span className={styles.menuValue}>{text}</span>}
        <Icon name="b4a-chevron-down" width={10} height={10} className={styles.menuChevron} />
      </button>
      {open ? (
        <ul className={styles.menuList} role="listbox" aria-label={label}>
          {options.map((o, i) => (
            <li
              key={o.id || 'any'}
              role="option"
              aria-selected={o.id === value}
              aria-disabled={o.locked ? true : undefined}
              className={cx(styles.menuItem, i === active && styles.menuItemActive, o.id === value && styles.menuItemSelected, o.locked && styles.menuItemLocked)}
              onMouseEnter={() => setActive(i)}
              onMouseDown={e => e.preventDefault()}
              onClick={() => choose(o)}
            >
              <span className={styles.menuCheck}>{o.id === value ? <Icon name="check" width={11} height={11} /> : null}</span>
              <span className={styles.menuText}>{o.label}</span>
              {o.locked ? (
                <span className={styles.menuLock} title="Available on a higher plan">
                  <Icon name="b4a-lock-icon" width={12} height={12} />
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
};

export default FilterMenu;
