/**
 * pages/approvals.js — manager approval queue (approvals.html)
 *
 * Shows every Pending request/expense as a card with Approve / Reject
 * buttons. Decisions go through EP.decisions (comment required on
 * reject), then the card animates out of the queue.
 */
(function (EP) {
  'use strict';

  const { $, $$, icon, escapeHtml, formatCurrency } = EP.ui;
  const PRIORITY_RANK = { High: 3, Medium: 2, Low: 1 };
  const OVERDUE_DAYS = 3;

  const state = { kind: '', sort: 'oldest' };

  const ageDays = (r) => (Date.now() - new Date(r.createdAt).getTime()) / 86400000;

  function sorted(records) {
    const list = records.slice();
    switch (state.sort) {
      case 'newest':
        return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      case 'priority':
        return list.sort((a, b) => (PRIORITY_RANK[b.priority] || 0) - (PRIORITY_RANK[a.priority] || 0) || a.createdAt.localeCompare(b.createdAt));
      case 'amount':
        return list.sort((a, b) => (b.amount || 0) - (a.amount || 0) || a.createdAt.localeCompare(b.createdAt));
      default:
        return list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    }
  }

  function statTile(label, value, meta, iconName, tone = '') {
    return `<article class="card stat-card">
      <div class="stat-card-top"><p class="stat-label">${escapeHtml(label)}</p><span class="stat-icon ${tone ? `stat-icon--${tone}` : ''}">${icon(iconName)}</span></div>
      <p class="stat-value">${escapeHtml(value)}</p><p class="stat-meta">${escapeHtml(meta)}</p></article>`;
  }

  function renderStats(pending) {
    const requests = pending.filter((r) => r.kind === 'request');
    const expenses = pending.filter((r) => r.kind === 'expense');
    const oldest = pending.reduce((max, r) => Math.max(max, ageDays(r)), 0);
    const overdue = pending.filter((r) => ageDays(r) > OVERDUE_DAYS).length;
    $('#queue-stats').innerHTML = [
      statTile('Awaiting review', String(pending.length), `${overdue} waiting more than ${OVERDUE_DAYS} days`, 'inbox', 'pending'),
      statTile('Requests', String(requests.length), `${requests.filter((r) => r.priority === 'High').length} high priority`, 'layers'),
      statTile('Expense claims', formatCurrency(expenses.reduce((s, r) => s + r.amount, 0)), `${expenses.length} claim${expenses.length === 1 ? '' : 's'} pending`, 'dollar', 'expense'),
      statTile('Oldest item', pending.length ? `${Math.floor(oldest)} day${Math.floor(oldest) === 1 ? '' : 's'}` : '—', 'Since submission', 'clock'),
    ].join('');

    $$('[data-count]').forEach((el) => {
      const kind = el.dataset.count;
      el.textContent = String(kind ? pending.filter((r) => r.kind === kind).length : pending.length);
    });
  }

  function card(r) {
    const owner = EP.storage.getUser(r.employeeId);
    const days = ageDays(r);
    const rows = EP.requests
      .detailRows(r)
      .filter(([label, value]) => value && !['Description', 'Amount', 'Subject'].includes(label))
      .slice(0, 4)
      .map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd title="${escapeHtml(value)}">${escapeHtml(value)}</dd></div>`)
      .join('');

    const highlight =
      r.kind === 'expense'
        ? `<div class="queue-card-highlight"><p class="queue-card-amount">${formatCurrency(r.amount)}</p>${
            r.receipt && r.receipt.isImage ? `<img class="queue-card-receipt" src="${r.receipt.dataUrl}" alt="Receipt thumbnail">` : r.receipt ? `<span class="type-chip type-chip--expense">${icon('file')} PDF</span>` : '<span class="muted small">No receipt</span>'
          }</div>`
        : '';

    return `
      <article class="card queue-card" data-id="${escapeHtml(r.id)}">
        <div class="queue-card-head">
          <span>${EP.ui.typeChip(r.type)} <span class="record-id">${escapeHtml(r.id)}</span></span>
          <span class="queue-card-age ${days > OVERDUE_DAYS ? 'is-overdue' : ''}">${icon('clock')}${EP.ui.timeAgo(r.createdAt)}</span>
        </div>
        <div class="queue-card-user">
          ${EP.ui.avatar(owner)}
          <div><p>${escapeHtml(owner ? owner.name : 'Unknown')}</p><p class="muted small">${escapeHtml(owner ? `${owner.title} · ${owner.department}` : '')}</p></div>
          ${r.priority ? `<span class="queue-card-priority">${EP.ui.priorityBadge(r.priority)}</span>` : ''}
        </div>
        <p class="queue-card-summary">${escapeHtml(EP.requests.summaryOf(r))}</p>
        ${r.type === 'Other' ? `<p class="queue-card-desc">${escapeHtml(r.details.description)}</p>` : ''}
        ${highlight}
        ${rows ? `<dl class="queue-card-details">${rows}</dl>` : ''}
        <div class="queue-card-actions">
          <button type="button" class="btn btn--ghost btn--sm" data-action="view">${icon('eye')}<span>Details</span></button>
          <button type="button" class="btn btn--danger-outline btn--sm" data-action="Rejected">${icon('x')}<span>Reject</span></button>
          <button type="button" class="btn btn--success btn--sm" data-action="Approved">${icon('check')}<span>Approve</span></button>
        </div>
      </article>`;
  }

  function render() {
    const pending = EP.requests.pending();
    renderStats(pending);
    const visible = sorted(pending.filter((r) => !state.kind || r.kind === state.kind));
    $('#queue').innerHTML = visible.length
      ? visible.map(card).join('')
      : `<div class="card empty-state empty-state--full">${icon('checkCircle', 'icon--xl')}<p class="empty-title">All caught up!</p><p>There's nothing ${state.kind ? `in ${state.kind === 'expense' ? 'expense claims' : 'requests'} ` : ''}waiting for review.</p></div>`;
  }

  /** Animate out cards that are no longer pending, then re-render. */
  function refresh() {
    const pendingIds = new Set(EP.requests.pending().map((r) => r.id));
    const leaving = $$('.queue-card').filter((el) => !pendingIds.has(el.dataset.id));
    if (leaving.length) {
      leaving.forEach((el) => el.classList.add('is-leaving'));
      setTimeout(render, 230);
    } else {
      render();
    }
  }

  EP.app.onReady((user) => {
    const tabs = $$('#queue-tabs [role="tab"]');

    function selectTab(tab) {
      tabs.forEach((t) => {
        const selected = t === tab;
        t.setAttribute('aria-selected', String(selected));
        t.tabIndex = selected ? 0 : -1;
      });
      state.kind = tab.dataset.kind;
      render();
    }

    tabs.forEach((tab, i) => {
      tab.addEventListener('click', () => selectTab(tab));
      // Arrow-key navigation between tabs (WAI-ARIA tabs pattern).
      tab.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
        const next = tabs[(i + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
        next.focus();
        selectTab(next);
      });
    });

    $('#queue-sort').addEventListener('change', (event) => {
      state.sort = event.target.value;
      render();
    });

    $('#queue').addEventListener('click', (event) => {
      const button = event.target.closest('[data-action]');
      if (!button) return;
      const record = EP.requests.getById(button.closest('.queue-card').dataset.id);
      if (!record) return;
      if (button.dataset.action === 'view') {
        EP.ui.openRecordModal(record, { actions: EP.decisions.actionsFor(record, user) });
      } else {
        EP.decisions.open(record, button.dataset.action, user);
      }
    });

    document.addEventListener(EP.requests.DATA_CHANGED, refresh);
    window.addEventListener('storage', (event) => {
      if (event.key === EP.storage.KEYS.requests || event.key === EP.storage.KEYS.expenses) refresh();
    });

    render();
  });
})(window.EP);
