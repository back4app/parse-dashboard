/*
 * Requests over time: one bar per step, errors at the bottom of each bar, a round
 * vertical scale, time marks at round local times and the numbers of a bar on hover.
 */
import React, { useEffect, useRef, useState } from 'react';
import * as logsV2 from 'lib/logsV2';
import styles from 'dashboard/Data/Logs/LogsExplorer.scss';

const PLOT_HEIGHT = 120;
const PAD = { top: 8, right: 8, bottom: 22, left: 44 };

const cx = (...names) => names.filter(Boolean).join(' ');
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const plural = (n, word) => logsV2.formatNumber(n) + ' ' + word + (n === 1 ? '' : 's');

function useWidth(ref) {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) {
      return undefined;
    }
    const measure = () => setWidth(el.clientWidth);
    measure();
    if (typeof window.ResizeObserver === 'function') {
      const observer = new window.ResizeObserver(measure);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [ref]);
  return width;
}

const LogsChart = ({ summary, dim }) => {
  const ref = useRef(null);
  const width = useWidth(ref);
  const [hover, setHover] = useState(null);
  const model = logsV2.chartModel(summary, PLOT_HEIGHT);
  const step = (summary && summary.step) || 60000;
  const empty = !summary || !(summary.total > 0);
  const ticks = logsV2.axisTicks(model.bars, step);
  const plotWidth = Math.max(0, width - PAD.left - PAD.right);
  const slot = plotWidth / Math.max(1, model.bars.length);
  const barWidth = Math.max(1, Math.min(24, slot * 0.68));
  const base = PAD.top + PLOT_HEIGHT;
  const left = i => PAD.left + i * slot;
  const point = hover !== null && !empty ? model.bars[hover] : null;

  return (
    <div className={cx(styles.chart, dim && styles.dim)}>
      <div className={styles.chartHead}>
        <span className={styles.chartTitle}>Requests over time</span>
        <span className={styles.legend}>
          <span className={styles.legendItem}><i className={styles.legendRequests} />Requests</span>
          <span className={styles.legendItem}><i className={styles.legendErrors} />Errors</span>
        </span>
      </div>
      <div className={styles.chartBody} ref={ref} onMouseLeave={() => setHover(null)}>
        {empty ? (
          <div className={styles.chartEmpty}>No requests in this period</div>
        ) : width > 0 ? (
          <svg className={styles.chartSvg} width={width} height={base + PAD.bottom} role="img" aria-label={'Requests over time, ' + plural(summary.total, 'request')}>
            {model.axis.ticks.map(v => {
              const y = Math.round(base - (v / model.axis.max) * PLOT_HEIGHT) + 0.5;
              return (
                <g key={'y' + v}>
                  <line className={v === 0 ? styles.baseLine : styles.gridLine} x1={PAD.left} x2={width - PAD.right} y1={y} y2={y} />
                  <text className={styles.axisText} x={PAD.left - 8} y={y} dy="0.32em" textAnchor="end">{logsV2.formatCount(v)}</text>
                </g>
              );
            })}
            {point ? <rect className={styles.hoverBand} x={left(hover)} y={PAD.top} width={slot} height={PLOT_HEIGHT} /> : null}
            {model.bars.map((b, i) => {
              const x = left(i) + (slot - barWidth) / 2;
              return (
                <g key={b.t} className={point && hover !== i ? styles.barDim : undefined}>
                  {b.okHeight > 0 ? <rect className={styles.barOk} x={x} y={base - b.height} width={barWidth} height={b.okHeight} /> : null}
                  {b.errorHeight > 0 ? <rect className={styles.barError} x={x} y={base - b.errorHeight} width={barWidth} height={b.errorHeight} /> : null}
                </g>
              );
            })}
            {ticks.map(t => {
              const x = left(t.i);
              const anchor = x < PAD.left + 24 ? 'start' : x > width - PAD.right - 24 ? 'end' : 'middle';
              return (
                <g key={'x' + t.t}>
                  <line className={styles.tickLine} x1={x} x2={x} y1={base} y2={base + 4} />
                  <text className={styles.axisText} x={x} y={base + 16} textAnchor={anchor}>{t.label}</text>
                </g>
              );
            })}
            {model.bars.map((b, i) => (
              <rect key={'h' + b.t} className={styles.hitArea} x={left(i)} y={PAD.top} width={Math.max(1, slot)} height={PLOT_HEIGHT} onMouseEnter={() => setHover(i)} />
            ))}
          </svg>
        ) : (
          <div style={{ height: base + PAD.bottom }} />
        )}
        {point ? (
          <div className={styles.tooltip} style={{ left: clamp(left(hover) + slot / 2, 100, Math.max(100, width - 100)) }}>
            <div className={styles.tooltipTitle}>{logsV2.formatRange(point.t, step)}</div>
            <div className={styles.tooltipRow}><i className={styles.legendRequests} />{plural(point.n, 'request')}</div>
            <div className={styles.tooltipRow}>
              <i className={styles.legendErrors} />
              {plural(point.e, 'error')}
              {point.e > 0 ? <span className={styles.tooltipMuted}>{' (' + logsV2.formatPercent(point.e / point.n) + ')'}</span> : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};

export default LogsChart;
