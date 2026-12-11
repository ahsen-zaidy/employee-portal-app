/**
 * ui.js
 * ------------------------------------------------------------------
 * Shared, framework-free UI helpers used by every page:
 *  - DOM shortcuts, HTML escaping, number/date formatting
 *  - Inline SVG icon set
 *  - Status / type badges
 *  - Toast notifications
 *  - Accessible modal dialog (focus trap, Esc to close, animated)
 *  - Record detail modal (shared by employee and manager pages)
 */
window.EP = window.EP || {};

(function (EP) {
  'use strict';

  /* ------------------------------------------------------------------
   * DOM + string helpers
   * ------------------------------------------------------------------ */

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  /** Escape user-provided text before inserting it into innerHTML. */
  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  }

  function debounce(fn, wait = 200) {
    let timer;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), wait);
    };
  }

  const initials = (name = '') =>
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0].toUpperCase())
      .join('');

  /* ------------------------------------------------------------------
   * Formatting
   * ------------------------------------------------------------------ */

  const currencyFmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
  const compactCurrencyFmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 });
  const dateFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const dateTimeFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

  const formatCurrency = (n) => currencyFmt.format(Number(n) || 0);
  const formatCompactCurrency = (n) => compactCurrencyFmt.format(Number(n) || 0);

  /** Parse an ISO timestamp or a YYYY-MM-DD string (as a *local* date, not UTC). */
  function parseDate(value) {
    if (!value) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const [y, m, d] = value.split('-').map(Number);
      return new Date(y, m - 1, d);
    }
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const formatDate = (value) => {
    const d = parseDate(value);
    return d ? dateFmt.format(d) : '—';
  };
  const formatDateTime = (value) => {
    const d = parseDate(value);
    return d ? dateTimeFmt.format(d) : '—';
  };

  /** "just now", "5 min ago", "3 days ago"… falls back to a date after a month. */
  function timeAgo(value) {
    const d = parseDate(value);
    if (!d) return '';
    const seconds = Math.round((Date.now() - d.getTime()) / 1000);
    if (seconds < 45) return 'just now';
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours} hr${hours === 1 ? '' : 's'} ago`;
    const days = Math.round(hours / 24);
    if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
    return formatDate(value);
  }

  const formatBytes = (bytes) => (bytes < 1024 ? `${bytes} B` : bytes < 1048576 ? `${(bytes / 1024).toFixed(0)} KB` : `${(bytes / 1048576).toFixed(1)} MB`);

  /* ------------------------------------------------------------------
   * Icons (inline SVG, stroke-based, inherit currentColor)
   * ------------------------------------------------------------------ */

  const ICON_PATHS = {
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    receipt: '<path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
    list: '<path d="M9 6h12M9 12h12M9 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
    inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
    layers: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/>',
    chart: '<path d="M3 3v18h18"/><path d="M8 17v-6M13 17V7M18 17v-4"/>',
    bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
    menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    alert: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.35-4.35"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5M12 3v12"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/>',
    chevronDown: '<path d="m6 9 6 6 6-6"/>',
    chevronLeft: '<path d="m15 18-6-6 6-6"/>',
    chevronRight: '<path d="m9 18 6-6-6-6"/>',
    refresh: '<path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
    dollar: '<path d="M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
    xCircle: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/>',
    checkCircle: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="M22 4 12 14.01l-3-3"/>',
    sort: '<path d="m7 15 5 5 5-5M7 9l5-5 5 5"/>',
    eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
    monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
    plane: '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>',
    pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    dots: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
    trending: '<path d="m23 6-9.5 9.5-5-5L1 18"/><path d="M17 6h6v6"/>',
  };

  /** Return an inline SVG string for an icon name. */
  function icon(name, extraClass = '') {
    const paths = ICON_PATHS[name] || ICON_PATHS.info;
    return `<svg class="icon ${extraClass}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;
  }

  /** Prepend an icon to every element declared with data-icon="name" in the HTML. */
  function hydrateIcons(root = document) {
    $$('[data-icon]', root).forEach((el) => {
      el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon));
      el.removeAttribute('data-icon');
    });
  }

  /* ------------------------------------------------------------------
   * Badges
   * ------------------------------------------------------------------ */

  const STATUS_ICONS = { Pending: 'clock', Approved: 'check', Rejected: 'x', Completed: 'checkCircle' };

  /** Status badge — always icon + text so meaning never relies on colour alone. */
  const statusBadge = (status) =>
    `<span class="badge badge--${String(status).toLowerCase()}">${icon(STATUS_ICONS[status] || 'info')}${escapeHtml(status)}</span>`;

  const TYPE_ICONS = { IT: 'monitor', Travel: 'plane', Stationery: 'pen', Other: 'dots', Expense: 'receipt' };

  /** Coloured chip for a request type (IT, Travel, …, Expense). */
  const typeChip = (type) =>
    `<span class="type-chip type-chip--${String(type).toLowerCase()}">${icon(TYPE_ICONS[type] || 'file')}${escapeHtml(EP.requests.TYPE_LABELS[type] || type)}</span>`;

  const priorityBadge = (priority) =>
    priority ? `<span class="priority priority--${priority.toLowerCase()}">${escapeHtml(priority)}</span>` : '<span class="muted">—</span>';

  const avatar = (user, size = '') =>
    `<span class="avatar ${size ? `avatar--${size}` : ''}" aria-hidden="true">${escapeHtml(initials(user ? user.name : '?'))}</span>`;

  /* ------------------------------------------------------------------
   * Toasts
   * ------------------------------------------------------------------ */

  let toastRegion;

  /**
   * Show a toast confirmation.
   * @param {string} message
   * @param {{type?: 'success'|'error'|'info', title?: string, duration?: number, action?: {label: string, href: string}}} options
   */
  function toast(message, options = {}) {
    const { type = 'success', title = '', duration = 4500, action = null } = options;
    if (!toastRegion) {
      toastRegion = document.createElement('div');
      toastRegion.className = 'toast-region';
      toastRegion.setAttribute('role', 'status');
      toastRegion.setAttribute('aria-live', 'polite');
      document.body.appendChild(toastRegion);
    }
    const iconName = { success: 'checkCircle', error: 'alert', info: 'info' }[type] || 'info';
    const el = document.createElement('div');
    el.className = `toast toast--${type}`;
    el.innerHTML = `
      <span class="toast-icon">${icon(iconName)}</span>
      <div class="toast-body">
        ${title ? `<p class="toast-title">${escapeHtml(title)}</p>` : ''}
        <p class="toast-message">${escapeHtml(message)}</p>
        ${action ? `<a class="toast-action" href="${escapeHtml(action.href)}">${escapeHtml(action.label)}</a>` : ''}
      </div>
      <button type="button" class="icon-btn icon-btn--sm toast-close" aria-label="Dismiss notification">${icon('x')}</button>`;
    toastRegion.appendChild(el);
    requestAnimationFrame(() => el.classList.add('is-visible'));

    const dismiss = () => {
      el.classList.remove('is-visible');
      el.classList.add('is-leaving');
      setTimeout(() => el.remove(), 250);
    };
    el.querySelector('.toast-close').addEventListener('click', dismiss);
    if (duration > 0) setTimeout(dismiss, duration);
  }

  /* ------------------------------------------------------------------
   * Modal dialog
   * ------------------------------------------------------------------ */

  let activeModal = null;

  /**
   * Open a modal dialog.
   * @param {object} opts
   * @param {string} opts.title
   * @param {string|Node} opts.body        HTML string or DOM node
   * @param {Array<{label:string, variant?:string, icon?:string, onClick?:(ctx)=>boolean|void}>} [opts.actions]
   *        Buttons in the footer. Returning `false` from onClick keeps the modal open (e.g. validation failed).
   * @param {'sm'|'md'|'lg'} [opts.size]
   * @param {(ctx)=>void} [opts.onOpen]
   * @returns {{el: HTMLElement, body: HTMLElement, close: Function}}
   */
  function openModal({ title, body, actions = [], size = 'md', onOpen, onClose } = {}) {
    if (activeModal) activeModal.close(true);

    const previouslyFocused = document.activeElement;
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
      <div class="modal modal--${size}" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <header class="modal-header">
          <h2 class="modal-title" id="modal-title">${escapeHtml(title)}</h2>
          <button type="button" class="icon-btn" data-modal-close aria-label="Close dialog">${icon('x')}</button>
        </header>
        <div class="modal-body"></div>
        ${actions.length ? '<footer class="modal-footer"></footer>' : ''}
      </div>`;

    const modal = backdrop.querySelector('.modal');
    const bodyEl = backdrop.querySelector('.modal-body');
    if (typeof body === 'string') bodyEl.innerHTML = body;
    else if (body) bodyEl.appendChild(body);

    const ctx = { el: modal, body: bodyEl, close };

    const footer = backdrop.querySelector('.modal-footer');
    actions.forEach((action) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `btn btn--${action.variant || 'secondary'}`;
      btn.innerHTML = `${action.icon ? icon(action.icon) : ''}<span>${escapeHtml(action.label)}</span>`;
      btn.addEventListener('click', () => {
        const result = action.onClick ? action.onClick(ctx) : undefined;
        if (result !== false) close();
      });
      footer.appendChild(btn);
    });

    function onKeydown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      } else if (event.key === 'Tab') {
        // Simple focus trap: keep Tab inside the dialog.
        const focusables = $$('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])', modal);
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    function close(immediate = false) {
      if (!backdrop.isConnected) return;
      document.removeEventListener('keydown', onKeydown);
      backdrop.classList.remove('is-open');
      document.body.classList.remove('modal-open');
      const remove = () => backdrop.remove();
      if (immediate) remove();
      else setTimeout(remove, 200);
      if (activeModal === ctx) activeModal = null;
      if (previouslyFocused && previouslyFocused.focus) previouslyFocused.focus();
      if (onClose) onClose();
    }

    backdrop.addEventListener('mousedown', (event) => {
      if (event.target === backdrop) close();
    });
    backdrop.querySelector('[data-modal-close]').addEventListener('click', () => close());
    document.addEventListener('keydown', onKeydown);

    document.body.appendChild(backdrop);
    document.body.classList.add('modal-open');
    requestAnimationFrame(() => backdrop.classList.add('is-open'));

    activeModal = ctx;
    if (onOpen) onOpen(ctx);
    // Focus the first form field, otherwise the close button.
    const firstField = $('input, select, textarea', bodyEl) || $('[data-modal-close]', backdrop);
    setTimeout(() => firstField.focus(), 50);
    return ctx;
  }

  /** Promise-free confirm dialog built on openModal. */
  function confirmDialog({ title, message, confirmLabel = 'Confirm', variant = 'primary', onConfirm }) {
    return openModal({
      title,
      size: 'sm',
      body: `<p>${escapeHtml(message)}</p>`,
      actions: [
        { label: 'Cancel', variant: 'ghost' },
        { label: confirmLabel, variant, onClick: onConfirm },
      ],
    });
  }

  /* ------------------------------------------------------------------
   * Record detail modal
   * ------------------------------------------------------------------ */

  /** HTML for a receipt preview (image thumbnail or PDF link). */
  function receiptPreview(receipt) {
    if (!receipt) return '<p class="muted">No receipt attached.</p>';
    const meta = `<span class="receipt-meta">${icon('file')} ${escapeHtml(receipt.name)} · ${formatBytes(receipt.size || 0)}</span>`;
    if (receipt.isImage && receipt.dataUrl) {
      return `<figure class="receipt-figure"><a href="${receipt.dataUrl}" target="_blank" rel="noopener" class="receipt-thumb-link" data-receipt-open><img src="${receipt.dataUrl}" alt="Receipt image: ${escapeHtml(receipt.name)}" class="receipt-thumb"></a><figcaption>${meta}</figcaption></figure>`;
    }
    return `<div class="receipt-pdf">${icon('file', 'icon--lg')}<div>${meta}${receipt.dataUrl ? '<button type="button" class="btn btn--secondary btn--sm" data-receipt-open>Open PDF</button>' : ''}</div></div>`;
  }

  /**
   * Show the full details for a request or expense.
   * @param {object} record
   * @param {{actions?: Array}} options  Extra footer buttons (e.g. Approve / Reject for managers).
   */
  function openRecordModal(record, { actions = [] } = {}) {
    const R = EP.requests;
    const owner = EP.storage.getUser(record.employeeId);
    const rows = R.detailRows(record)
      .map(([label, value]) => `<div class="dl-row"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value || '—')}</dd></div>`)
      .join('');

    const history = (record.history || [])
      .slice()
      .reverse()
      .map((h) => {
        const by = EP.storage.getUser(h.by);
        return `<li class="timeline-item timeline-item--${h.status.toLowerCase()}">
          <span class="timeline-dot" aria-hidden="true"></span>
          <div><p><strong>${escapeHtml(h.status)}</strong> · ${escapeHtml(by ? by.name : 'Unknown')}</p>
          <p class="muted small">${formatDateTime(h.at)}</p>
          ${h.note && h.note !== 'Submitted' ? `<p class="timeline-note">“${escapeHtml(h.note)}”</p>` : ''}</div></li>`;
      })
      .join('');

    const body = `
      <div class="record-head">
        <div>${typeChip(record.type)} <span class="record-id">${escapeHtml(record.id)}</span></div>
        ${statusBadge(record.status)}
      </div>
      <p class="record-summary">${escapeHtml(R.summaryOf(record))}</p>
      <dl class="meta-grid">
        <div><dt>Employee</dt><dd>${escapeHtml(owner ? owner.name : '—')}${owner ? `<span class="muted small"> · ${escapeHtml(owner.department)}</span>` : ''}</dd></div>
        <div><dt>Submitted</dt><dd>${formatDateTime(record.createdAt)}</dd></div>
        ${record.kind === 'request' ? `<div><dt>Priority</dt><dd>${priorityBadge(record.priority)}</dd></div>` : `<div><dt>Amount</dt><dd class="amount">${formatCurrency(record.amount)}</dd></div>`}
        <div><dt>Last updated</dt><dd>${formatDateTime(record.updatedAt)}</dd></div>
      </dl>
      <section class="detail-section"><h3>Details</h3><dl class="dl">${rows}</dl></section>
      ${record.comments ? `<section class="detail-section"><h3>Comments</h3><p class="prewrap">${escapeHtml(record.comments)}</p></section>` : ''}
      ${record.kind === 'expense' ? `<section class="detail-section"><h3>Receipt</h3>${receiptPreview(record.receipt)}</section>` : ''}
      ${record.reviewComment ? `<section class="detail-section"><h3>Reviewer comment</h3><p class="review-comment review-comment--${record.status.toLowerCase()}">${escapeHtml(record.reviewComment)}</p></section>` : ''}
      <section class="detail-section"><h3>History</h3><ol class="timeline">${history}</ol></section>`;

    return openModal({
      title: `${record.kind === 'expense' ? 'Expense claim' : 'Request'} ${record.id}`,
      body,
      size: 'lg',
      actions: [{ label: 'Close', variant: 'ghost' }, ...actions],
      onOpen: (ctx) => {
        // Browsers block navigating a tab to a data: URL, so open receipts as Blob URLs.
        $$('[data-receipt-open]', ctx.body).forEach((el) =>
          el.addEventListener('click', (event) => {
            event.preventDefault();
            openDataUrl(record.receipt.dataUrl);
          })
        );
      },
    });
  }

  /** Open a base64/URL-encoded data: URL in a new tab via a Blob URL. */
  function openDataUrl(dataUrl) {
    try {
      const [header, data] = dataUrl.split(',');
      const mime = header.slice(5).split(';')[0];
      const isBase64 = header.includes(';base64');
      const raw = isBase64 ? atob(data) : decodeURIComponent(data);
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i) & 0xff;
      const url = URL.createObjectURL(new Blob([isBase64 ? bytes : raw], { type: mime }));
      window.open(url, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      toast('Could not open this file.', { type: 'error' });
    }
  }

  /**
   * Live "n / max" counters for textareas declared with data-max="500".
   * The counter element is `[data-count-for="<textarea id>"]`.
   */
  function bindCharCounters(root = document) {
    $$('textarea[data-max]', root).forEach((textarea) => {
      const counter = $(`[data-count-for="${textarea.id}"]`, root);
      if (!counter) return;
      const max = Number(textarea.dataset.max);
      const update = () => {
        const len = textarea.value.length;
        counter.textContent = `${len} / ${max}`;
        counter.classList.toggle('is-over', len > max);
      };
      textarea.addEventListener('input', update);
      if (textarea.form) textarea.form.addEventListener('reset', () => setTimeout(update, 0));
      update();
    });
  }

  /** Put a submit button into a brief "working" state (gives feedback for the instant localStorage write). */
  function setBusy(button, busy, busyLabel = 'Saving…') {
    if (busy) {
      button.dataset.label = button.innerHTML;
      button.disabled = true;
      button.innerHTML = `<span class="spinner" aria-hidden="true"></span><span>${escapeHtml(busyLabel)}</span>`;
    } else if (button.dataset.label) {
      button.disabled = false;
      button.innerHTML = button.dataset.label;
    }
  }

  /** Read ?key=value from the current URL. */
  const queryParam = (key) => new URLSearchParams(window.location.search).get(key);

  EP.ui = {
    $,
    $$,
    escapeHtml,
    debounce,
    initials,
    parseDate,
    formatCurrency,
    formatCompactCurrency,
    formatDate,
    formatDateTime,
    formatBytes,
    timeAgo,
    icon,
    hydrateIcons,
    statusBadge,
    typeChip,
    priorityBadge,
    avatar,
    toast,
    openModal,
    confirmDialog,
    openRecordModal,
    bindCharCounters,
    setBusy,
    queryParam,
  };
})(window.EP);
