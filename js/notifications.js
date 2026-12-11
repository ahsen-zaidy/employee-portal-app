/**
 * notifications.js
 * ------------------------------------------------------------------
 * In-app notifications:
 *  - Message templates (used by requests.js and by the seed generator)
 *  - CRUD over the `ep_notifications` collection
 *  - The bell icon + badge + dropdown rendered in the top bar
 *
 * Changes broadcast a `ep:notifications-changed` DOM event, and the
 * browser's `storage` event keeps other open tabs in sync, so a manager
 * approving a request in one tab updates the employee's bell in another.
 */
window.EP = window.EP || {};

(function (EP) {
  'use strict';

  const CHANGED = 'ep:notifications-changed';
  const MAX_SHOWN = 20;

  /* ------------------------------------------------------------------
   * Message templates
   * ------------------------------------------------------------------ */

  const messages = {
    /** e.g. "Your Travel request REQ-1042 was approved by Morgan Blake." */
    statusChange(record, status, actorName) {
      const verb = { Approved: 'approved', Rejected: 'rejected', Completed: 'marked as completed' }[status] || status.toLowerCase();
      const subject =
        record.kind === 'expense'
          ? `${record.category} expense claim ${record.id} (${EP.ui.formatCurrency(record.amount)})`
          : `${EP.requests.TYPE_LABELS[record.type]} request ${record.id}`;
      return `Your ${subject} was ${verb} by ${actorName}.`;
    },
    /** e.g. "Aisha Khan submitted a new IT Support request (REQ-1043)." */
    submitted(record, employeeName) {
      return record.kind === 'expense'
        ? `${employeeName} submitted a ${EP.ui.formatCurrency(record.amount)} ${record.category} expense claim (${record.id}).`
        : `${employeeName} submitted a new ${EP.requests.TYPE_LABELS[record.type]} request (${record.id}).`;
    },
  };

  /* ------------------------------------------------------------------
   * Data
   * ------------------------------------------------------------------ */

  const broadcast = () => document.dispatchEvent(new CustomEvent(CHANGED));

  /** Notifications for one user, newest first. */
  const forUser = (userId) =>
    EP.storage
      .getNotifications()
      .filter((n) => n.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const unreadCount = (userId) => forUser(userId).filter((n) => !n.read).length;

  /** Create a notification for one user. */
  function add(userId, { message, recordId, tone, comment = '' }) {
    const list = EP.storage.getNotifications();
    const note = { id: EP.storage.nextId('N'), userId, recordId, tone, message, comment, createdAt: new Date().toISOString(), read: false };
    list.push(note);
    EP.storage.saveNotifications(list);
    broadcast();
    return note;
  }

  /** Create the same notification for every manager. */
  function notifyManagers(payload) {
    EP.storage
      .getUsers()
      .filter((u) => u.role === 'manager')
      .forEach((m) => add(m.id, payload));
  }

  function markRead(id) {
    const list = EP.storage.getNotifications();
    const note = list.find((n) => n.id === id);
    if (note && !note.read) {
      note.read = true;
      EP.storage.saveNotifications(list);
      broadcast();
    }
  }

  function markAllRead(userId) {
    const list = EP.storage.getNotifications();
    list.forEach((n) => {
      if (n.userId === userId) n.read = true;
    });
    EP.storage.saveNotifications(list);
    broadcast();
  }

  /* ------------------------------------------------------------------
   * Bell + dropdown UI
   * ------------------------------------------------------------------ */

  const TONE_ICONS = { approved: 'checkCircle', rejected: 'xCircle', completed: 'check', submitted: 'inbox' };

  /**
   * Render the notification bell into `container` for `user`.
   * Clicking a notification marks it read and opens the related record.
   */
  function mountBell(container, user) {
    const { icon, escapeHtml, timeAgo } = EP.ui;
    const targetPage = user.role === 'manager' ? 'all-requests.html' : 'my-requests.html';

    container.classList.add('notif');
    container.innerHTML = `
      <button type="button" class="icon-btn notif-toggle" aria-haspopup="true" aria-expanded="false" aria-controls="notif-panel">
        ${icon('bell')}
        <span class="notif-count" hidden></span>
        <span class="sr-only notif-sr-label">Notifications</span>
      </button>
      <div class="dropdown notif-panel" id="notif-panel" role="region" aria-label="Notifications" hidden>
        <div class="dropdown-header">
          <h2 class="dropdown-title">Notifications</h2>
          <button type="button" class="link-btn notif-mark-all">Mark all as read</button>
        </div>
        <ul class="notif-list" role="list"></ul>
        <a class="dropdown-footer" href="${targetPage}">View all ${user.role === 'manager' ? 'requests' : 'my requests'}</a>
      </div>`;

    const toggle = container.querySelector('.notif-toggle');
    const panel = container.querySelector('.notif-panel');
    const countEl = container.querySelector('.notif-count');
    const srLabel = container.querySelector('.notif-sr-label');
    const listEl = container.querySelector('.notif-list');

    function render() {
      const items = forUser(user.id);
      const unread = items.filter((n) => !n.read).length;

      countEl.hidden = unread === 0;
      countEl.textContent = unread > 99 ? '99+' : String(unread);
      srLabel.textContent = unread ? `Notifications, ${unread} unread` : 'Notifications';
      container.querySelector('.notif-mark-all').disabled = unread === 0;

      listEl.innerHTML = items.length
        ? items
            .slice(0, MAX_SHOWN)
            .map(
              (n) => `
          <li>
            <a class="notif-item ${n.read ? '' : 'is-unread'}" href="${targetPage}?id=${encodeURIComponent(n.recordId)}" data-id="${n.id}">
              <span class="notif-icon notif-icon--${n.tone}">${icon(TONE_ICONS[n.tone] || 'info')}</span>
              <span class="notif-text">
                <span class="notif-message">${escapeHtml(n.message)}</span>
                ${n.comment && n.tone !== 'submitted' && n.comment !== 'Marked as completed' ? `<span class="notif-comment">“${escapeHtml(n.comment)}”</span>` : ''}
                <span class="notif-time">${timeAgo(n.createdAt)}</span>
              </span>
              ${n.read ? '' : '<span class="notif-dot" aria-label="Unread"></span>'}
            </a>
          </li>`
            )
            .join('')
        : `<li class="notif-empty">${icon('bell', 'icon--lg')}<p>You're all caught up.</p></li>`;
    }

    function setOpen(open) {
      panel.hidden = !open;
      toggle.setAttribute('aria-expanded', String(open));
      container.classList.toggle('is-open', open);
      if (open) render();
    }

    toggle.addEventListener('click', (event) => {
      event.stopPropagation();
      setOpen(panel.hidden);
    });
    container.querySelector('.notif-mark-all').addEventListener('click', () => markAllRead(user.id));
    listEl.addEventListener('click', (event) => {
      const item = event.target.closest('.notif-item');
      if (item) markRead(item.dataset.id); // then let the link navigate
    });
    document.addEventListener('click', (event) => {
      if (!container.contains(event.target)) setOpen(false);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !panel.hidden) {
        setOpen(false);
        toggle.focus();
      }
    });

    document.addEventListener(CHANGED, render);
    window.addEventListener('storage', (event) => {
      if (event.key === EP.storage.KEYS.notifications) render();
    });
    render();
  }

  EP.notifications = { messages, forUser, unreadCount, add, notifyManagers, markRead, markAllRead, mountBell, CHANGED };
})(window.EP);
