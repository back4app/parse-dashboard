/*
 * Test page for the logs explorer: mounts the real panel, with the real styles
 * and components, against a local Backend (see tests/e2e/logsV2 in the Backend
 * repository). It is not part of the dashboard bundle.
 *
 *   /harness/?app=<app id>&name=<app name>
 */
import React from 'react';
import ReactDOM from 'react-dom';
import { BrowserRouter } from 'react-router-dom';
import { CurrentApp } from 'context/currentApp';
import LogsExplorerPanel from 'dashboard/Data/Logs/LogsExplorerPanel.react';
import { fetchConfig } from 'lib/logsV2';

require('stylesheets/fonts.scss');
require('stylesheets/base.scss');

const params = new URLSearchParams(window.location.search);
const app = {
  slug: params.get('app') || '',
  applicationId: 'harness',
  name: params.get('name') || 'Test app',
  custom: { isOwner: true },
  getAppPlanData: () => fetchConfig(app).then(config => ({ planName: config.retentionDays === 1 ? 'Free Plan' : 'Paid' })),
};

const Page = () => {
  const [config, setConfig] = React.useState(null);
  React.useEffect(() => {
    fetchConfig(app).then(setConfig);
  }, []);
  if (!config) {
    return <div style={{ padding: 24, color: '#fff' }}>Loading...</div>;
  }
  if (!config.enabled) {
    return <div id="harness-off" style={{ padding: 24, color: '#fff' }}>The logs explorer is off for this app (or there is no session).</div>;
  }
  // The dashboard's header (63px) and sidebar (280px) are not part of this page: grey blocks keep their place,
  // so the toolbar and the content sit where they do in the dashboard.
  const placeholder = { position: 'fixed', background: '#0F1C32', color: 'rgba(255,255,255,0.35)', font: '12px sans-serif', padding: 12, boxSizing: 'border-box' };
  return (
    <CurrentApp.Provider value={app}>
      <div style={Object.assign({}, placeholder, { position: 'sticky', top: 0, height: 63, zIndex: 2 })}>dashboard header ({app.name})</div>
      <div style={Object.assign({}, placeholder, { top: 63, left: 0, bottom: 0, width: 280, zIndex: 2 })}>dashboard sidebar</div>
      <div style={{ marginLeft: 280 }}>
        <LogsExplorerPanel app={app} config={config} />
      </div>
    </CurrentApp.Provider>
  );
};

ReactDOM.render(<BrowserRouter><Page /></BrowserRouter>, document.getElementById('browser_mount'));
