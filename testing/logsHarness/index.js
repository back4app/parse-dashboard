/*
 * Test page for the logs pages: mounts the real Live, History and Exports, with the real styles
 * and components, against a local Backend (see tests/e2e/logsV2 in the Backend
 * repository). It is not part of the dashboard bundle.
 *
 *   /harness/?app=<app id>&name=<app name>&view=<live | history | exports>
 *   /harness/?app=<app id>&name=<app name>&shell=1    the pages inside the dashboard's own frame:
 *                                                      its sidebar, its routes and the redirects
 */
import React from 'react';
import ReactDOM from 'react-dom';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { CurrentApp } from 'context/currentApp';
import LogsExplorer from 'dashboard/Data/Logs/LogsExplorer.react';
import LogsExplorerPanel from 'dashboard/Data/Logs/LogsExplorerPanel.react';
import LogsExports from 'dashboard/Data/Logs/LogsExports.react';
import LogsExplorerLocked from 'dashboard/Data/Logs/LogsExplorerLocked.react';
import { fetchConfig, historyDaysOf, VIEWS } from 'lib/logsV2';

require('stylesheets/fonts.scss');
require('stylesheets/base.scss');

const first = new URLSearchParams(window.location.search);
const app = {
  slug: first.get('app') || '',
  applicationId: 'harness',
  name: first.get('name') || 'Test app',
  custom: { isOwner: true },
  // What the dashboard's frame reads from an app.
  serverInfo: { status: 'SUCCESS', features: {} },
  hasCheckedForMigraton: true,
  getAppPlanData: () => fetchConfig(app).then(config => ({ planName: historyDaysOf(config) ? 'Paid' : 'Free Plan' })),
};
const link = view => '/harness/?app=' + encodeURIComponent(app.slug) + '&name=' + encodeURIComponent(app.name) + '&view=' + view;

const Page = () => {
  const location = useLocation();
  const asked = new URLSearchParams(location.search).get('view');
  const view = VIEWS[asked] ? asked : 'live';
  const [config, setConfig] = React.useState(null);
  React.useEffect(() => {
    fetchConfig(app).then(setConfig);
  }, []);
  if (!config) {
    return <div style={{ padding: 24, color: '#fff' }}>Loading...</div>;
  }
  if (!config.enabled) {
    return <div id="harness-off" style={{ padding: 24, color: '#fff' }}>The new logs are off for this app (or there is no session).</div>;
  }
  // The dashboard's header (63px) and sidebar (280px) are not part of this page: grey blocks keep their place,
  // so the toolbar and the content sit where they do in the dashboard. The sidebar block has the three pages.
  const placeholder = { position: 'fixed', background: '#0F1C32', color: 'rgba(255,255,255,0.35)', font: '12px sans-serif', padding: 12, boxSizing: 'border-box' };
  const links = { live: link('live'), history: link('history'), exports: link('exports'), classic: link('live') };
  // The same choice the dashboard makes in LogsExplorer.react.js.
  let page;
  if (view !== 'live' && !historyDaysOf(config)) {
    page = <LogsExplorerLocked config={config} view={view} links={links} />;
  } else if (view === 'exports') {
    page = <LogsExports key={app.slug} app={app} config={config} links={links} />;
  } else {
    page = <LogsExplorerPanel key={app.slug + ':' + view} app={app} config={config} view={view} links={links} />;
  }
  return (
    <div>
      <div style={Object.assign({}, placeholder, { position: 'sticky', top: 0, height: 63, zIndex: 2 })}>dashboard header ({app.name})</div>
      <div style={Object.assign({}, placeholder, { top: 63, left: 0, bottom: 0, width: 280, zIndex: 2 })}>
        <div style={{ marginBottom: 14 }}>dashboard sidebar</div>
        <div style={{ color: '#fff', font: '14px sans-serif', marginBottom: 8 }}>Logs</div>
        {Object.keys(VIEWS).map(id => (
          <Link
            key={id}
            id={'harness-' + id}
            to={links[id]}
            style={{ display: 'block', padding: '7px 12px', font: '13px sans-serif', color: id === view ? '#fff' : 'rgba(255,255,255,0.6)', background: id === view ? 'rgba(255,255,255,0.08)' : 'none', borderRadius: 4, textDecoration: 'none' }}
          >
            {VIEWS[id].label}
          </Link>
        ))}
      </div>
      <div style={{ marginLeft: 280 }}>{page}</div>
    </div>
  );
};

// The routes of Logs as Dashboard.js declares them, so the real frame runs: sidebar, redirects, lock.
const Root = () => (
  <CurrentApp.Provider value={app}>
    {/* The place of the dashboard's header, which the frame's fixed toolbar and sidebar count on. */}
    {useLocation().pathname.indexOf('/apps/') === 0 ? <div style={{ height: 63, background: '#0F1C32' }} /> : null}
    <Routes>
      <Route path="/apps/:appId/logs">
        <Route index element={<LogsExplorer key="index" />} />
        <Route path="live" element={<LogsExplorer key="live" view="live" />} />
        <Route path="history" element={<LogsExplorer key="history" view="history" />} />
        <Route path="exports" element={<LogsExplorer key="exports" view="exports" />} />
        <Route path="system" element={<div id="harness-classic" style={{ padding: 24, color: '#fff' }}>The System logs page (not part of this test page).</div>} />
      </Route>
      <Route path="*" element={first.get('shell') ? <Navigate replace to={'/apps/' + app.slug + '/logs'} /> : <Page />} />
    </Routes>
  </CurrentApp.Provider>
);

ReactDOM.render(<BrowserRouter><Root /></BrowserRouter>, document.getElementById('browser_mount'));
