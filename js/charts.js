/**
 * charts.js
 * ------------------------------------------------------------------
 * Chart.js setup and data-aggregation helpers.
 *
 * Design rules applied to every chart:
 *  - Colour follows the entity, never its rank: each request type and
 *    status always has the same colour on every chart and page.
 *  - Categorical hues come from a colour-blind-validated palette, in a
 *    fixed order. Status colours are a separate reserved set.
 *  - Thin marks: 2px lines, 4px rounded bar ends, 8px point markers with
 *    a 2px surface ring; recessive grid and axes.
 *  - One y-axis per chart; legends only when there are 2+ series.
 *  - Hover tooltips everywhere, crosshair on line charts.
 *  - Every chart gets a "Show data table" companion for screen readers,
 *    print and anyone who prefers numbers.
 *
 * Chart.js is loaded from a CDN. If it fails to load (offline), charts
 * degrade to a message and the data tables still work.
 */
window.EP = window.EP || {};

(function (EP) {
  'use strict';

  /** Validated categorical palette (slot order is part of the CVD safety). */
  const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];

  /** Fixed entity -> colour mapping, shared by all charts. */
  const TYPE_COLORS = { IT: SERIES[0], Travel: SERIES[1], Stationery: SERIES[2], Other: SERIES[3], Expense: SERIES[4] };
  const STATUS_COLORS = { Approved: '#0aac23', Completed: '#257de0', Pending: '#fbb315', Rejected: '#dc3c3d' };

  const INK = { primary: '#191919', secondary: '#666666', grid: '#e7e7e7', axis: '#c2c2c2', surface: '#ffffff' };

  const registry = new Map(); // canvas -> Chart instance

  const available = () => typeof window.Chart !== 'undefined';

  /* ------------------------------------------------------------------
   * Global defaults + crosshair plugin
   * ------------------------------------------------------------------ */

  /** Vertical hairline under the cursor for line charts (index-mode tooltips). */
  const crosshairPlugin = {
    id: 'epCrosshair',
    afterDatasetsDraw(chart) {
      if (chart.config.type !== 'line') return;
      const active = chart.tooltip && chart.tooltip.getActiveElements();
      if (!active || !active.length) return;
      const { ctx, chartArea } = chart;
      const x = active[0].element.x;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x, chartArea.top);
      ctx.lineTo(x, chartArea.bottom);
      ctx.lineWidth = 1;
      ctx.strokeStyle = INK.axis;
      ctx.stroke();
      ctx.restore();
    },
  };

  let defaultsApplied = false;
  function applyDefaults() {
    if (defaultsApplied || !available()) return;
    const C = window.Chart;
    C.defaults.font.family = getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif';
    C.defaults.font.size = 12;
    C.defaults.color = INK.secondary;
    C.defaults.borderColor = INK.grid;
    C.defaults.maintainAspectRatio = false;
    C.defaults.responsive = true;
    C.defaults.animation.duration = 500;
    C.defaults.plugins.legend.labels.usePointStyle = true;
    C.defaults.plugins.legend.labels.pointStyle = 'rectRounded';
    C.defaults.plugins.legend.labels.boxWidth = 10;
    C.defaults.plugins.legend.labels.boxHeight = 10;
    C.defaults.plugins.legend.labels.padding = 14;
    Object.assign(C.defaults.plugins.tooltip, {
      backgroundColor: INK.surface,
      titleColor: INK.primary,
      bodyColor: INK.secondary,
      borderColor: 'rgba(11,11,11,0.12)',
      borderWidth: 1,
      padding: 10,
      boxPadding: 4,
      cornerRadius: 8,
      usePointStyle: true,
      titleFont: { weight: '600' },
    });
    C.register(crosshairPlugin);
    defaultsApplied = true;
  }

  /* ------------------------------------------------------------------
   * Rendering
   * ------------------------------------------------------------------ */

  /** Replace a canvas with a message when Chart.js is unavailable. */
  function fallback(canvas, message) {
    const wrap = canvas.parentElement;
    if (!wrap.querySelector('.chart-fallback')) {
      const p = document.createElement('p');
      p.className = 'chart-fallback';
      p.textContent = message;
      wrap.appendChild(p);
    }
    canvas.hidden = true;
  }

  /** Show / hide a "No data" overlay on top of a chart. */
  function setEmpty(canvas, isEmpty, text = 'No data for this period yet.') {
    const wrap = canvas.parentElement;
    let overlay = wrap.querySelector('.chart-empty');
    if (isEmpty && !overlay) {
      overlay = document.createElement('p');
      overlay.className = 'chart-empty';
      wrap.appendChild(overlay);
    }
    if (overlay) {
      overlay.textContent = text;
      overlay.hidden = !isEmpty;
    }
  }

  /** Create (or replace) a chart on a canvas. */
  function render(canvas, config, { empty = false } = {}) {
    if (!canvas) return null;
    if (!available()) {
      fallback(canvas, 'Charts could not be loaded (are you offline?). The data table below still shows the figures.');
      return null;
    }
    applyDefaults();
    if (registry.has(canvas)) registry.get(canvas).destroy();
    const chart = new window.Chart(canvas, config);
    registry.set(canvas, chart);
    setEmpty(canvas, empty);
    return chart;
  }

  const identity = (v) => v;

  /** Shared axis styling. `valueAxis` is the magnitude axis. */
  function axes({ horizontal = false, stacked = false, format = identity, max } = {}) {
    const valueAxis = {
      beginAtZero: true,
      stacked,
      max,
      grid: { color: INK.grid, drawTicks: false },
      border: { display: false },
      ticks: { padding: 8, callback: (v) => format(v), maxTicksLimit: 6, precision: 0 },
    };
    const categoryAxis = {
      stacked,
      grid: { display: false },
      border: { color: INK.axis },
      ticks: { padding: 6 },
    };
    return horizontal ? { x: valueAxis, y: categoryAxis } : { x: categoryAxis, y: valueAxis };
  }

  /**
   * Single-series bar chart; each bar can carry its entity's colour.
   * @param {HTMLCanvasElement} canvas
   * @param {{labels:string[], values:number[], colors?:string[]|string, label?:string, horizontal?:boolean, format?:Function}} opts
   */
  function barChart(canvas, { labels, values, colors = SERIES[0], label = '', horizontal = false, format = identity }) {
    return render(
      canvas,
      {
        type: 'bar',
        data: {
          labels,
          datasets: [{ label, data: values, backgroundColor: colors, borderRadius: 4, borderSkipped: 'start', maxBarThickness: 36, categoryPercentage: 0.7 }],
        },
        options: {
          indexAxis: horizontal ? 'y' : 'x',
          scales: axes({ horizontal, format }),
          plugins: {
            legend: { display: false },
            tooltip: { callbacks: { label: (ctx) => ` ${label ? `${label}: ` : ''}${format(ctx.parsed[horizontal ? 'x' : 'y'])}` } },
          },
        },
      },
      { empty: values.every((v) => !v) }
    );
  }

  /**
   * Line chart over time (one or more series, one shared y-axis).
   * @param {{labels:string[], datasets:{label:string, values:number[], color:string}[], format?:Function}} opts
   */
  function lineChart(canvas, { labels, datasets, format = identity }) {
    return render(
      canvas,
      {
        type: 'line',
        data: {
          labels,
          datasets: datasets.map((d) => ({
            label: d.label,
            data: d.values,
            borderColor: d.color,
            backgroundColor: d.color,
            borderWidth: 2,
            cubicInterpolationMode: 'monotone', // smooth, but never overshoots below zero
            tension: 0.3,
            pointRadius: 4,
            pointHoverRadius: 6,
            pointBorderColor: INK.surface,
            pointBorderWidth: 2,
            pointHitRadius: 12,
            fill: false,
          })),
        },
        options: {
          interaction: { mode: 'index', intersect: false },
          scales: axes({ format }),
          plugins: {
            legend: { display: datasets.length > 1, position: 'bottom' },
            tooltip: { callbacks: { label: (ctx) => ` ${ctx.dataset.label}: ${format(ctx.parsed.y)}` } },
          },
        },
      },
      { empty: datasets.every((d) => d.values.every((v) => !v)) }
    );
  }

  /**
   * Stacked bar chart (optionally normalised to 100%).
   * Segments are separated by a 2px surface-coloured gap.
   * @param {{labels:string[], datasets:{label:string, values:number[], color:string}[], horizontal?:boolean, percent?:boolean, format?:Function}} opts
   */
  function stackedBarChart(canvas, { labels, datasets, horizontal = false, percent = false, format = identity }) {
    let series = datasets;
    const totals = labels.map((_, i) => datasets.reduce((sum, d) => sum + d.values[i], 0));
    if (percent) {
      series = datasets.map((d) => ({ ...d, raw: d.values, values: d.values.map((v, i) => (totals[i] ? (v / totals[i]) * 100 : 0)) }));
    }
    const valueFormat = percent ? (v) => `${Math.round(v)}%` : format;
    return render(
      canvas,
      {
        type: 'bar',
        data: {
          labels,
          datasets: series.map((d) => ({
            label: d.label,
            data: d.values,
            raw: d.raw,
            backgroundColor: d.color,
            borderColor: INK.surface,
            borderWidth: horizontal ? { right: 2 } : { top: 2 },
            borderSkipped: false,
            maxBarThickness: 28,
            categoryPercentage: 0.7,
          })),
        },
        options: {
          indexAxis: horizontal ? 'y' : 'x',
          scales: axes({ horizontal, stacked: true, format: valueFormat, max: percent ? 100 : undefined }),
          interaction: { mode: 'nearest', intersect: true },
          plugins: {
            legend: { display: datasets.length > 1, position: 'bottom' },
            tooltip: {
              callbacks: {
                label: (ctx) => {
                  const v = ctx.parsed[horizontal ? 'x' : 'y'];
                  const raw = ctx.dataset.raw ? ` (${ctx.dataset.raw[ctx.dataIndex]})` : '';
                  return ` ${ctx.dataset.label}: ${valueFormat(v)}${raw}`;
                },
              },
            },
          },
        },
      },
      { empty: totals.every((t) => !t) }
    );
  }

  /**
   * Render an accessible data table (inside <details>) for a chart.
   * @param {HTMLElement} container
   * @param {{caption:string, labels:string[], datasets:{label:string, values:number[]}[], format?:Function}} opts
   */
  function dataTable(container, { caption, labels, datasets, format = identity }) {
    if (!container) return;
    const { escapeHtml } = EP.ui;
    const wasOpen = container.querySelector('details')?.open;
    container.innerHTML = `
      <details ${wasOpen ? 'open' : ''}>
        <summary>Show data table</summary>
        <div class="table-scroll">
          <table class="data-table">
            <caption class="sr-only">${escapeHtml(caption)}</caption>
            <thead><tr><th scope="col"></th>${datasets.map((d) => `<th scope="col" class="num">${escapeHtml(d.label)}</th>`).join('')}</tr></thead>
            <tbody>${labels
              .map((l, i) => `<tr><th scope="row">${escapeHtml(l)}</th>${datasets.map((d) => `<td class="num">${escapeHtml(format(d.values[i]))}</td>`).join('')}</tr>`)
              .join('')}</tbody>
          </table>
        </div>
      </details>`;
  }

  /* ------------------------------------------------------------------
   * Aggregation
   * ------------------------------------------------------------------ */

  const monthFmt = new Intl.DateTimeFormat('en-US', { month: 'short', year: '2-digit' });
  const dayFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });

  /**
   * Build consecutive time buckets ending with the current period.
   * @param {'month'|'week'} period
   * @param {number} count
   * @returns {{label:string, start:Date, end:Date}[]}
   */
  function buckets(period, count) {
    const out = [];
    const now = new Date();
    if (period === 'month') {
      for (let i = count - 1; i >= 0; i -= 1) {
        const start = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const end = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
        out.push({ label: monthFmt.format(start), start, end });
      }
    } else {
      // Weeks start on Monday.
      const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
      for (let i = count - 1; i >= 0; i -= 1) {
        const start = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - i * 7);
        const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7);
        out.push({ label: `Wk of ${dayFmt.format(start)}`, start, end });
      }
    }
    return out;
  }

  /**
   * Sum `measure(record)` per time bucket (defaults to counting records).
   * (Not named `valueOf`: destructuring would pick up Object.prototype.valueOf.)
   * @param {object[]} records
   * @param {{period:'month'|'week', count:number, dateOf:(r)=>string, measure?:(r)=>number}} opts
   * @returns {{labels:string[], values:number[]}}
   */
  function groupByPeriod(records, { period, count, dateOf, measure = () => 1 }) {
    const bs = buckets(period, count);
    const values = bs.map(() => 0);
    records.forEach((r) => {
      const d = EP.ui.parseDate(dateOf(r));
      if (!d) return;
      const i = bs.findIndex((b) => d >= b.start && d < b.end);
      if (i >= 0) values[i] += measure(r);
    });
    return { labels: bs.map((b) => b.label), values: values.map((v) => Math.round(v * 100) / 100) };
  }

  /** Count records per key (e.g. per type), preserving the order of `keys`. */
  function countBy(records, keyOf, keys) {
    const counts = Object.fromEntries(keys.map((k) => [k, 0]));
    records.forEach((r) => {
      const k = keyOf(r);
      if (k in counts) counts[k] += 1;
    });
    return keys.map((k) => counts[k]);
  }

  EP.charts = {
    SERIES,
    TYPE_COLORS,
    STATUS_COLORS,
    available,
    barChart,
    lineChart,
    stackedBarChart,
    dataTable,
    buckets,
    groupByPeriod,
    countBy,
  };
})(window.EP);
