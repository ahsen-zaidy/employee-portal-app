/**
 * record-table.js
 * ------------------------------------------------------------------
 * Reusable table of requests/expenses with search, filters, sortable
 * columns and pagination. Used by "My Requests" (employee) and
 * "All Requests" (manager).
 *
 * The filter controls live in the page's HTML inside a <form>; this
 * component reads them by name: q, type, status, employee, from, to.
 * Below 720px the table re-flows into stacked cards (see styles.css).
 */
window.EP = window.EP || {};

(function (EP) {
  'use strict';

  const { escapeHtml, icon } = EP.ui;

  /** Column definitions; pages choose which to show. */
  const COLUMNS = {
    id: { label: 'ID', sort: 'id', render: (r) => `<span class="record-id">${escapeHtml(r.id)}</span>` },
    type: { label: 'Type', sort: 'type', render: (r) => EP.ui.typeChip(r.type) },
    employee: {
      label: 'Employee',
      sort: 'employee',
      render: (r) => {
        const u = EP.storage.getUser(r.employeeId);
        return `<span class="cell-user">${EP.ui.avatar(u, 'sm')}<span>${escapeHtml(u ? u.name : '—')}</span></span>`;
      },
    },
    summary: { label: 'Summary', sort: 'summary', render: (r) => `<span class="cell-summary" title="${escapeHtml(EP.requests.summaryOf(r))}">${escapeHtml(EP.requests.summaryOf(r))}</span>` },
    createdAt: {
      label: 'Submitted',
      sort: 'createdAt',
      render: (r) => {
        const date = EP.ui.formatDate(r.createdAt);
        const ago = EP.ui.timeAgo(r.createdAt);
        return `<span class="cell-date">${date}${ago !== date ? `<span class="muted small">${ago}</span>` : ''}</span>`;
      },
    },
    priority: { label: 'Priority', sort: 'priority', render: (r) => EP.ui.priorityBadge(r.priority) },
    amount: { label: 'Amount', sort: 'amount', className: 'num', render: (r) => (r.kind === 'expense' ? EP.ui.formatCurrency(r.amount) : '<span class="muted">—</span>') },
    status: { label: 'Status', sort: 'status', render: (r) => EP.ui.statusBadge(r.status) },
    actions: {
      label: '<span class="sr-only">Actions</span>',
      className: 'cell-actions',
      render: (r) => `<button type="button" class="btn btn--ghost btn--sm" data-open="${escapeHtml(r.id)}" aria-label="View ${escapeHtml(r.id)}">${icon('eye')}<span>View</span></button>`,
    },
  };

  /**
   * Create a record table.
   * @param {object} opts
   * @param {HTMLFormElement} opts.form        filter form
   * @param {HTMLElement} opts.root            container the table is rendered into
   * @param {string[]} opts.columns            keys of COLUMNS
   * @param {() => object[]} opts.getRecords   data source (re-read on every refresh)
   * @param {(record) => void} opts.onOpen     called when a row is opened
   * @param {HTMLElement} [opts.countEl]       element for "N results"
   * @param {number} [opts.pageSize]
   */
  function create({ form, root, columns, getRecords, onOpen, countEl, pageSize = 10 }) {
    const state = { sortKey: 'createdAt', sortDir: 'desc', page: 1, filtered: [] };

    function readFilters() {
      const f = {
        q: form.elements.q ? form.elements.q.value : '',
        type: form.elements.type ? form.elements.type.value : '',
        status: form.elements.status ? form.elements.status.value : '',
        employeeId: form.elements.employee ? form.elements.employee.value : '',
        from: form.elements.from ? form.elements.from.value : '',
        to: form.elements.to ? form.elements.to.value : '',
      };
      // Inline validation for an inverted date range — ignore the range until it's fixed.
      if (form.elements.to) {
        if (f.from && f.to && f.from > f.to) {
          EP.validation.showError(form, 'to', '“To” date must be on or after “From”.');
          f.from = '';
          f.to = '';
        } else {
          EP.validation.clearError(form, 'to');
        }
      }
      return f;
    }

    /** True when any filter control has a value (enables "Clear filters"). */
    const hasAnyFilterValue = () =>
      ['q', 'type', 'status', 'employee', 'from', 'to'].some((name) => form.elements[name] && String(form.elements[name].value).trim());

    function renderHead() {
      return `<tr>${columns
        .map((key) => {
          const col = COLUMNS[key];
          const cls = col.className ? ` class="${col.className}"` : '';
          if (!col.sort) return `<th scope="col"${cls}>${col.label}</th>`;
          const active = state.sortKey === col.sort;
          const ariaSort = active ? (state.sortDir === 'asc' ? 'ascending' : 'descending') : 'none';
          const arrow = active ? (state.sortDir === 'asc' ? '▲' : '▼') : '';
          return `<th scope="col"${cls} aria-sort="${ariaSort}"><button type="button" class="sort-btn ${active ? 'is-active' : ''}" data-sort="${col.sort}">${col.label}<span class="sort-arrow" aria-hidden="true">${arrow || icon('sort')}</span></button></th>`;
        })
        .join('')}</tr>`;
    }

    function renderRows(rows) {
      if (!rows.length) {
        return `<tr class="empty-row"><td colspan="${columns.length}">
          <div class="empty-state">${icon('search', 'icon--xl')}<p class="empty-title">No matching records</p><p class="muted">Try a different keyword or clear the filters.</p></div>
        </td></tr>`;
      }
      return rows
        .map(
          (r) => `<tr data-id="${escapeHtml(r.id)}" tabindex="-1">${columns
            .map((key) => {
              const col = COLUMNS[key];
              const label = col.label.replace(/<[^>]+>/g, '');
              return `<td${col.className ? ` class="${col.className}"` : ''} data-label="${escapeHtml(label)}">${col.render(r)}</td>`;
            })
            .join('')}</tr>`
        )
        .join('');
    }

    function renderPagination(total) {
      const pages = Math.max(1, Math.ceil(total / pageSize));
      state.page = Math.min(state.page, pages);
      const start = total ? (state.page - 1) * pageSize + 1 : 0;
      const end = Math.min(total, state.page * pageSize);
      return `
        <p class="pagination-info">Showing <strong>${start}–${end}</strong> of <strong>${total}</strong></p>
        <div class="pagination-controls">
          <button type="button" class="btn btn--secondary btn--sm" data-page-nav="prev" ${state.page <= 1 ? 'disabled' : ''} aria-label="Previous page">${icon('chevronLeft')}</button>
          <span class="pagination-page">Page ${state.page} of ${pages}</span>
          <button type="button" class="btn btn--secondary btn--sm" data-page-nav="next" ${state.page >= pages ? 'disabled' : ''} aria-label="Next page">${icon('chevronRight')}</button>
        </div>`;
    }

    function refresh({ resetPage = false } = {}) {
      if (resetPage) state.page = 1;
      const filters = readFilters();
      state.filtered = EP.requests.sortRecords(EP.requests.filterRecords(getRecords(), filters), state.sortKey, state.sortDir);

      const total = state.filtered.length;
      const pages = Math.max(1, Math.ceil(total / pageSize));
      state.page = Math.min(state.page, pages);
      const pageRows = state.filtered.slice((state.page - 1) * pageSize, state.page * pageSize);

      root.innerHTML = `
        <div class="table-scroll">
          <table class="records-table">
            <caption class="sr-only">Requests and expense claims, sorted by ${escapeHtml(state.sortKey)} ${state.sortDir === 'asc' ? 'ascending' : 'descending'}</caption>
            <thead>${renderHead()}</thead>
            <tbody>${renderRows(pageRows)}</tbody>
          </table>
        </div>
        <nav class="pagination" aria-label="Table pagination">${renderPagination(total)}</nav>`;

      if (countEl) countEl.textContent = `${total} result${total === 1 ? '' : 's'}`;
      const clearBtn = form.querySelector('[type="reset"]');
      if (clearBtn) clearBtn.disabled = !hasAnyFilterValue();
    }

    /* --- Events --------------------------------------------------- */

    root.addEventListener('click', (event) => {
      const sortBtn = event.target.closest('[data-sort]');
      if (sortBtn) {
        const key = sortBtn.dataset.sort;
        if (state.sortKey === key) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
        else {
          state.sortKey = key;
          state.sortDir = key === 'createdAt' || key === 'amount' ? 'desc' : 'asc';
        }
        refresh();
        root.querySelector(`[data-sort="${key}"]`).focus();
        return;
      }
      // Note: <body> carries data-page, so pagination uses data-page-nav.
      const pageBtn = event.target.closest('[data-page-nav]');
      if (pageBtn) {
        const dir = pageBtn.dataset.pageNav;
        state.page += dir === 'next' ? 1 : -1;
        refresh();
        root.querySelector(`[data-page-nav="${dir}"]`)?.focus();
        return;
      }
      // Clicking the View button or anywhere on a row opens the record.
      const row = event.target.closest('tr[data-id]');
      if (row && !event.target.closest('a')) {
        const record = EP.requests.getById(row.dataset.id);
        if (record) onOpen(record);
      }
    });

    const debounced = EP.ui.debounce(() => refresh({ resetPage: true }), 180);
    form.addEventListener('input', (event) => (event.target.name === 'q' ? debounced() : refresh({ resetPage: true })));
    form.addEventListener('change', () => refresh({ resetPage: true }));
    form.addEventListener('submit', (event) => event.preventDefault());
    form.addEventListener('reset', () => setTimeout(() => refresh({ resetPage: true }), 0));

    document.addEventListener(EP.requests.DATA_CHANGED, () => refresh());
    window.addEventListener('storage', (event) => {
      if (event.key === EP.storage.KEYS.requests || event.key === EP.storage.KEYS.expenses) refresh();
    });

    refresh();
    return { refresh, getFiltered: () => state.filtered.slice() };
  }

  /**
   * Fill the standard filter <select>s (type, status and, if present,
   * employee) and apply ?type= / ?status= / ?employee= URL presets.
   */
  function populateFilters(form) {
    const option = (value, label) => `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`;
    form.elements.type.innerHTML = option('', 'All types') + Object.entries(EP.requests.TYPE_LABELS).map(([v, l]) => option(v, l)).join('');
    form.elements.status.innerHTML = option('', 'All statuses') + EP.requests.STATUSES.map((s) => option(s, s)).join('');
    if (form.elements.employee) {
      const employees = EP.storage.getUsers().filter((u) => u.role === 'employee');
      form.elements.employee.innerHTML = option('', 'All employees') + employees.map((u) => option(u.id, u.name)).join('');
    }
    ['type', 'status', 'employee'].forEach((name) => {
      const select = form.elements[name];
      const preset = EP.ui.queryParam(name);
      if (select && preset && [...select.options].some((o) => o.value === preset)) select.value = preset;
    });
  }

  EP.RecordTable = { create, populateFilters, COLUMNS };
})(window.EP);
