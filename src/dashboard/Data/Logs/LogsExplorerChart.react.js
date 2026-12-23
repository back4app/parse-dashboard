/*
 * Requests over time: one bar per step, errors at the bottom of each bar, a round vertical scale,
 * time marks at round local times, and the numbers of a bar on hover. Dragging across bars (or
 * clicking one) narrows the period to them.
 */
import React, { useEffect, useRef, useState } from 'react';
import * as logsV2 from 'lib/logsV2';
import styles from 'dashboard/Data/Logs/LogsExplorer.scss';

const PLOT_HEIGHT = 120;
const PAD = { top: 8, right: 8, bottom: 22, left: 44 };
const MINUTE = 60000;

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

const LogsChart = ({ summary, dim, onRange }) => {
  const ref = useRef(null);
  const width = useWidth(ref);
  const [hover, setHover] = useState(null);
  const [drag, setDrag] = useState(null); // { a, b }: first and current bar while the button is down
  const model = logsV2.chartModel(summary, PLOT_HEIGHT);
  const step = (summary && summary.step) || MINUTE;
  const empty = !summary || !(summary.total > 0);
  const ticks = logsV2.axisTicks(model.bars, step);
  const plotWidth = Math.max(0, width - PAD.left - PAD.right);
  const slot = plotWidth / Math.max(1, model.bars.length);
  const barWidth = Math.max(1, Math.min(24, slot * 0.68));
  const base = PAD.top + PLOT_HEIGHT;
  const left = i => PAD.left + i * slot;
  const point = hover !== null && !empty && !drag ? model.bars[hover] : null;
  const zoomable = !!onRange && !empty;

  // The selection ends where the button is released, also outside the chart.
  const latest = useRef({});
  latest.current = { drag, bars: model.bars, step, onRange };
  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) {
      return undefined;
    }
    const up = () => {
      const now = latest.current;
      setDrag(null);
      if (!now.drag || !now.onRange || !now.bars.length) {
        return;
      }
      const i = Math.min(now.drag.a, now.drag.b);
      const j = Math.max(now.drag.a, now.drag.b);
      if (i === j && now.step <= MINUTE) {
        return; // one minute is as narrow as it gets
      }
      now.onRange(now.bars[i].t, now.bars[j].t + now.step);
    };
    window.addEventListener('mouseup', up);
    return () => window.removeEventListener('mouseup', up);
  }, [dragging]);

  const selection = drag ? { i: Math.min(drag.a, drag.b), j: Math.max(drag.a, drag.b) } : null;
  const selected = selection ? model.bars.slice(selection.i, selection.j + 1).reduce((n, b) => n + b.n, 0) : 0;

  return (
    <div className={cx(styles.chart, dim && styles.dim)}>
      <div className={styles.chartHead}>
        <span className={styles.chartTitle}>Access logs over time</span>
        {!empty ? <span className={styles.chartStep}>{logsV2.formatStep(step)}</span> : null}
      </div>
      <div className={cx(styles.chartBody, zoomable && styles.chartZoomable)} ref={ref} onMouseLeave={() => setHover(null)}>
        {empty ? (
          <div className={styles.chartEmpty}>
            <span className={styles.chartEmptyTitle}>No access logs in this period</span>
            <span>Try a longer period or fewer filters.</span>
          </div>
        ) : width > 0 ? (
          <svg className={styles.chartSvg} width={width} height={base + PAD.bottom} role="img" aria-label={'Access logs over time, ' + plural(summary.total, 'access log')}>
            {model.axis.ticks.map(v => {
              const y = Math.round(base - (v / model.axis.max) * PLOT_HEIGHT) + 0.5;
              return (
                <g key={'y' + v}>
                  <line className={v === 0 ? styles.baseLine : styles.gridLine} x1={PAD.left} x2={width - PAD.right} y1={y} y2={y} />
                  <text className={styles.axisText} x={PAD.left - 8} y={y} dy="0.32em" textAnchor="end">{logsV2.formatCount(v)}</text>
                </g>
              );
            })}
            {selection ? <rect className={styles.brush} x={left(selection.i)} y={PAD.top} width={(selection.j - selection.i + 1) * slot} height={PLOT_HEIGHT} /> : null}
            {model.bars.map((b, i) => {
              const x = left(i) + (slot - barWidth) / 2;
              const faded = (point && hover !== i) || (selection && (i < selection.i || i > selection.j));
              return (
                <g key={b.t} className={faded ? styles.barDim : undefined}>
                  {b.okHeight > 0 ? <rect className={styles.barOk} x={x} y={base - b.height} width={barWidth} height={b.okHeight} /> : null}
                  {b.errorHeight > 0 ? <rect className={styles.barError} x={x} y={base - b.errorHeight} width={barWidth} height={b.errorHeight} /> : null}
                </g>
              );
            })}
            {point ? <line className={styles.hoverLine} x1={left(hover) + slot / 2} x2={left(hover) + slot / 2} y1={PAD.top} y2={base} /> : null}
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
              <rect
                key={'h' + b.t}
                className={styles.hitArea}
                x={left(i)}
                y={PAD.top}
                width={Math.max(1, slot)}
                height={PLOT_HEIGHT}
                onMouseEnter={() => {
                  setHover(i);
                  if (latest.current.drag) {
                    setDrag(d => (d ? { a: d.a, b: i } : d));
                  }
                }}
                onMouseDown={e => {
                  if (!zoomable || e.button !== 0) {
                    return;
                  }
                  e.preventDefault();
                  setDrag({ a: i, b: i });
                }}
              />
            ))}
          </svg>
        ) : (
          <div style={{ height: base + PAD.bottom }} />
        )}
        {point ? (
          <div className={styles.tooltip} style={{ left: clamp(left(hover) + slot / 2, 100, Math.max(100, width - 100)) }}>
            <div className={styles.tooltipTitle}>{logsV2.formatRange(point.t, step)}</div>
            <div className={styles.tooltipRow}><i className={styles.legendRequests} />{plural(point.n, 'access log')}</div>
            <div className={styles.tooltipRow}>
              <i className={styles.legendErrors} />
              {plural(point.e, 'error')}
              {point.e > 0 ? <span className={styles.tooltipMuted}>{' (' + logsV2.formatPercent(point.e / point.n) + ')'}</span> : null}
            </div>
          </div>
        ) : null}
        {selection ? (
          <div className={styles.tooltip} style={{ left: clamp(left(selection.i) + ((selection.j - selection.i + 1) * slot) / 2, 100, Math.max(100, width - 100)) }}>
            <div className={styles.tooltipTitle}>{logsV2.formatSpan(model.bars[selection.i].t, model.bars[selection.j].t + step)}</div>
            <div className={styles.tooltipRow}>{plural(selected, 'access log')}: release to zoom in</div>
          </div>
        ) : null}
      </div>
      {!empty ? (
        <div className={styles.chartFoot}>
          <span className={styles.legend}>
            <span className={styles.legendItem}><i className={styles.legendRequests} />Access logs</span>
            <span className={styles.legendItem}><i className={styles.legendErrors} />Errors</span>
          </span>
          {zoomable ? <span className={styles.chartHint}>Drag across the bars, or click one, to zoom in</span> : null}
        </div>
      ) : null}
    </div>
  );
};

export default LogsChart;
