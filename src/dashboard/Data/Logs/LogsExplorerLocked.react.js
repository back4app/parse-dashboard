/*
 * History and Exports read the log files, which paid plans keep. On a plan without them the
 * page says so and offers the upgrade; Live stays open on every plan.
 */
import React from 'react';
import { Link } from 'react-router-dom';
import Icon from 'components/Icon/Icon.react';
import Toolbar from 'components/Toolbar/Toolbar.react';
import { UpgradeGateButton } from 'components/UpgradeCheckout/UpgradeCheckout.react';
import { UpgradeGate } from 'lib/upgradeEvents';
import * as logsV2 from 'lib/logsV2';
import styles from 'dashboard/Data/Logs/LogsExplorer.scss';

const COPY = {
  history: {
    title: 'History is on paid plans',
    text: 'History keeps the logs of your app day by day, with the numbers and the chart of each period: the last 7 days on MVP, 14 on Pay As You Go and 28 on Dedicated.',
  },
  exports: {
    title: 'Exports are on paid plans',
    text: 'Exports give you whole days of logs as CSV files to download: from the last 7 days on MVP, 14 on Pay As You Go and 28 on Dedicated.',
  },
};

const LogsExplorerLocked = ({ config, view, links = {} }) => {
  const copy = COPY[view] || COPY.history;
  const plan = (config && config.upgrade && config.upgrade.name) || logsV2.planForDays(7);
  return (
    <div>
      <div className={styles.content}>
        <section className={styles.locked}>
          <span className={styles.lockedIcon}><Icon name="b4a-lock-icon" width={18} height={18} /></span>
          <div className={styles.lockedTitle}>{copy.title}</div>
          <div className={styles.lockedText}>{copy.text}</div>
          <div className={styles.lockedText}>The most recent logs of your app are in Live, on every plan.</div>
          <div className={styles.lockedActions}>
            <UpgradeGateButton
              gate={UpgradeGate.LOGS_RETENTION}
              plan={plan}
              logView
              renderTrigger={open => (
                <button type="button" className={styles.buttonPrimary} onClick={open}>Upgrade to {plan}</button>
              )}
            />
            {links.live ? <Link className={styles.lockedLink} to={links.live}>Open Live</Link> : null}
          </div>
        </section>
      </div>
      <Toolbar section="Logs" subsection={logsV2.VIEWS[view] ? logsV2.VIEWS[view].label : ''} />
    </div>
  );
};

export default LogsExplorerLocked;
