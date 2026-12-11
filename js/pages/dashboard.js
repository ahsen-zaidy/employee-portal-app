/**
 * pages/dashboard.js — employee dashboard (dashboard.html)
 *
 * Summary cards, "requests by type" and "expense trend" charts,
 * recent activity and quick actions for the signed-in employee.
 */
(function (EP) {
  'use strict';

  const { $, icon, escapeHtml, formatCurrency } = EP.ui;

  function greeting(name) {
    const h = new Date().getHours();
    const part = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
    return `${part}, ${name.split(' ')[0]}`;
  }

  function statCard({ label, value, meta, iconName, tone = '' }) {
    return `
      <article class="card stat-card">
        <div class="stat-card-top">
          <p class="stat-label">${escapeHtml(label)}</p>
          <span class="stat-icon ${tone ? `stat-icon--${tone}` : ''}">${icon(iconName)}</span>
        </div>
        <p class="stat-value">${escapeHtml(value)}</p>
        <p class="stat-meta">${escapeHtml(meta)}</p>
      </article>`;
  }

  function renderStats(records) {
    const s = EP.requests.stats(records);
    const decided = s.Approved + s.Completed + s.Rejected;
    const rate = decided ? Math.round(((s.Approved + s.Completed) / decided) * 100) : 0;
    $('#stats').innerHTML = [
      statCard({ label: 'Total requests', value: String(s.total), meta: `${s.requests} requests · ${s.expenses} expense claims`, iconName: 'layers' }),
      statCard({ label: 'Pending', value: String(s.Pending), meta: 'Awaiting manager review', iconName: 'clock', tone: 'pending' }),
      statCard({ label: 'Approved', value: String(s.Approved + s.Completed), meta: `${rate}% approval rate · ${s.Completed} completed`, iconName: 'checkCircle', tone: 'approved' }),
      statCard({ label: 'Rejected', value: String(s.Rejected), meta: 'See reviewer comments', iconName: 'xCircle', tone: 'rejected' }),
      statCard({ label: 'Expenses submitted', value: formatCurrency(s.expenseTotal), meta: `${formatCurrency(s.approvedExpenseTotal)} approved`, iconName: 'dollar', tone: 'expense' }),
    ].join('');
  }

  function renderCharts(records) {
    const C = EP.charts;
    const types = Object.keys(EP.requests.TYPE_LABELS);
    const labels = types.map((t) => EP.requests.TYPE_LABELS[t]);
    const counts = C.countBy(records, (r) => r.type, types);

    C.barChart($('#chart-by-type'), {
      labels,
      values: counts,
      colors: types.map((t) => C.TYPE_COLORS[t]),
      label: 'Submissions',
      horizontal: true,
    });
    C.dataTable($('#table-by-type'), { caption: 'Submissions by type', labels, datasets: [{ label: 'Submissions', values: counts }] });

    const expenses = records.filter((r) => r.kind === 'expense');
    const trend = C.groupByPeriod(expenses, { period: 'month', count: 6, dateOf: (r) => r.date, measure: (r) => r.amount });
    C.lineChart($('#chart-expense-trend'), {
      labels: trend.labels,
      datasets: [{ label: 'Amount claimed', values: trend.values, color: C.TYPE_COLORS.Expense }],
      format: (v) => EP.ui.formatCompactCurrency(v),
    });
    C.dataTable($('#table-expense-trend'), {
      caption: 'Expense amount claimed per month',
      labels: trend.labels,
      datasets: [{ label: 'Amount claimed', values: trend.values }],
      format: formatCurrency,
    });
  }

  function renderActivity(records) {
    const list = $('#recent-activity');
    if (!records.length) {
      list.innerHTML = `<div class="empty-state">${icon('inbox', 'icon--xl')}<p class="empty-title">No submissions yet</p><p>Create your first request to see it here.</p></div>`;
      return;
    }
    list.innerHTML = records
      .slice(0, 6)
      .map(
        (r) => `
        <a class="activity-item" href="my-requests.html?id=${encodeURIComponent(r.id)}">
          ${EP.ui.typeChip(r.type)}
          <span>
            <span class="activity-title" title="${escapeHtml(EP.requests.summaryOf(r))}">${escapeHtml(EP.requests.summaryOf(r))}</span>
            <span class="activity-meta">${escapeHtml(r.id)} · ${EP.ui.timeAgo(r.createdAt)}${r.kind === 'expense' ? ` · ${formatCurrency(r.amount)}` : ''}</span>
          </span>
          ${EP.ui.statusBadge(r.status)}
        </a>`
      )
      .join('');
  }

  function renderQuickActions() {
    const actions = [
      ['IT', 'new-request.html?type=IT', 'IT support', 'Hardware, software, access'],
      ['Travel', 'new-request.html?type=Travel', 'Book travel', 'Trips, conferences, visits'],
      ['Stationery', 'new-request.html?type=Stationery', 'Order stationery', 'Supplies delivered to your desk'],
      ['Expense', 'expenses.html', 'Claim an expense', 'Upload a receipt and get reimbursed'],
    ];
    $('#quick-actions').innerHTML = actions
      .map(
        ([type, href, title, desc]) => `
        <a class="quick-action" href="${href}">
          <span class="type-chip type-chip--${type.toLowerCase()}">${icon({ IT: 'monitor', Travel: 'plane', Stationery: 'pen', Expense: 'receipt' }[type])}</span>
          <span class="quick-action-text">${escapeHtml(title)}<span>${escapeHtml(desc)}</span></span>
        </a>`
      )
      .join('');
  }

  EP.app.onReady((user) => {
    $('#greeting').textContent = greeting(user.name);

    const render = () => {
      const records = EP.requests.forEmployee(user.id);
      renderStats(records);
      renderCharts(records);
      renderActivity(records);
    };
    renderQuickActions();
    render();

    // Stay current if a manager acts in another tab.
    window.addEventListener('storage', (event) => {
      if (event.key === EP.storage.KEYS.requests || event.key === EP.storage.KEYS.expenses) render();
    });
  });
})(window.EP);
