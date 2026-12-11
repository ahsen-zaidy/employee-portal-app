/**
 * pages/login.js — mock login / role switcher (index.html)
 *
 * There is no real authentication: picking a role and a demo user
 * stores `{ userId, role }` in localStorage (see EP.storage.setSession)
 * and redirects to that role's home page. Every other page reads the
 * session in layout.js and guards access by role.
 */
(function (EP) {
  'use strict';

  const { $, icon, escapeHtml } = EP.ui;

  EP.storage.ensureSeeded();

  const form = $('#login-form');
  const userSelect = form.elements.user;
  const preview = $('#user-preview');

  // Decorative icons declared in the HTML with data-icon.
  EP.ui.hydrateIcons();

  $('#feature-list').innerHTML = [
    ['monitor', 'Dynamic request forms for IT, travel & stationery'],
    ['receipt', 'Expense claims with receipt uploads'],
    ['bell', 'Instant notifications on every decision'],
    ['chart', 'Live dashboards and approval analytics'],
  ]
    .map(([name, text]) => `<li>${icon(name)}<span>${escapeHtml(text)}</span></li>`)
    .join('');

  /** Fill the user dropdown for the selected role, keeping the previous choice if possible. */
  function populateUsers() {
    const role = form.elements.role.value;
    const session = EP.storage.getSession();
    const users = EP.storage.getUsers().filter((u) => u.role === role);
    userSelect.innerHTML = users.map((u) => `<option value="${u.id}">${escapeHtml(u.name)} — ${escapeHtml(u.department)}</option>`).join('');
    if (session && users.some((u) => u.id === session.userId)) userSelect.value = session.userId;
    renderPreview();
  }

  function renderPreview() {
    const user = EP.storage.getUser(userSelect.value);
    if (!user) {
      preview.hidden = true;
      return;
    }
    const pending = user.role === 'employee' ? EP.requests.forEmployee(user.id).filter((r) => r.status === 'Pending').length : EP.requests.pending().length;
    const unread = EP.notifications.unreadCount(user.id);
    preview.hidden = false;
    preview.innerHTML = `
      ${EP.ui.avatar(user, 'lg')}
      <div>
        <p><strong>${escapeHtml(user.name)}</strong></p>
        <p class="muted small">${escapeHtml(user.title)} · ${pending} ${user.role === 'manager' ? 'awaiting review' : 'pending'} · ${unread} unread notification${unread === 1 ? '' : 's'}</p>
      </div>`;
  }

  function updateDataStatus() {
    const all = EP.requests.listAll();
    $('#data-status').textContent = `${all.length} records stored locally`;
  }

  form.addEventListener('change', (event) => {
    if (event.target.name === 'role') populateUsers();
    if (event.target.name === 'user') renderPreview();
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const { valid } = EP.validation.validateForm(form, { user: [{ rule: 'required', message: 'Please choose a user to sign in as.' }] });
    if (!valid) return;
    const user = EP.storage.getUser(userSelect.value);
    EP.storage.setSession(user);
    window.location.href = user.role === 'manager' ? 'approvals.html' : 'dashboard.html';
  });

  $('#reset-data').addEventListener('click', () => {
    EP.ui.confirmDialog({
      title: 'Reset demo data?',
      message: 'All requests, expense claims and notifications will be replaced with fresh sample data.',
      confirmLabel: 'Reset data',
      variant: 'danger',
      onConfirm: () => {
        EP.storage.resetData();
        populateUsers();
        updateDataStatus();
        EP.ui.toast('Demo data has been reset.');
      },
    });
  });

  // Pre-select the role of an existing session ("Switch user" lands here).
  const session = EP.storage.getSession();
  if (session) form.elements.role.value = session.role;
  populateUsers();
  updateDataStatus();
})(window.EP);
