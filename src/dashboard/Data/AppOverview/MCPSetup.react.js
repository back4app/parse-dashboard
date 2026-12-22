import React, { useEffect, useRef, useState } from 'react';
import styles from 'dashboard/Data/AppOverview/AppOverview.scss';
import Button from 'components/Button/Button.react';
import B4aTabToggle from 'components/Toggle/B4aTabToggle.react';
import AppOverviewCodeEditorBlock from './AppOverviewCodeEditorBlock.react';
import {
  DEFAULT_MCP_CLIENT,
  MCP_CLIENTS,
  MCP_CLIENT_GROUPS,
  getMcpClientSetup,
} from './mcpClients';
import { MCP_CLIENT_LOGOS } from './mcpClientLogos';

const MAC_LINUX = 'macOS / Linux';
const WINDOWS = 'Windows';

const isWindows = () =>
  typeof navigator !== 'undefined' &&
  (/^win/i.test(navigator.platform || '') || /windows/i.test(navigator.userAgent || ''));

/**
 * The ways to install the server in one client, in the order to try them:
 * one click, a terminal command, the config file. A client has the ones its
 * own documentation gives, and always the file.
 */
const ClientSetup = ({ clientKey, mcpKey }) => {
  const [windows, setWindows] = useState(isWindows);
  const setup = getMcpClientSetup(clientKey, mcpKey, windows);
  let step = 0;

  return (
    <div style={{ marginTop: '1.5rem' }}>
      {setup.deeplink && (
        <>
          <div className={styles.step}><span>{++step}. One-click installation</span></div>
          <div className={styles.text}><span>Click the button below to add the MCP server to {setup.name}:</span></div>
          <div style={{ margin: '1rem 0 1.5rem' }}>
            <Button
              primary={true}
              value={`Add to ${setup.name}`}
              onClick={() => window.open(setup.deeplink, '_self')}
            />
          </div>
        </>
      )}
      {setup.command && (
        <>
          <div className={styles.step}><span>{++step}. {step > 1 ? 'Or run' : 'Run'} this command in your terminal</span></div>
          <AppOverviewCodeEditorBlock inline={true} value={setup.command} />
          <div style={{ margin: '1.5rem 0' }}></div>
        </>
      )}
      <div className={styles.step}><span>{++step}. {step > 1 ? 'Or add' : 'Add'} it to the config file</span></div>
      <div className={styles.text}><span>{setup.file.where}:</span></div>
      <div className={styles.mcpTabButtons}>
        <B4aTabToggle
          value={windows ? WINDOWS : MAC_LINUX}
          onChange={val => setWindows(val === WINDOWS)}
          optionLeft={MAC_LINUX}
          optionRight={WINDOWS}
        />
      </div>
      <AppOverviewCodeEditorBlock language={setup.file.language} fileName={setup.file.fileName} value={setup.file.content} />
      <div style={{ margin: '1.5rem 0' }}></div>
      <div className={styles.step}><span>{++step}. Verify your connection</span></div>
      <div className={styles.text}><span>{setup.verify}</span></div>
    </div>
  );
};

const ChevronIcon = ({ open }) => (
  <svg
    className={`${styles.mcpClientPickerChevron} ${open ? styles.open : ''}`}
    width="12"
    height="12"
    viewBox="0 0 12 12"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    aria-hidden="true"
  >
    <path d="M2.5 4.5 6 8l3.5-3.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const SearchIcon = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
    <circle cx="7" cy="7" r="4.75" />
    <path d="m10.5 10.5 3.5 3.5" strokeLinecap="round" />
  </svg>
);

const CheckIcon = () => (
  <svg className={styles.mcpClientPickerCheck} width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="m3.5 8.5 3 3 6-7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

// The client's logo (mcpClientLogos.js), or its initial when it has none.
const ClientLogo = ({ client }) =>
  MCP_CLIENT_LOGOS[client.key] ? (
    <img className={styles.mcpClientLogo} src={MCP_CLIENT_LOGOS[client.key]} alt="" width={18} height={18} />
  ) : (
    <span className={styles.mcpClientInitial}>{client.name.charAt(0)}</span>
  );

/**
 * The client selector: a button with the chosen client that opens the list of
 * all of them, by group, with a search box. Arrow keys move, Enter chooses,
 * Escape closes. A search that finds nothing offers "Other".
 */
const ClientPicker = ({ value, onChange }) => {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [active, setActive] = useState(0);
  const anchor = useRef(null);
  const list = useRef(null);
  const selected = MCP_CLIENTS.find(option => option.key === value) || MCP_CLIENTS[0];
  const term = search.trim().toLowerCase();
  const matches = MCP_CLIENTS.filter(option => option.name.toLowerCase().includes(term));
  const notFound = matches.length === 0;
  const shown = notFound ? MCP_CLIENTS.filter(option => option.key === 'other') : matches;

  useEffect(() => {
    if (!open) {
      return;
    }
    const onMouseDown = event => {
      if (anchor.current && !anchor.current.contains(event.target)) {
        setOpen(false);
        setSearch('');
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [open]);

  // The highlighted option starts on the chosen client, and on the first match of a search.
  useEffect(() => {
    if (open) {
      setActive(term ? 0 : Math.max(0, shown.findIndex(option => option.key === selected.key)));
    }
  }, [open, term]);

  useEffect(() => {
    const option = open && list.current && list.current.querySelector(`[data-index="${active}"]`);
    if (option) {
      option.scrollIntoView({ block: 'nearest' });
    }
  }, [open, active]);

  const close = () => {
    setOpen(false);
    setSearch('');
  };

  const choose = key => {
    onChange(key);
    close();
  };

  const onKeyDown = event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((active + step + shown.length) % shown.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (shown[active]) {
        choose(shown[active].key);
      }
    } else if (event.key === 'Escape') {
      event.stopPropagation();
      close();
    }
  };

  const renderOption = option => {
    const index = shown.indexOf(option);
    const isSelected = option.key === selected.key;
    return (
      <button
        key={option.key}
        type="button"
        role="option"
        aria-selected={isSelected}
        data-index={index}
        className={`${styles.mcpClientPickerOption} ${index === active ? styles.active : ''} ${isSelected ? styles.selected : ''}`}
        onMouseEnter={() => setActive(index)}
        onClick={() => choose(option.key)}
      >
        <ClientLogo client={option} />
        <span className={styles.mcpClientPickerName}>{option.name}</span>
        {isSelected && <CheckIcon />}
      </button>
    );
  };

  return (
    <div className={styles.mcpClientPicker}>
      <span className={styles.mcpClientPickerLabel}>Client</span>
      <div className={styles.mcpClientPickerAnchor} ref={anchor}>
        <button
          type="button"
          className={styles.mcpClientPickerButton}
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => (open ? close() : setOpen(true))}
        >
          <ClientLogo client={selected} />
          <span className={styles.mcpClientPickerName}>{selected.name}</span>
          <ChevronIcon open={open} />
        </button>
        {open && (
          <div className={styles.mcpClientPickerMenu}>
            <label className={styles.mcpClientPickerSearch}>
              <SearchIcon />
              <input
                type="text"
                autoFocus={true}
                placeholder="Search..."
                aria-label="Search clients"
                value={search}
                onChange={event => setSearch(event.target.value)}
                onKeyDown={onKeyDown}
              />
            </label>
            <div className={styles.mcpClientPickerList} role="listbox" aria-label="AI clients" ref={list}>
              {notFound ? (
                <>
                  <div className={styles.mcpClientPickerEmpty}>No client found. Any MCP client works with:</div>
                  {shown.map(renderOption)}
                </>
              ) : (
                MCP_CLIENT_GROUPS.map(group => {
                  const options = shown.filter(option => option.group === group.key);
                  if (options.length === 0) {
                    return null;
                  }
                  return (
                    <div key={group.key} role="group" aria-label={group.label}>
                      <div className={styles.mcpClientPickerGroup}>{group.label}</div>
                      {options.map(renderOption)}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

/**
 * MCP tab of the Connect modal: pick the AI client, install the Back4App MCP
 * server in it, then try it. The clients and their setups are in mcpClients.js.
 */
const MCPSetup = ({ context }) => {
  const [client, setClient] = useState(DEFAULT_MCP_CLIENT);
  const [mcpKey, setMcpKey] = useState('YOUR_ACCOUNT_KEY');

  useEffect(() => {
    const getMcpKey = async () => {
      try {
        const data = await context.getMcpKey();
        setMcpKey(data.key.key);
      } catch (error) {
        console.error('Failed to get MCP key: ', error);
      }
    };
    getMcpKey();
  }, []);

  return (
    <div className={styles.mcpModalContent}>
      <div className={styles.mcpModalStep2}>
        <div className={styles.mcpModalStep2Description}>
          Your AI agent operates this app from your terminal or IDE through the Back4App MCP server.
        </div>
        <ClientPicker value={client} onChange={setClient} />
        <ClientSetup key={client} clientKey={client} mcpKey={mcpKey} />

        <div className={styles.connectDivider} />

        <div className={styles.step}>Test your connection</div>
        <div className={styles.text}>In your AI agent chat, You can use Back4App MCP to interact with your Back4App account.</div>
        <div className={styles.text} style={{ marginBottom: '.5rem' }}>Here is an example to get a list of your apps: </div>
        <AppOverviewCodeEditorBlock inline={true} value={'List all of the apps in my Back4App account'} />
        <div className={styles.text} style={{ marginTop: '1rem' }}>
          More in the docs: <a className={styles.link} href="https://www.back4app.com/docs/mcp" target="_blank" rel="noopener noreferrer">https://www.back4app.com/docs/mcp</a>
        </div>
      </div>
    </div>
  );
};

export default MCPSetup;
