/**
 * layout.js
 * ------------------------------------------------------------------
 * The application shell shared by every signed-in page:
 *  - Route guard: each page declares <body data-role="employee|manager">.
 *    Visitors without a session go to the login page; users with the
 *    wrong role are sent to their own home page.
 *  - Sidebar navigation (role specific, highlights the current page)
 *  - Top bar: mobile menu button, page title, notification bell, user menu
 *  - EP.app.onReady(fn): page scripts run only once the user is authorised
 *
 * This script must be loaded after storage, ui, notifications and
 * requests, and before the page script.
 */
window.EP = window.EP || {};

(function (EP) {
  'use strict';

  const { icon, escapeHtml } = EP.ui;

  const NAV = {
    employee: {
      label: 'Employee',
      items: [
        { page: 'dashboard', href: 'dashboard.html', label: 'Dashboard', icon: 'grid' },
        { page: 'new-request', href: 'new-request.html', label: 'New Request', icon: 'plus' },
        { page: 'expenses', href: 'expenses.html', label: 'Submit Expense', icon: 'receipt' },
        { page: 'my-requests', href: 'my-requests.html', label: 'My Requests', icon: 'list' },
      ],
    },
    manager: {
      label: 'Manager',
      items: [
        { page: 'approvals', href: 'approvals.html', label: 'Approval Queue', icon: 'inbox', badge: 'pending' },
        { page: 'all-requests', href: 'all-requests.html', label: 'All Requests', icon: 'layers' },
        { page: 'analytics', href: 'analytics.html', label: 'Analytics', icon: 'chart' },
      ],
    },
  };

  const HOME = { employee: 'dashboard.html', manager: 'approvals.html' };

  /* ------------------------------------------------------------------
   * Route guard — runs immediately, before anything renders
   * ------------------------------------------------------------------ */

  EP.storage.ensureSeeded();

  const body = document.body;
  const requiredRole = body.dataset.role;
  const session = EP.storage.getSession();
  const user = session ? EP.storage.getUser(session.userId) : null;
  let authorised = false;

  if (requiredRole) {
    if (!user) window.location.replace('index.html');
    else if (user.role !== requiredRole) window.location.replace(HOME[user.role]);
    else authorised = true;
  }

  EP.currentUser = authorised ? user : null;

  /* ------------------------------------------------------------------
   * Shell rendering
   * ------------------------------------------------------------------ */

  function renderSidebar(sidebar) {
    const nav = NAV[user.role];
    const current = body.dataset.page;
    sidebar.innerHTML = `
      <div class="sidebar-brand">
        <span class="brand-mark" aria-hidden="true">EP</span>
        <span class="brand-text"><span class="brand-name">Employee Portal</span><span class="brand-sub">${escapeHtml(nav.label)} workspace</span></span>
        <button type="button" class="icon-btn sidebar-close" aria-label="Close navigation">${icon('x')}</button>
      </div>
      <nav class="sidebar-nav" aria-label="Main">
        <p class="nav-section-label">${escapeHtml(nav.label)}</p>
        <ul role="list">
          ${nav.items
            .map(
              (item) => `
            <li>
              <a class="nav-link ${item.page === current ? 'is-active' : ''}" href="${item.href}" ${item.page === current ? 'aria-current="page"' : ''}>
                ${icon(item.icon)}<span>${escapeHtml(item.label)}</span>
                ${item.badge ? '<span class="nav-badge" data-nav-badge hidden></span>' : ''}
              </a>
            </li>`
            )
            .join('')}
        </ul>
      </nav>
      <div class="sidebar-footer">
        ${EP.ui.avatar(user)}
        <div class="sidebar-user">
          <p class="sidebar-user-name">${escapeHtml(user.name)}</p>
          <p class="sidebar-user-role">${escapeHtml(user.title)}</p>
        </div>
      </div>`;
    updatePendingBadge();
  }

  /** Approval-queue count in the manager sidebar. */
  function updatePendingBadge() {
    const badge = document.querySelector('[data-nav-badge]');
    if (!badge) return;
    const count = EP.requests.pending().length;
    badge.hidden = count === 0;
    badge.textContent = String(count);
    badge.setAttribute('aria-label', `${count} pending`);
  }

  function renderTopbar(topbar) {
    const title = body.dataset.title || document.title.split('·')[0].trim();
    topbar.innerHTML = `
      <button type="button" class="icon-btn topbar-menu" aria-label="Open navigation" aria-controls="sidebar" aria-expanded="false">${icon('menu')}</button>
      <div class="topbar-title">
        <span class="topbar-crumb">${escapeHtml(NAV[user.role].label)}</span>
        <span class="topbar-sep" aria-hidden="true">/</span>
        <span class="topbar-page">${escapeHtml(title)}</span>
      </div>
      <div class="topbar-actions">
        <div data-notifications></div>
        <div class="user-menu">
          <button type="button" class="user-menu-toggle" aria-haspopup="true" aria-expanded="false" aria-controls="user-menu-panel">
            ${EP.ui.avatar(user, 'sm')}
            <span class="user-menu-name">${escapeHtml(user.name)}</span>
            <span class="role-pill role-pill--${user.role}">${escapeHtml(NAV[user.role].label)}</span>
            ${icon('chevronDown', 'user-menu-caret')}
          </button>
          <div class="dropdown user-menu-panel" id="user-menu-panel" hidden>
            <div class="dropdown-header dropdown-header--user">
              ${EP.ui.avatar(user)}
              <div><p class="dropdown-user-name">${escapeHtml(user.name)}</p><p class="muted small">${escapeHtml(user.title)} · ${escapeHtml(user.department)}</p></div>
            </div>
            <ul class="menu-list" role="list">
              <li><a class="menu-item" href="index.html" data-action="switch">${icon('users')}<span>Switch user / role</span></a></li>
              <li><button type="button" class="menu-item" data-action="reset">${icon('refresh')}<span>Reset demo data</span></button></li>
              <li><button type="button" class="menu-item menu-item--danger" data-action="signout">${icon('logout')}<span>Sign out</span></button></li>
            </ul>
          </div>
        </div>
      </div>`;

    EP.notifications.mountBell(topbar.querySelector('[data-notifications]'), user);
    wireUserMenu(topbar.querySelector('.user-menu'));
  }

  function wireUserMenu(menu) {
    const toggle = menu.querySelector('.user-menu-toggle');
    const panel = menu.querySelector('.user-menu-panel');
    const setOpen = (open) => {
      panel.hidden = !open;
      toggle.setAttribute('aria-expanded', String(open));
      menu.classList.toggle('is-open', open);
    };
    toggle.addEventListener('click', (event) => {
      event.stopPropagation();
      setOpen(panel.hidden);
    });
    document.addEventListener('click', (event) => {
      if (!menu.contains(event.target)) setOpen(false);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !panel.hidden) {
        setOpen(false);
        toggle.focus();
      }
    });

    panel.addEventListener('click', (event) => {
      const action = event.target.closest('[data-action]');
      if (!action) return;
      setOpen(false);
      if (action.dataset.action === 'signout') {
        signOut();
      } else if (action.dataset.action === 'reset') {
        EP.ui.confirmDialog({
          title: 'Reset demo data?',
          message: 'All requests, expense claims and notifications — including anything you created — will be replaced with fresh sample data.',
          confirmLabel: 'Reset data',
          variant: 'danger',
          onConfirm: () => {
            EP.storage.resetData();
            window.location.reload();
          },
        });
      }
    });
  }

  /** Mobile off-canvas sidebar. */
  function wireMobileNav() {
    const toggle = document.querySelector('.topbar-menu');
    const sidebar = document.getElementById('sidebar');
    const backdrop = document.getElementById('sidebar-backdrop');
    const setOpen = (open) => {
      body.classList.toggle('sidebar-open', open);
      toggle.setAttribute('aria-expanded', String(open));
      if (backdrop) backdrop.hidden = !open;
      if (open) sidebar.querySelector('.nav-link')?.focus();
    };
    toggle.addEventListener('click', () => setOpen(true));
    sidebar.querySelector('.sidebar-close').addEventListener('click', () => {
      setOpen(false);
      toggle.focus();
    });
    if (backdrop) backdrop.addEventListener('click', () => setOpen(false));
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && body.classList.contains('sidebar-open')) setOpen(false);
    });
  }

  function signOut() {
    EP.storage.clearSession();
    window.location.href = 'index.html';
  }

  if (authorised) {
    renderSidebar(document.getElementById('sidebar'));
    renderTopbar(document.getElementById('topbar'));
    wireMobileNav();
    EP.ui.hydrateIcons();
    document.addEventListener(EP.requests.DATA_CHANGED, updatePendingBadge);
    window.addEventListener('storage', (event) => {
      if (event.key === EP.storage.KEYS.requests || event.key === EP.storage.KEYS.expenses) updatePendingBadge();
    });
    body.classList.add('is-ready');
  }

  /* ------------------------------------------------------------------
   * Public API
   * ------------------------------------------------------------------ */

  EP.app = {
    HOME,
    /** Run page code only when the signed-in user may view this page. */
    onReady(fn) {
      if (!authorised) return;
      try {
        fn(EP.currentUser);
      } catch (err) {
        console.error(err && err.stack ? err.stack : err);
        EP.ui.toast(err.message || 'Something went wrong while loading this page.', { type: 'error', title: 'Error' });
      }
    },
    signOut,
  };
})(window.EP);
