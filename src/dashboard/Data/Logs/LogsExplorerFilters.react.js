/*
 * Request filters as chips: "Filter" picks a field and then its value; a chip shows the field and
 * its value, opens the values on a click and goes away with its ×. Where the filters do not apply
 * (Info, Error, System) the chips stay, dimmed, and are not sent.
 */
import React, { useCallback, useRef, useState } from 'react';
import Icon from 'components/Icon/Icon.react';
import * as logsV2 from 'lib/logsV2';
import { OptionList, useDismiss, cx } from 'dashboard/Data/Logs/LogsExplorerMenu.react';
import styles from 'dashboard/Data/Logs/LogsExplorer.scss';

const valuesOf = field => field.options.filter(o => o.id);

export const AddFilter = ({ filters, disabled, disabledTitle, onSet }) => {
  const [open, setOpen] = useState(false);
  const [field, setField] = useState(null);
  const ref = useRef(null);
  const close = useCallback(() => {
    setOpen(false);
    setField(null);
  }, []);
  useDismiss(ref, open, close);

  const free = logsV2.REQUEST_FILTERS.filter(f => !filters[f.name]);
  if (!free.length) {
    return null;
  }
  return (
    <div className={styles.menu} ref={ref} title={disabled ? disabledTitle : undefined}>
      <button
        type="button"
        className={cx(styles.addFilter, open && styles.menuOpen)}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <Icon name="plus" width={10} height={10} />
        <span>Filter</span>
      </button>
      {open && !field ? (
        <OptionList
          label="Filter by"
          options={free.map(f => ({ id: f.name, label: f.label, more: true }))}
          value={null}
          onChoose={o => setField(logsV2.REQUEST_FILTERS.find(f => f.name === o.id))}
        />
      ) : null}
      {open && field ? (
        <OptionList
          key={field.name}
          label={field.label}
          options={valuesOf(field)}
          value={null}
          onChoose={o => {
            close();
            onSet(field.name, o.id);
          }}
        >
          <li role="presentation" className={styles.menuHeader}>
            <button type="button" className={styles.menuBack} aria-label="Back" onMouseDown={e => e.preventDefault()} onClick={() => setField(null)}>
              <Icon name="b4a-chevron-down" width={9} height={9} className={styles.chevronLeft} />
            </button>
            <span>{field.label}</span>
          </li>
        </OptionList>
      ) : null}
    </div>
  );
};

export const FilterChip = ({ field, value, disabled, disabledTitle, onSet }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);
  const option = field.options.find(o => o.id === value) || { id: value, label: value };
  return (
    <div className={cx(styles.menu, styles.chip, disabled && styles.chipOff)} ref={ref} title={disabled ? disabledTitle : undefined}>
      <button
        type="button"
        className={styles.chipMain}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={field.label + ': ' + option.label}
        onClick={() => setOpen(!open)}
      >
        <span className={styles.chipName}>{field.label}</span>
        <span className={styles.chipValue}>{option.short || option.label}</span>
      </button>
      <button type="button" className={styles.chipRemove} title={'Remove the ' + field.label.toLowerCase() + ' filter'} aria-label={'Remove ' + field.label} onClick={() => onSet(field.name, '')}>
        <Icon name="close" width={8} height={8} />
      </button>
      {open ? (
        <OptionList
          label={field.label}
          options={valuesOf(field)}
          value={value}
          onChoose={o => {
            close();
            onSet(field.name, o.id);
          }}
        />
      ) : null}
    </div>
  );
};
