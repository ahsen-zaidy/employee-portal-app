/**
 * pages/all-requests.js — full history across all employees (all-requests.html)
 *
 * Same search / filter / sort table as "My Requests" plus an employee
 * filter, manager actions in the detail modal (approve, reject, mark
 * completed) and CSV export of the current filtered view.
 */
(function (EP) {
  'use strict';

  const { $, formatCurrency } = EP.ui;

  /** Quote a value for CSV. */
  const csvCell = (value) => {
    const s = String(value ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  function exportCsv(records) {
    const header = ['ID', 'Kind', 'Type', 'Employee', 'Department', 'Summary', 'Submitted', 'Amount (USD)', 'Priority', 'Status', 'Reviewed by', 'Reviewed at', 'Reviewer comment'];
    const rows = records.map((r) => {
      const owner = EP.storage.getUser(r.employeeId) || {};
      const reviewer = r.reviewedBy ? EP.storage.getUser(r.reviewedBy) || {} : {};
      return [
        r.id,
        r.kind,
        EP.requests.TYPE_LABELS[r.type],
        owner.name,
        owner.department,
        EP.requests.summaryOf(r),
        r.createdAt,
        r.kind === 'expense' ? r.amount.toFixed(2) : '',
        r.priority || '',
        r.status,
        reviewer.name || '',
        r.reviewedAt || '',
        r.reviewComment || '',
      ];
    });
    const csv = [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `requests-${EP.validation.todayYmd()}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    EP.ui.toast(`${records.length} record${records.length === 1 ? '' : 's'} exported.`, { title: 'CSV downloaded' });
  }

  EP.app.onReady((user) => {
    const form = $('#filters');
    EP.RecordTable.populateFilters(form);

    const openRecord = (record) => EP.ui.openRecordModal(record, { actions: EP.decisions.actionsFor(record, user) });

    const table = EP.RecordTable.create({
      form,
      root: $('#records'),
      countEl: $('#results-count'),
      columns: ['id', 'type', 'employee', 'summary', 'createdAt', 'amount', 'status', 'actions'],
      getRecords: () => EP.requests.listAll(),
      onOpen: openRecord,
    });

    /** Small status breakdown of the filtered results. */
    const updateSummary = () => {
      const s = EP.requests.stats(table.getFiltered());
      $('#results-summary').textContent = `${s.Pending} pending · ${s.Approved} approved · ${s.Rejected} rejected · ${s.Completed} completed · ${formatCurrency(s.expenseTotal)} in claims`;
    };
    updateSummary();
    form.addEventListener('input', EP.ui.debounce(updateSummary, 220));
    form.addEventListener('change', updateSummary);
    form.addEventListener('reset', () => setTimeout(updateSummary, 10));
    document.addEventListener(EP.requests.DATA_CHANGED, () => setTimeout(updateSummary, 0));

    $('#export-csv').addEventListener('click', () => {
      const records = table.getFiltered();
      if (!records.length) EP.ui.toast('There are no records to export with the current filters.', { type: 'info' });
      else exportCsv(records);
    });

    // Opened from a notification: show that record.
    const id = EP.ui.queryParam('id');
    if (id) {
      const record = EP.requests.getById(id);
      if (record) openRecord(record);
      else EP.ui.toast(`Record ${id} was not found.`, { type: 'error' });
    }
  });
})(window.EP);
