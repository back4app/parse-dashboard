import React, { useEffect, useRef, useState } from 'react';
import styles from 'dashboard/Data/AppOverview/AppOverview.scss';
import Icon from 'components/Icon/Icon.react';
import Button from 'components/Button/Button.react';
import B4aTabToggle from 'components/Toggle/B4aTabToggle.react';
import AppOverviewCodeEditorBlock from './AppOverviewCodeEditorBlock.react';
import {
  DEFAULT_MCP_CLIENT,
  MCP_CLIENTS,
  MCP_CLIENT_GROUPS,
  getMcpClientSetup,
} from './mcpClients';

const MAC_LINUX = 'macOS / Linux';
const WINDOWS = 'Windows';

const isWindows = () =>
  typeof navigator !== 'undefined' && /win/i.test(navigator.platform || navigator.userAgent || '');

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

// The client's logo, or its initial when we have none.
const ClientIcon = ({ client }) =>
  client.icon ? (
    <Icon name={client.icon} width={16} height={16} fill="#C1E2FF" />
  ) : (
    <span className={styles.mcpClientInitial}>{client.name.charAt(0)}</span>
  );

/**
 * The client selector: a button with the chosen client that opens a list of
 * all of them, by group, with a search box.
 */
const ClientPicker = ({ value, onChange }) => {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const container = useRef(null);
  const selected = MCP_CLIENTS.find(option => option.key === value) || MCP_CLIENTS[0];
  const term = search.trim().toLowerCase();
  const matches = MCP_CLIENTS.filter(option => option.name.toLowerCase().includes(term));

  useEffect(() => {
    if (!open) {
      return;
    }
    const onMouseDown = event => {
      if (container.current && !container.current.contains(event.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [open]);

  const choose = key => {
    onChange(key);
    setOpen(false);
    setSearch('');
  };

  const onKeyDown = event => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      setOpen(false);
    } else if (event.key === 'Enter' && matches.length > 0) {
      choose(matches[0].key);
    }
  };

  return (
    <div className={styles.mcpClientPicker} ref={container}>
      <span className={styles.mcpClientPickerLabel}>Client</span>
      <button
        type="button"
        className={styles.mcpClientPickerButton}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <ClientIcon client={selected} />
        <span>{selected.name}</span>
        <Icon name="b4a-chevron-down" width={12} height={12} fill="#C1E2FF" />
      </button>
      {open && (
        <div className={styles.mcpClientPickerMenu}>
          <input
            type="text"
            autoFocus={true}
            className={styles.mcpClientPickerSearch}
            placeholder="Search..."
            value={search}
            onChange={event => setSearch(event.target.value)}
            onKeyDown={onKeyDown}
          />
          <div className={styles.mcpClientPickerList} role="listbox">
            {MCP_CLIENT_GROUPS.map(group => {
              const options = matches.filter(option => option.group === group.key);
              if (options.length === 0) {
                return null;
              }
              return (
                <div key={group.key}>
                  <div className={styles.mcpClientPickerGroup}>{group.label}</div>
                  {options.map(option => (
                    <button
                      key={option.key}
                      type="button"
                      role="option"
                      aria-selected={option.key === selected.key}
                      className={`${styles.mcpClientPickerOption} ${option.key === selected.key ? styles.selected : ''}`}
                      onClick={() => choose(option.key)}
                    >
                      <ClientIcon client={option} />
                      <span>{option.name}</span>
                    </button>
                  ))}
                </div>
              );
            })}
            {matches.length === 0 && <div className={styles.mcpClientPickerEmpty}>No client found. Choose &quot;Other&quot;.</div>}
          </div>
        </div>
      )}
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
