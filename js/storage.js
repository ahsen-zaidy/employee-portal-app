/**
 * storage.js
 * ------------------------------------------------------------------
 * Persistence layer for the Employee Portal.
 *
 *  - Thin, safe wrappers around window.localStorage (JSON in / JSON out)
 *  - Collection helpers for users, requests, expenses and notifications
 *  - Mock "session" (which user/role is signed in)
 *  - A deterministic seed-data generator so the app is never empty
 *
 * Everything hangs off the global `EP` namespace (Employee Portal). Plain
 * <script> tags are used instead of ES modules on purpose: modules are
 * blocked by the browser when a page is opened straight from disk
 * (file://), and this app should work either way.
 */
window.EP = window.EP || {};

(function (EP) {
  'use strict';

  /** All keys are prefixed so the app never collides with other sites on localhost. */
  const KEYS = Object.freeze({
    users: 'ep_users',
    requests: 'ep_requests',
    expenses: 'ep_expenses',
    notifications: 'ep_notifications',
    counters: 'ep_counters',
    session: 'ep_session',
    seedVersion: 'ep_seed_version',
  });

  /** Bump this to force every browser to regenerate the demo data. */
  const SEED_VERSION = 2;

  const DAY = 24 * 60 * 60 * 1000;

  /** Raised when localStorage is full (usually because of large receipt files). */
  class StorageQuotaError extends Error {
    constructor() {
      super('Browser storage is full. Try a smaller receipt file, or reset the demo data from the user menu.');
      this.name = 'StorageQuotaError';
    }
  }

  /* ------------------------------------------------------------------
   * Low-level read / write
   * ------------------------------------------------------------------ */

  /**
   * Read and JSON-parse a key. Returns `fallback` when the key is missing
   * or the stored value is corrupt.
   */
  function read(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (err) {
      console.warn(`[storage] Could not parse "${key}", using fallback.`, err);
      return fallback;
    }
  }

  /**
   * JSON-serialise and store a value. Throws StorageQuotaError when the
   * browser's storage quota (~5 MB) is exceeded so callers can show a
   * friendly message.
   */
  function write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (err) {
      const isQuota =
        err &&
        (err.name === 'QuotaExceededError' ||
          err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
          err.code === 22 ||
          err.code === 1014);
      if (isQuota) throw new StorageQuotaError();
      throw err;
    }
  }

  /* ------------------------------------------------------------------
   * Collections
   * ------------------------------------------------------------------ */

  const getUsers = () => read(KEYS.users, []);
  const getUser = (id) => getUsers().find((u) => u.id === id) || null;

  const getRequests = () => read(KEYS.requests, []);
  const saveRequests = (list) => write(KEYS.requests, list);

  const getExpenses = () => read(KEYS.expenses, []);
  const saveExpenses = (list) => write(KEYS.expenses, list);

  const getNotifications = () => read(KEYS.notifications, []);
  const saveNotifications = (list) => write(KEYS.notifications, list);

  /**
   * Generate the next sequential, human-friendly id for a prefix,
   * e.g. nextId('REQ') -> "REQ-1047".
   */
  function nextId(prefix) {
    const counters = read(KEYS.counters, {});
    const next = (counters[prefix] || 1000) + 1;
    counters[prefix] = next;
    write(KEYS.counters, counters);
    return `${prefix}-${next}`;
  }

  /* ------------------------------------------------------------------
   * Mock session (no real authentication)
   * ------------------------------------------------------------------ */

  const getSession = () => read(KEYS.session, null);

  function setSession(user) {
    write(KEYS.session, { userId: user.id, role: user.role, signedInAt: new Date().toISOString() });
  }

  const clearSession = () => localStorage.removeItem(KEYS.session);

  /* ------------------------------------------------------------------
   * Seed / mock data
   * ------------------------------------------------------------------ */

  /** Seed only once per SEED_VERSION. Called by layout.js and login.js on load. */
  function ensureSeeded() {
    if (read(KEYS.seedVersion, null) !== SEED_VERSION || getUsers().length === 0) {
      seed();
    }
  }

  /** Wipe all portal data (but keep the signed-in user) and regenerate the demo data. */
  function resetData() {
    Object.entries(KEYS).forEach(([name, key]) => {
      if (name !== 'session') localStorage.removeItem(key);
    });
    seed();
  }

  const SEED_USERS = [
    { id: 'u-emp-1', name: 'Aisha Khan', role: 'employee', title: 'Software Engineer', department: 'Engineering' },
    { id: 'u-emp-2', name: 'Daniel Ortiz', role: 'employee', title: 'Account Executive', department: 'Sales' },
    { id: 'u-emp-3', name: 'Priya Nair', role: 'employee', title: 'Marketing Specialist', department: 'Marketing' },
    { id: 'u-emp-4', name: 'Liam Chen', role: 'employee', title: 'Financial Analyst', department: 'Finance' },
    { id: 'u-emp-5', name: 'Sofia Rossi', role: 'employee', title: 'Operations Coordinator', department: 'Operations' },
    { id: 'u-mgr-1', name: 'Morgan Blake', role: 'manager', title: 'Engineering Manager', department: 'Engineering' },
    { id: 'u-mgr-2', name: 'Jordan Ellis', role: 'manager', title: 'Head of Operations (Admin)', department: 'Operations' },
  ];

  /** Sample content the generator draws from. */
  const POOLS = {
    requestTypes: ['IT', 'IT', 'IT', 'Travel', 'Travel', 'Stationery', 'Stationery', 'Other'],
    priorities: ['Low', 'Medium', 'Medium', 'Medium', 'High'],
    itIssues: {
      Hardware: ['Laptop battery drains quickly', 'External monitor not detected', 'Keyboard keys unresponsive', 'Docking station flickers'],
      Software: ['Licence needed for design software', 'IDE crashes on startup', 'Upgrade to latest OS version', 'Spreadsheet add-in not loading'],
      'Access & Permissions': ['Access to finance shared drive', 'Admin rights for developer tools', 'VPN account for remote work', 'Access to CRM reports'],
      Network: ['Wi-Fi drops in meeting room 4B', 'Slow VPN connection from home', 'Cannot reach internal wiki'],
      Email: ['Mailbox nearly full', 'Shared calendar not syncing', 'New distribution list for team'],
    },
    urgencies: ['Low', 'Medium', 'High', 'Critical'],
    destinations: ['New York', 'London', 'Singapore', 'Dubai', 'Chicago', 'Berlin', 'Toronto', 'Sydney', 'Austin'],
    purposes: ['Client meeting', 'Industry conference', 'Team offsite', 'Vendor site visit', 'Training workshop', 'Quarterly business review'],
    travelModes: ['Flight', 'Flight', 'Train', 'Car'],
    stationery: ['Notebooks (A5)', 'Ballpoint pens (box of 12)', 'Sticky notes', 'Printer paper (ream)', 'Whiteboard markers', 'Desk organizer', 'Stapler', 'Highlighters (set of 6)'],
    locations: ['Floor 2 · Desk 2-08', 'Floor 3 · Desk 3-14', 'Floor 4 · Reception', 'Floor 1 · Mailroom'],
    otherRequests: [
      ['Ergonomic chair', 'Requesting an ergonomic chair following the workstation assessment carried out last month.'],
      ['Parking permit', 'I have started commuting by car on Tuesdays and Thursdays and need a staff parking permit.'],
      ['Replacement access badge', 'My access badge has stopped working at the north entrance and needs to be reissued.'],
      ['Standing desk converter', 'Requesting a standing desk converter to help with back pain, as recommended by my physio.'],
      ['Team lunch budget', 'Requesting a small budget for a team lunch to celebrate the end of the quarterly release.'],
    ],
    expenseCategories: {
      Travel: { range: [25, 480], vendors: ['Metro Cabs', 'City Rail', 'SkyPark Airport Parking', 'RideNow'], notes: ['Taxi to client site and back', 'Airport parking for conference trip', 'Train ticket to regional office'] },
      Meals: { range: [18, 160], vendors: ['Harbour Bistro', 'The Daily Grind', 'Sakura Sushi Bar', 'Green Fork'], notes: ['Lunch with prospective client', 'Team dinner during offsite', 'Working breakfast with vendor'] },
      Accommodation: { range: [140, 820], vendors: ['Grandview Hotel', 'Parkside Suites', 'Riverside Inn'], notes: ['Two nights for conference attendance', 'Hotel stay for client workshop'] },
      'Office Supplies': { range: [12, 140], vendors: ['OfficeHub', 'PaperWorks', 'DeskDepot'], notes: ['Printer toner for team area', 'Notebooks and pens for workshop'] },
      Software: { range: [10, 300], vendors: ['CloudTools Inc.', 'DevSuite', 'DesignPro'], notes: ['Monthly subscription for diagram tool', 'Annual licence for screen recorder'] },
      Training: { range: [90, 950], vendors: ['SkillUp Academy', 'TechConf 2026', 'LearnLab'], notes: ['Online certification course', 'Conference workshop ticket'] },
      Other: { range: [10, 120], vendors: ['Courier Express', 'PrintPoint'], notes: ['Courier for signed contracts', 'Printing of marketing brochures'] },
    },
    approveNotes: ['Approved — thanks for the detail.', 'Looks good, approved.', 'Approved within budget.', ''],
    rejectNotes: [
      'Please resubmit with an itemised receipt.',
      'Out of policy: exceeds the per-diem limit.',
      'Duplicate of an earlier request.',
      'Please route this through your department budget owner first.',
    ],
  };

  /** Small seeded PRNG (mulberry32) so every browser gets the same demo data. */
  function mulberry32(seedValue) {
    let a = seedValue;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** Local-time YYYY-MM-DD for a timestamp. */
  function toYmd(time) {
    const d = new Date(time);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  /** Build a small SVG "receipt" image so seeded expenses have a preview. */
  function receiptSvg(vendor, amount, dateStr) {
    const esc = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]);
    const lines = [100, 125, 150, 175]
      .map((y, i) => `<rect x="20" y="${y}" width="${120 - i * 18}" height="8" rx="2" fill="#e4e7ec"/><rect x="180" y="${y}" width="40" height="8" rx="2" fill="#e4e7ec"/>`)
      .join('');
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="320" viewBox="0 0 240 320">' +
      '<rect width="240" height="320" fill="#ffffff"/><rect x="0.5" y="0.5" width="239" height="319" fill="none" stroke="#d0d5dd"/>' +
      `<text x="120" y="42" font-family="Arial,sans-serif" font-size="16" font-weight="700" text-anchor="middle" fill="#101828">${esc(vendor)}</text>` +
      `<text x="120" y="64" font-family="Arial,sans-serif" font-size="11" text-anchor="middle" fill="#667085">${esc(dateStr)}</text>` +
      '<line x1="20" y1="82" x2="220" y2="82" stroke="#d0d5dd" stroke-dasharray="4 3"/>' +
      lines +
      '<line x1="20" y1="236" x2="220" y2="236" stroke="#d0d5dd" stroke-dasharray="4 3"/>' +
      '<text x="20" y="262" font-family="Arial,sans-serif" font-size="13" font-weight="700" fill="#101828">TOTAL</text>' +
      `<text x="220" y="262" font-family="Arial,sans-serif" font-size="13" font-weight="700" text-anchor="end" fill="#101828">$${amount.toFixed(2)}</text>` +
      '<text x="120" y="300" font-family="Arial,sans-serif" font-size="10" text-anchor="middle" fill="#98a2b3">Demo receipt</text>' +
      '</svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  /**
   * Generate ~6 months of realistic activity: requests and expense claims
   * for every employee, manager decisions, and the matching notifications.
   */
  function seed() {
    const rand = mulberry32(20261211);
    const pick = (arr) => arr[Math.floor(rand() * arr.length)];
    const between = (min, max) => min + rand() * (max - min);
    const int = (min, max) => Math.floor(between(min, max + 1));
    const iso = (t) => new Date(t).toISOString();
    const now = Date.now();

    const employees = SEED_USERS.filter((u) => u.role === 'employee');
    const managers = SEED_USERS.filter((u) => u.role === 'manager');

    /**
     * Random submission time in the last 180 days, weighted towards recent
     * activity. The first `recent` items of each list are forced into the
     * last few days so the approval queue always has work in it.
     */
    const randomCreatedAt = (i, recent) =>
      i < recent ? now - between(0.08, 5) * DAY : now - Math.pow(rand(), 1.35) * 180 * DAY - int(30, 600) * 60 * 1000;

    /** Decide a realistic status (older items are more likely to be resolved) and build its history. */
    function lifecycle(createdAt, ownerId) {
      const ageDays = (now - createdAt) / DAY;
      const r = rand();
      let status;
      if (ageDays < 5) status = r < 0.8 ? 'Pending' : r < 0.93 ? 'Approved' : 'Rejected';
      else if (ageDays < 12) status = r < 0.25 ? 'Pending' : r < 0.75 ? 'Approved' : r < 0.9 ? 'Rejected' : 'Completed';
      else status = r < 0.55 ? 'Approved' : r < 0.77 ? 'Rejected' : 'Completed';

      const history = [{ status: 'Pending', at: iso(createdAt), by: ownerId, note: 'Submitted' }];
      const result = { status, history, reviewedBy: null, reviewedAt: null, reviewComment: '' };

      if (status !== 'Pending') {
        const reviewer = pick(managers);
        const reviewAt = createdAt + Math.min(between(0.1, 3) * DAY, (now - createdAt) * 0.6);
        const decision = status === 'Rejected' ? 'Rejected' : 'Approved';
        const note = decision === 'Rejected' ? pick(POOLS.rejectNotes) : pick(POOLS.approveNotes);
        history.push({ status: decision, at: iso(reviewAt), by: reviewer.id, note });
        Object.assign(result, { reviewedBy: reviewer.id, reviewedAt: iso(reviewAt), reviewComment: note });

        if (status === 'Completed') {
          const doneAt = reviewAt + Math.min(between(1, 6) * DAY, (now - reviewAt) * 0.6);
          history.push({ status: 'Completed', at: iso(doneAt), by: reviewer.id, note: 'Marked as completed' });
        }
      }
      result.updatedAt = history[history.length - 1].at;
      return result;
    }

    /** Type-specific request details. */
    function requestDetails(type, createdAt) {
      switch (type) {
        case 'IT': {
          const category = pick(Object.keys(POOLS.itIssues));
          return {
            category,
            urgency: pick(POOLS.urgencies),
            issue: pick(POOLS.itIssues[category]),
            assetTag: rand() < 0.6 ? `LT-${int(1000, 9999)}` : '',
          };
        }
        case 'Travel': {
          const departure = createdAt + int(7, 30) * DAY;
          return {
            destination: pick(POOLS.destinations),
            purpose: pick(POOLS.purposes),
            mode: pick(POOLS.travelModes),
            departureDate: toYmd(departure),
            returnDate: toYmd(departure + int(1, 5) * DAY),
            estimatedCost: int(3, 30) * 50,
          };
        }
        case 'Stationery':
          return { item: pick(POOLS.stationery), quantity: int(1, 12), location: pick(POOLS.locations) };
        default: {
          const [subject, description] = pick(POOLS.otherRequests);
          return { subject, description };
        }
      }
    }

    // --- Requests -----------------------------------------------------
    const requests = Array.from({ length: 48 }, (_, i) => {
      const owner = employees[i % employees.length];
      const type = pick(POOLS.requestTypes);
      const createdAt = randomCreatedAt(i, 10);
      return {
        kind: 'request',
        type,
        employeeId: owner.id,
        priority: pick(POOLS.priorities),
        details: requestDetails(type, createdAt),
        comments: rand() < 0.35 ? 'Happy to provide more information if needed.' : '',
        createdAt: iso(createdAt),
        ...lifecycle(createdAt, owner.id),
      };
    });

    // --- Expenses -----------------------------------------------------
    const expenses = Array.from({ length: 36 }, (_, i) => {
      const owner = employees[(i * 2 + 1) % employees.length];
      const category = pick(Object.keys(POOLS.expenseCategories));
      const pool = POOLS.expenseCategories[category];
      const createdAt = randomCreatedAt(i, 5);
      const spentAt = createdAt - int(0, 10) * DAY;
      const amount = Math.round(between(pool.range[0], pool.range[1]) * 100) / 100;
      const vendor = pick(pool.vendors);
      const hasReceipt = rand() < 0.85;
      return {
        kind: 'expense',
        type: 'Expense',
        employeeId: owner.id,
        priority: null,
        category,
        amount,
        date: toYmd(spentAt),
        description: `${pick(pool.notes)} (${vendor}).`,
        receipt: hasReceipt
          ? { name: `receipt-${vendor.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.svg`, mime: 'image/svg+xml', size: 1800, isImage: true, dataUrl: receiptSvg(vendor, amount, toYmd(spentAt)) }
          : null,
        createdAt: iso(createdAt),
        ...lifecycle(createdAt, owner.id),
      };
    });

    // Chronological ids read naturally (REQ-1001 is the oldest).
    const byDate = (a, b) => a.createdAt.localeCompare(b.createdAt);
    requests.sort(byDate).forEach((r, i) => (r.id = `REQ-${1001 + i}`));
    expenses.sort(byDate).forEach((e, i) => (e.id = `EXP-${1001 + i}`));

    // --- Notifications ------------------------------------------------
    const nameOf = (id) => SEED_USERS.find((u) => u.id === id).name;
    const notifications = [];
    let noteSeq = 0;
    const messages = EP.notifications.messages; // defined in notifications.js
    const addNote = (userId, record, tone, at, message, comment) => {
      notifications.push({
        id: `N-${++noteSeq}`,
        userId,
        recordId: record.id,
        tone,
        message,
        comment: comment || '',
        createdAt: at,
        read: now - new Date(at).getTime() > 6 * DAY,
      });
    };

    [...requests, ...expenses].forEach((record) => {
      // One notification to the owner for every manager decision.
      record.history.slice(1).forEach((h) => {
        addNote(record.employeeId, record, h.status.toLowerCase(), h.at, messages.statusChange(record, h.status, nameOf(h.by)), h.note);
      });
      // Managers are told about everything still waiting for review.
      if (record.status === 'Pending') {
        const msg = messages.submitted(record, nameOf(record.employeeId));
        managers.forEach((m) => addNote(m.id, record, 'submitted', record.createdAt, msg));
      }
    });

    write(KEYS.users, SEED_USERS);
    write(KEYS.requests, requests);
    write(KEYS.expenses, expenses);
    write(KEYS.notifications, notifications);
    write(KEYS.counters, { REQ: 1000 + requests.length, EXP: 1000 + expenses.length, N: notifications.length });
    write(KEYS.seedVersion, SEED_VERSION);
  }

  EP.storage = {
    KEYS,
    StorageQuotaError,
    read,
    write,
    getUsers,
    getUser,
    getRequests,
    saveRequests,
    getExpenses,
    saveExpenses,
    getNotifications,
    saveNotifications,
    nextId,
    getSession,
    setSession,
    clearSession,
    ensureSeeded,
    resetData,
    toYmd,
  };
})(window.EP);
