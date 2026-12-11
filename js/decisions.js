/**
 * decisions.js
 * ------------------------------------------------------------------
 * Manager decision dialogs shared by the Approval Queue and All Requests:
 *   Approve (optional comment), Reject (comment REQUIRED), Mark completed.
 * The dialog validates inline with validation.js and then calls
 * EP.requests.updateStatus(), which records history and notifies the
 * employee.
 */
window.EP = window.EP || {};

(function (EP) {
  'use strict';

  const { escapeHtml, formatCurrency } = EP.ui;

  const CONFIG = {
    Approved: { title: 'Approve', verb: 'approve', button: 'Approve', variant: 'success', icon: 'check', commentLabel: 'Comment for the employee', required: false, placeholder: 'Optional — e.g. "Approved, enjoy the conference!"' },
    Rejected: { title: 'Reject', verb: 'reject', button: 'Reject', variant: 'danger', icon: 'x', commentLabel: 'Reason for rejection', required: true, placeholder: 'Explain why, so the employee can fix and resubmit.' },
    Completed: { title: 'Mark as completed', verb: 'complete', button: 'Mark completed', variant: 'primary', icon: 'checkCircle', commentLabel: 'Completion note', required: false, placeholder: 'Optional — e.g. "Laptop delivered to desk 3-14."' },
  };

  /**
   * Open the decision dialog for a record.
   * @param {object} record
   * @param {'Approved'|'Rejected'|'Completed'} status
   * @param {object} actor   signed-in manager
   * @param {(updated:object)=>void} [onDone]
   */
  function open(record, status, actor, onDone) {
    const cfg = CONFIG[status];
    const owner = EP.storage.getUser(record.employeeId);
    const label = record.kind === 'expense' ? 'expense claim' : 'request';

    const body = `
      <div class="decision-summary">
        ${EP.ui.typeChip(record.type)}
        <div>
          <p><strong>${escapeHtml(EP.requests.summaryOf(record))}</strong></p>
          <p class="muted small">${escapeHtml(record.id)} · ${escapeHtml(owner ? owner.name : '')}${record.kind === 'expense' ? ` · ${formatCurrency(record.amount)}` : ''}</p>
        </div>
      </div>
      <form id="decision-form" novalidate>
        <div class="field">
          <div class="field-row">
            <label class="field-label" for="decision-comment">${cfg.commentLabel}${cfg.required ? '<span class="req" aria-hidden="true">*</span>' : ' <span class="optional">(optional)</span>'}</label>
            <span class="char-count" data-count-for="decision-comment"></span>
          </div>
          <textarea class="textarea" id="decision-comment" name="comment" data-max="300" placeholder="${escapeHtml(cfg.placeholder)}" ${cfg.required ? 'aria-required="true"' : ''}></textarea>
          <p class="field-hint">${escapeHtml(owner ? owner.name.split(' ')[0] : 'The employee')} will see this in their notifications.</p>
        </div>
      </form>`;

    const schema = {
      comment: cfg.required
        ? [{ rule: 'required', message: 'A comment is required when rejecting.' }, { rule: 'minLength', value: 5, message: 'Please give a little more detail (at least 5 characters).' }, { rule: 'maxLength', value: 300 }]
        : [{ rule: 'maxLength', value: 300 }],
    };

    function confirm(ctx) {
      const form = ctx.body.querySelector('#decision-form');
      if (!EP.validation.validateForm(form, schema).valid) return false;
      try {
        const updated = EP.requests.updateStatus(record.id, status, actor, form.elements.comment.value);
        EP.ui.toast(`${owner ? owner.name : 'The employee'} has been notified.`, {
          title: `${record.id} ${status === 'Completed' ? 'marked as completed' : status.toLowerCase()}`,
          type: status === 'Rejected' ? 'info' : 'success',
        });
        if (onDone) onDone(updated);
      } catch (err) {
        EP.ui.toast(err.message, { type: 'error', title: 'Could not update' });
      }
      return true;
    }

    EP.ui.openModal({
      title: `${cfg.title} ${label} ${record.id}?`,
      size: 'md',
      body,
      actions: [
        { label: 'Cancel', variant: 'ghost' },
        { label: cfg.button, variant: cfg.variant, icon: cfg.icon, onClick: confirm },
      ],
      onOpen: (ctx) => {
        const form = ctx.body.querySelector('#decision-form');
        EP.ui.bindCharCounters(ctx.body);
        EP.validation.attachLiveValidation(form, () => schema);
        // Ctrl/Cmd + Enter confirms.
        form.addEventListener('keydown', (event) => {
          if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && confirm(ctx) !== false) ctx.close();
        });
        form.addEventListener('submit', (event) => event.preventDefault());
      },
    });
  }

  /** Footer buttons for the record detail modal, based on the record's status. */
  function actionsFor(record, actor, onDone) {
    // Defer so the detail modal finishes closing before the decision dialog opens.
    const later = (status) => () => setTimeout(() => open(record, status, actor, onDone), 0);
    if (record.status === 'Pending') {
      return [
        { label: 'Reject', variant: 'danger-outline', icon: 'x', onClick: later('Rejected') },
        { label: 'Approve', variant: 'success', icon: 'check', onClick: later('Approved') },
      ];
    }
    if (record.status === 'Approved') return [{ label: 'Mark completed', variant: 'primary', icon: 'checkCircle', onClick: later('Completed') }];
    return [];
  }

  EP.decisions = { open, actionsFor };
})(window.EP);
