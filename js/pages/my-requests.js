/**
 * pages/my-requests.js — the employee's own requests & expenses (my-requests.html)
 *
 * Supports deep links:
 *   ?id=REQ-1042        open that record's detail modal (used by notifications)
 *   ?status=Pending     pre-filter by status
 *   ?type=Expense       pre-filter by type
 */
(function (EP) {
  'use strict';

  const { $ } = EP.ui;

  EP.app.onReady((user) => {
    const form = $('#filters');
    EP.RecordTable.populateFilters(form);

    EP.RecordTable.create({
      form,
      root: $('#records'),
      countEl: $('#results-count'),
      columns: ['id', 'type', 'summary', 'createdAt', 'amount', 'status', 'actions'],
      getRecords: () => EP.requests.forEmployee(user.id),
      onOpen: (record) => EP.ui.openRecordModal(record),
    });

    // Opened from a notification or the dashboard: show that record.
    const id = EP.ui.queryParam('id');
    if (id) {
      const record = EP.requests.getById(id);
      if (record && record.employeeId === user.id) EP.ui.openRecordModal(record);
      else EP.ui.toast(`Record ${id} was not found.`, { type: 'error' });
    }
  });
})(window.EP);
