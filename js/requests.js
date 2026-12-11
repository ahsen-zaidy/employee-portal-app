/**
 * requests.js
 * ------------------------------------------------------------------
 * Domain logic for requests and expense claims:
 *  - Constants (types, statuses, priorities, expense categories)
 *  - Create / read operations
 *  - Status workflow: Pending -> Approved | Rejected, Approved -> Completed
 *    (every transition is recorded in `history` and notifies the owner)
 *  - Search / filter / sort helpers shared by the list pages
 *  - Summary statistics for dashboards
 *
 * Record shapes (both live in localStorage):
 *
 *   Request  { id:'REQ-1001', kind:'request', type:'IT'|'Travel'|'Stationery'|'Other',
 *              employeeId, priority, details:{…type specific…}, comments,
 *              status, createdAt, updatedAt, reviewedBy, reviewedAt, reviewComment, history[] }
 *
 *   Expense  { id:'EXP-1001', kind:'expense', type:'Expense', employeeId, category,
 *              amount, date:'YYYY-MM-DD', description, receipt:{name,mime,size,isImage,dataUrl}|null,
 *              status, createdAt, updatedAt, reviewedBy, reviewedAt, reviewComment, history[] }
 */
window.EP = window.EP || {};

(function (EP) {
  'use strict';

  const DATA_CHANGED = 'ep:data-changed';

  const REQUEST_TYPES = Object.freeze({ IT: 'IT Support', Travel: 'Travel', Stationery: 'Stationery', Other: 'Other' });
  const TYPE_LABELS = Object.freeze({ ...REQUEST_TYPES, Expense: 'Expense' });
  const STATUSES = Object.freeze(['Pending', 'Approved', 'Rejected', 'Completed']);
  const PRIORITIES = Object.freeze(['Low', 'Medium', 'High']);
  const EXPENSE_CATEGORIES = Object.freeze(['Travel', 'Meals', 'Accommodation', 'Office Supplies', 'Software', 'Training', 'Other']);

  /** Allowed status transitions. */
  const TRANSITIONS = Object.freeze({ Pending: ['Approved', 'Rejected'], Approved: ['Completed'] });

  const broadcast = () => document.dispatchEvent(new CustomEvent(DATA_CHANGED));

  /* ------------------------------------------------------------------
   * Read
   * ------------------------------------------------------------------ */

  const listRequests = () => EP.storage.getRequests();
  const listExpenses = () => EP.storage.getExpenses();

  /** Requests and expenses together, newest first. */
  const listAll = () => [...listRequests(), ...listExpenses()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const forEmployee = (employeeId) => listAll().filter((r) => r.employeeId === employeeId);
  const pending = () => listAll().filter((r) => r.status === 'Pending');
  const getById = (id) => listAll().find((r) => r.id === id) || null;

  /* ------------------------------------------------------------------
   * Presentation helpers
   * ------------------------------------------------------------------ */

  /** One-line, human-readable summary of a record. */
  function summaryOf(record) {
    const d = record.details || {};
    switch (record.type) {
      case 'IT':
        return `${d.category}: ${d.issue}`;
      case 'Travel':
        return `Trip to ${d.destination} — ${d.purpose}`;
      case 'Stationery':
        return `${d.quantity} × ${d.item}`;
      case 'Other':
        return d.subject;
      case 'Expense':
        return `${record.category} — ${record.description}`;
      default:
        return record.id;
    }
  }

  /** [label, value] pairs describing the type-specific fields. */
  function detailRows(record) {
    const d = record.details || {};
    const { formatDate, formatCurrency } = EP.ui;
    switch (record.type) {
      case 'IT':
        return [['Issue category', d.category], ['Urgency', d.urgency], ['Issue summary', d.issue], ['Asset tag', d.assetTag]];
      case 'Travel':
        return [
          ['Destination', d.destination],
          ['Purpose', d.purpose],
          ['Travel mode', d.mode],
          ['Departure', formatDate(d.departureDate)],
          ['Return', formatDate(d.returnDate)],
          ['Estimated cost', d.estimatedCost ? formatCurrency(d.estimatedCost) : ''],
        ];
      case 'Stationery':
        return [['Item', d.item], ['Quantity', String(d.quantity)], ['Delivery location', d.location]];
      case 'Other':
        return [['Subject', d.subject], ['Description', d.description]];
      case 'Expense':
        return [['Category', record.category], ['Amount', formatCurrency(record.amount)], ['Expense date', formatDate(record.date)], ['Description', record.description]];
      default:
        return [];
    }
  }

  /* ------------------------------------------------------------------
   * Create
   * ------------------------------------------------------------------ */

  function baseRecord(user, prefix) {
    const now = new Date().toISOString();
    return {
      id: EP.storage.nextId(prefix),
      employeeId: user.id,
      status: 'Pending',
      createdAt: now,
      updatedAt: now,
      reviewedBy: null,
      reviewedAt: null,
      reviewComment: '',
      history: [{ status: 'Pending', at: now, by: user.id, note: 'Submitted' }],
    };
  }

  /**
   * Create a request for `user`.
   * @param {object} user
   * @param {{type:string, priority:string, details:object, comments:string}} data
   */
  function createRequest(user, { type, priority, details, comments }) {
    if (!REQUEST_TYPES[type]) throw new Error(`Unknown request type "${type}"`);
    const record = { ...baseRecord(user, 'REQ'), kind: 'request', type, priority, details, comments: comments || '' };
    const list = listRequests();
    list.push(record);
    EP.storage.saveRequests(list);
    EP.notifications.notifyManagers({ message: EP.notifications.messages.submitted(record, user.name), recordId: record.id, tone: 'submitted' });
    broadcast();
    return record;
  }

  /**
   * Create an expense claim for `user`.
   * @param {object} user
   * @param {{category:string, amount:number, date:string, description:string, receipt:object|null}} data
   */
  function createExpense(user, { category, amount, date, description, receipt }) {
    const record = {
      ...baseRecord(user, 'EXP'),
      kind: 'expense',
      type: 'Expense',
      priority: null,
      category,
      amount: Math.round(Number(amount) * 100) / 100,
      date,
      description,
      receipt: receipt || null,
    };
    const list = listExpenses();
    list.push(record);
    EP.storage.saveExpenses(list);
    EP.notifications.notifyManagers({ message: EP.notifications.messages.submitted(record, user.name), recordId: record.id, tone: 'submitted' });
    broadcast();
    return record;
  }

  /* ------------------------------------------------------------------
   * Status workflow
   * ------------------------------------------------------------------ */

  const canTransition = (record, status) => (TRANSITIONS[record.status] || []).includes(status);

  /**
   * Move a record to a new status (manager action) and notify its owner.
   * @param {string} id
   * @param {'Approved'|'Rejected'|'Completed'} status
   * @param {object} actor   the manager performing the action
   * @param {string} [comment]  required when rejecting
   * @returns {object} the updated record
   */
  function updateStatus(id, status, actor, comment = '') {
    const isExpense = id.startsWith('EXP-');
    const list = isExpense ? listExpenses() : listRequests();
    const record = list.find((r) => r.id === id);
    if (!record) throw new Error(`Record ${id} was not found.`);
    if (!canTransition(record, status)) throw new Error(`${id} is ${record.status} and cannot be marked ${status}.`);
    const note = String(comment || '').trim();
    if (status === 'Rejected' && !note) throw new Error('A comment is required when rejecting.');

    const now = new Date().toISOString();
    record.status = status;
    record.updatedAt = now;
    if (status !== 'Completed') {
      record.reviewedBy = actor.id;
      record.reviewedAt = now;
      record.reviewComment = note;
    }
    record.history.push({ status, at: now, by: actor.id, note: note || (status === 'Completed' ? 'Marked as completed' : '') });

    if (isExpense) EP.storage.saveExpenses(list);
    else EP.storage.saveRequests(list);

    EP.notifications.add(record.employeeId, {
      message: EP.notifications.messages.statusChange(record, status, actor.name),
      recordId: record.id,
      tone: status.toLowerCase(),
      comment: note,
    });
    broadcast();
    return record;
  }

  /* ------------------------------------------------------------------
   * Search / filter / sort
   * ------------------------------------------------------------------ */

  /** Local calendar date (YYYY-MM-DD) a record was submitted. */
  const submittedYmd = (record) => EP.storage.toYmd(new Date(record.createdAt).getTime());

  /**
   * Filter records.
   * @param {object[]} records
   * @param {{q?:string, type?:string, status?:string, employeeId?:string, from?:string, to?:string}} f
   */
  function filterRecords(records, f = {}) {
    const q = (f.q || '').trim().toLowerCase();
    const users = EP.storage.getUsers();
    const nameOf = (id) => (users.find((u) => u.id === id) || {}).name || '';

    return records.filter((r) => {
      if (f.type && r.type !== f.type) return false;
      if (f.status && r.status !== f.status) return false;
      if (f.employeeId && r.employeeId !== f.employeeId) return false;
      const day = submittedYmd(r);
      if (f.from && day < f.from) return false;
      if (f.to && day > f.to) return false;
      if (q) {
        const haystack = [r.id, summaryOf(r), TYPE_LABELS[r.type], r.status, nameOf(r.employeeId), r.comments, r.reviewComment, r.priority, r.kind === 'expense' ? String(r.amount) : '']
          .concat(detailRows(r).map(([, v]) => v))
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }

  /** Sort a copy of `records` by key ('createdAt' | 'id' | 'type' | 'status' | 'employee' | 'amount' | 'summary'). */
  function sortRecords(records, key = 'createdAt', direction = 'desc') {
    const users = EP.storage.getUsers();
    const nameOf = (id) => (users.find((u) => u.id === id) || {}).name || '';
    const value = (r) => {
      switch (key) {
        case 'amount':
          return r.kind === 'expense' ? r.amount : -1;
        case 'employee':
          return nameOf(r.employeeId);
        case 'type':
          return TYPE_LABELS[r.type];
        case 'summary':
          return summaryOf(r).toLowerCase();
        case 'id':
          return Number(r.id.split('-')[1]) + (r.kind === 'expense' ? 0.5 : 0);
        default:
          return r[key];
      }
    };
    const dir = direction === 'asc' ? 1 : -1;
    return records.slice().sort((a, b) => {
      const va = value(a);
      const vb = value(b);
      if (va === vb) return b.createdAt.localeCompare(a.createdAt);
      return (typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb))) * dir;
    });
  }

  /* ------------------------------------------------------------------
   * Statistics
   * ------------------------------------------------------------------ */

  /** Counts by status plus expense totals for a set of records. */
  function stats(records) {
    const out = { total: records.length, Pending: 0, Approved: 0, Rejected: 0, Completed: 0, requests: 0, expenses: 0, expenseTotal: 0, approvedExpenseTotal: 0 };
    records.forEach((r) => {
      out[r.status] += 1;
      if (r.kind === 'expense') {
        out.expenses += 1;
        out.expenseTotal += r.amount;
        if (r.status === 'Approved' || r.status === 'Completed') out.approvedExpenseTotal += r.amount;
      } else {
        out.requests += 1;
      }
    });
    return out;
  }

  EP.requests = {
    DATA_CHANGED,
    REQUEST_TYPES,
    TYPE_LABELS,
    STATUSES,
    PRIORITIES,
    EXPENSE_CATEGORIES,
    listRequests,
    listExpenses,
    listAll,
    forEmployee,
    pending,
    getById,
    summaryOf,
    detailRows,
    createRequest,
    createExpense,
    canTransition,
    updateStatus,
    filterRecords,
    sortRecords,
    stats,
    submittedYmd,
  };
})(window.EP);
