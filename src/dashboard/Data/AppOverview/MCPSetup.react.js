import React, { useEffect, useState } from 'react';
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
        {MCP_CLIENT_GROUPS.map(group => (
          <div key={group.key}>
            <div className={styles.connectChipsLabel}>{group.label}</div>
            <div className={styles.connectChips}>
              {MCP_CLIENTS.filter(option => option.group === group.key).map(option => (
                <button
                  key={option.key}
                  type="button"
                  className={`${styles.connectChip} ${client === option.key ? styles.selected : ''}`}
                  onClick={() => setClient(option.key)}
                >
                  {option.icon && <Icon name={option.icon} width={16} height={16} fill="#C1E2FF" />}
                  {option.name}
                </button>
              ))}
            </div>
          </div>
        ))}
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
