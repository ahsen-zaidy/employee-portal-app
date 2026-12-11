/**
 * pages/analytics.js — manager analytics dashboard (analytics.html)
 *
 * One date-range filter drives every KPI and chart:
 *  - Request volume by type                (bar, colour = type)
 *  - Approval outcomes by type             (100% stacked bar, colour = status)
 *  - Submissions over time                 (stacked bar by type; weekly ≤ 90 days, otherwise monthly)
 *  - Approved expense amounts over time    (line, by approval date)
 *  - Approved expenses by category         (horizontal bar)
 */
(function (EP) {
  'use strict';

  const { $, $$, icon, escapeHtml, formatCurrency, formatCompactCurrency } = EP.ui;
  const C = EP.charts;
  const R = EP.requests;
  const DAY = 86400000;

  const TYPES = Object.keys(R.TYPE_LABELS);
  const TYPE_NAMES = TYPES.map((t) => R.TYPE_LABELS[t]);
  const OUTCOME_ORDER = ['Approved', 'Completed', 'Rejected', 'Pending'];

  /** Turn the range <select> value into a cutoff time + bucket settings. */
  function rangeSettings(value, records) {
    if (value === 'all') {
      const earliest = records.reduce((min, r) => Math.min(min, new Date(r.createdAt).getTime()), Date.now());
      const first = new Date(earliest);
      const now = new Date();
      const months = (now.getFullYear() - first.getFullYear()) * 12 + (now.getMonth() - first.getMonth()) + 1;
      return { since: 0, period: 'month', count: Math.max(3, months), label: 'All time' };
    }
    const days = Number(value);
    const since = Date.now() - days * DAY;
    if (days <= 90) return { since, period: 'week', count: Math.ceil(days / 7), label: `Last ${days} days` };
    return { since, period: 'month', count: Math.round(days / 30.4), label: days === 365 ? 'Last 12 months' : `Last ${Math.round(days / 30.4)} months` };
  }

  function kpi(label, value, meta, iconName, tone = '') {
    return `<article class="card stat-card">
      <div class="stat-card-top"><p class="stat-label">${escapeHtml(label)}</p><span class="stat-icon ${tone ? `stat-icon--${tone}` : ''}">${icon(iconName)}</span></div>
      <p class="stat-value">${escapeHtml(value)}</p><p class="stat-meta">${escapeHtml(meta)}</p></article>`;
  }

  /** "18 hrs" / "2.4 days" */
  function formatDuration(ms) {
    if (!Number.isFinite(ms) || ms <= 0) return '—';
    const hours = ms / 3600000;
    return hours < 24 ? `${Math.round(hours)} hrs` : `${(hours / 24).toFixed(1)} days`;
  }

  function renderKpis(records) {
    const s = R.stats(records);
    const decided = s.Approved + s.Completed + s.Rejected;
    const approvalRate = decided ? ((s.Approved + s.Completed) / decided) * 100 : 0;
    const reviewTimes = records.filter((r) => r.reviewedAt).map((r) => new Date(r.reviewedAt) - new Date(r.createdAt));
    const avgReview = reviewTimes.length ? reviewTimes.reduce((a, b) => a + b, 0) / reviewTimes.length : NaN;

    $('#kpis').innerHTML = [
      kpi('Total submissions', String(s.total), `${s.requests} requests · ${s.expenses} expense claims`, 'layers'),
      kpi('Approval rate', decided ? `${Math.round(approvalRate)}%` : '—', `${s.Approved + s.Completed} approved · ${s.Rejected} rejected · ${s.Pending} pending`, 'checkCircle', 'approved'),
      kpi('Avg. time to decision', formatDuration(avgReview), `Across ${reviewTimes.length} reviewed item${reviewTimes.length === 1 ? '' : 's'}`, 'clock', 'pending'),
      kpi('Approved expenses', formatCurrency(s.approvedExpenseTotal), `of ${formatCurrency(s.expenseTotal)} claimed`, 'dollar', 'expense'),
    ].join('');
  }

  function renderCharts(records, settings) {
    // 1. Volume by type
    const volume = C.countBy(records, (r) => r.type, TYPES);
    C.barChart($('#chart-volume'), { labels: TYPE_NAMES, values: volume, colors: TYPES.map((t) => C.TYPE_COLORS[t]), label: 'Submissions' });
    C.dataTable($('#table-volume'), { caption: 'Request volume by type', labels: TYPE_NAMES, datasets: [{ label: 'Submissions', values: volume }] });

    // 2. Outcomes by type (100% stacked)
    const outcomeSets = OUTCOME_ORDER.map((status) => ({
      label: status,
      color: C.STATUS_COLORS[status],
      values: TYPES.map((t) => records.filter((r) => r.type === t && r.status === status).length),
    }));
    C.stackedBarChart($('#chart-outcomes'), { labels: TYPE_NAMES, datasets: outcomeSets, horizontal: true, percent: true });
    C.dataTable($('#table-outcomes'), { caption: 'Approval outcomes by type (counts)', labels: TYPE_NAMES, datasets: outcomeSets });

    // 3. Submissions over time, stacked by type
    const byPeriod = TYPES.map((t) => {
      const g = C.groupByPeriod(
        records.filter((r) => r.type === t),
        { period: settings.period, count: settings.count, dateOf: (r) => r.createdAt }
      );
      return { label: R.TYPE_LABELS[t], color: C.TYPE_COLORS[t], values: g.values, labels: g.labels };
    });
    const periodLabels = byPeriod[0].labels;
    C.stackedBarChart($('#chart-submissions'), { labels: periodLabels, datasets: byPeriod });
    C.dataTable($('#table-submissions'), { caption: 'Submissions per period by type', labels: periodLabels, datasets: byPeriod });

    // 4. Approved expense amounts over time (by approval date)
    const approved = records.filter((r) => r.kind === 'expense' && (r.status === 'Approved' || r.status === 'Completed'));
    const spend = C.groupByPeriod(approved, { period: settings.period, count: settings.count, dateOf: (r) => r.reviewedAt, measure: (r) => r.amount });
    C.lineChart($('#chart-approved-spend'), {
      labels: spend.labels,
      datasets: [{ label: 'Approved amount', values: spend.values, color: C.TYPE_COLORS.Expense }],
      format: formatCompactCurrency,
    });
    C.dataTable($('#table-approved-spend'), { caption: 'Approved expense amount per period', labels: spend.labels, datasets: [{ label: 'Approved amount', values: spend.values }], format: formatCurrency });

    // 5. Approved expenses by category (sorted, largest first)
    const byCategory = R.EXPENSE_CATEGORIES.map((c) => ({ c, v: approved.filter((r) => r.category === c).reduce((s, r) => s + r.amount, 0) })).sort((a, b) => b.v - a.v);
    const catLabels = byCategory.map((x) => x.c);
    const catValues = byCategory.map((x) => Math.round(x.v * 100) / 100);
    C.barChart($('#chart-categories'), { labels: catLabels, values: catValues, colors: C.TYPE_COLORS.Expense, label: 'Approved', horizontal: true, format: formatCompactCurrency });
    C.dataTable($('#table-categories'), { caption: 'Approved expenses by category', labels: catLabels, datasets: [{ label: 'Approved amount', values: catValues }], format: formatCurrency });

    $$('[data-range-label]').forEach((el) => (el.textContent = settings.label));
    $('[data-period-label]').textContent = `${settings.label}, per ${settings.period} by type`;
  }

  EP.app.onReady(() => {
    const rangeSelect = $('#range');

    const render = () => {
      const all = R.listAll();
      const settings = rangeSettings(rangeSelect.value, all);
      const inRange = all.filter((r) => new Date(r.createdAt).getTime() >= settings.since);
      renderKpis(inRange);
      renderCharts(inRange, settings);
    };

    rangeSelect.addEventListener('change', render);
    document.addEventListener(R.DATA_CHANGED, render);
    window.addEventListener('storage', (event) => {
      if (event.key === EP.storage.KEYS.requests || event.key === EP.storage.KEYS.expenses) render();
    });
    render();
  });
})(window.EP);
