/*
 * The pages of Logs when the API says the new logs are on for the app: Live, History and
 * Exports. Otherwise /logs keeps opening the System logs, as before.
 */
import React from 'react';
import { Navigate } from 'react-router-dom';
import DashboardView from 'dashboard/DashboardView.react';
import B4aLoaderContainer from 'components/B4aLoaderContainer/B4aLoaderContainer.react';
import LogsExplorerPanel from 'dashboard/Data/Logs/LogsExplorerPanel.react';
import LogsExports from 'dashboard/Data/Logs/LogsExports.react';
import LogsExplorerLocked from 'dashboard/Data/Logs/LogsExplorerLocked.react';
import { cachedConfig, fetchConfig, historyDaysOf, VIEWS } from 'lib/logsV2';
import generatePath from 'lib/generatePath';
import { withRouter } from 'lib/withRouter';
import styles from 'dashboard/Data/Logs/LogsExplorer.scss';

// props.view: 'live', 'history' or 'exports'; none on /logs itself, which opens Live.
@withRouter
class LogsExplorer extends DashboardView {
  constructor() {
    super();
    this.section = 'Logs';
    this.subsection = '';
    this.state = { config: null };
  }

  componentDidMount() {
    this.active = true;
    this.loadConfig(this.context);
  }

  componentWillUnmount() {
    this.active = false;
  }

  componentWillReceiveProps(nextProps, nextContext) {
    if (nextContext && this.context && nextContext.slug !== this.context.slug) {
      this.setState({ config: null });
      this.loadConfig(nextContext);
    }
  }

  // The app object of the context is replaced while the dashboard loads (same app, new object),
  // so the answer is matched by the app's slug: by identity it was dropped and the page kept loading.
  loadConfig(app) {
    const slug = app && app.slug;
    // Already known (another page of Logs asked): no loader between Live, History and Exports.
    const known = cachedConfig(app);
    if (known) {
      this.setState({ config: known });
      return;
    }
    fetchConfig(app).then(config => {
      if (this.active && this.context && this.context.slug === slug) {
        this.setState({ config });
      }
    });
  }

  // The sidebar marks the page of this route.
  render() {
    const page = VIEWS[this.props.view];
    this.subsection = page ? page.label : '';
    return super.render();
  }

  renderContent() {
    const { config } = this.state;
    const view = VIEWS[this.props.view] ? this.props.view : null;
    if (!config) {
      return (
        <B4aLoaderContainer loading={true} solid={false}>
          <div className={styles.content} />
        </B4aLoaderContainer>
      );
    }
    const path = name => generatePath(this.context, name);
    if (!config.enabled) {
      return <Navigate replace to={path('logs/system')} />;
    }
    if (!view) {
      return <Navigate replace to={path(VIEWS.live.path)} />;
    }
    const links = { live: path(VIEWS.live.path), history: path(VIEWS.history.path), exports: path(VIEWS.exports.path), classic: path('logs/system') };
    // History and Exports read the log files: a plan without them sees what they are and the upgrade.
    if (view !== 'live' && !historyDaysOf(config)) {
      return <LogsExplorerLocked config={config} view={view} links={links} />;
    }
    if (view === 'exports') {
      return <LogsExports key={this.context.slug} app={this.context} config={config} links={links} />;
    }
    return <LogsExplorerPanel key={this.context.slug + ':' + view} app={this.context} config={config} view={view} links={links} />;
  }
}

export default LogsExplorer;
