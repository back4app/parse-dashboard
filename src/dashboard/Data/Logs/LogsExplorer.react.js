/*
 * Logs explorer page. It is shown when the API says the new logs are on for
 * the app; otherwise /logs keeps opening the System logs, as before.
 */
import React from 'react';
import { Navigate } from 'react-router-dom';
import DashboardView from 'dashboard/DashboardView.react';
import B4aLoaderContainer from 'components/B4aLoaderContainer/B4aLoaderContainer.react';
import LogsExplorerPanel from 'dashboard/Data/Logs/LogsExplorerPanel.react';
import { fetchConfig } from 'lib/logsV2';
import { withRouter } from 'lib/withRouter';
import styles from 'dashboard/Data/Logs/LogsExplorer.scss';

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
    fetchConfig(app).then(config => {
      if (this.active && this.context && this.context.slug === slug) {
        this.setState({ config });
      }
    });
  }

  renderContent() {
    const { config } = this.state;
    if (!config) {
      return (
        <B4aLoaderContainer loading={true} solid={false}>
          <div className={styles.content} />
        </B4aLoaderContainer>
      );
    }
    if (!config.enabled) {
      return <Navigate replace to="system" />;
    }
    return <LogsExplorerPanel key={this.context.slug} app={this.context} config={config} />;
  }
}

export default LogsExplorer;
