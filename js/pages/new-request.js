/**
 * pages/new-request.js — dynamic request form (new-request.html)
 *
 * Each request type has its own <fieldset data-type-section="…">. Only
 * the selected type's fieldset is shown *and enabled*; disabled
 * fieldsets are ignored by validation.js and by data collection, so one
 * schema can describe every field on the page.
 */
(function (EP) {
  'use strict';

  const { $, $$ } = EP.ui;
  const V = EP.validation;

  /** Validation rules for every field on the page. */
  const SCHEMA = {
    type: [{ rule: 'required', message: 'Choose a request type.' }],

    // IT Support
    it_category: [{ rule: 'required', message: 'Choose an issue category.' }],
    it_urgency: [{ rule: 'required', message: 'Choose how urgent this is.' }],
    it_issue: [{ rule: 'required', message: 'Summarise the issue.' }, { rule: 'minLength', value: 5 }, { rule: 'maxLength', value: 120 }],
    it_asset: [{ rule: 'pattern', value: /^[A-Za-z0-9-]{2,20}$/, message: 'Use 2–20 letters, numbers or dashes (e.g. LT-1234).' }],

    // Travel
    tr_destination: [{ rule: 'required', message: 'Enter a destination.' }, { rule: 'minLength', value: 2 }, { rule: 'maxLength', value: 80 }],
    tr_mode: [{ rule: 'required', message: 'Choose a travel mode.' }],
    tr_departure: [{ rule: 'required', message: 'Choose a departure date.' }, { rule: 'date' }, { rule: 'notPast', message: 'Departure date cannot be in the past.' }],
    tr_return: [
      { rule: 'required', message: 'Choose a return date.' },
      { rule: 'date' },
      {
        rule: 'custom',
        dependsOn: 'tr_departure',
        test: (value, form) => !form.elements.tr_departure.value || value >= form.elements.tr_departure.value || 'Return date must be on or after the departure date.',
      },
    ],
    tr_purpose: [{ rule: 'required', message: 'Describe the purpose of the trip.' }, { rule: 'minLength', value: 5 }, { rule: 'maxLength', value: 160 }],
    tr_cost: [{ rule: 'number' }, { rule: 'min', value: 0, message: 'Cost cannot be negative.' }, { rule: 'max', value: 50000, message: 'For trips over $50,000 please contact Finance.' }],

    // Stationery
    st_item: [{ rule: 'required', message: 'Which item do you need?' }, { rule: 'minLength', value: 2 }, { rule: 'maxLength', value: 80 }],
    st_quantity: [{ rule: 'required', message: 'Enter a quantity.' }, { rule: 'integer' }, { rule: 'min', value: 1, message: 'Quantity must be at least 1.' }, { rule: 'max', value: 100, message: 'Quantity cannot exceed 100.' }],
    st_location: [{ rule: 'required', message: 'Choose a delivery location.' }],

    // Other
    ot_subject: [{ rule: 'required', message: 'Enter a subject.' }, { rule: 'minLength', value: 3 }, { rule: 'maxLength', value: 100 }],
    ot_description: [{ rule: 'required', message: 'Describe your request.' }, { rule: 'minLength', value: 20 }, { rule: 'maxLength', value: 1000 }],

    // Common
    priority: [{ rule: 'required', message: 'Choose a priority.' }],
    comments: [{ rule: 'maxLength', value: 500 }],
  };

  /** Read the type-specific details from the form. */
  function collectDetails(form, type) {
    const v = (name) => form.elements[name].value.trim();
    switch (type) {
      case 'IT':
        return { category: v('it_category'), urgency: v('it_urgency'), issue: v('it_issue'), assetTag: v('it_asset').toUpperCase() };
      case 'Travel':
        return {
          destination: v('tr_destination'),
          mode: v('tr_mode'),
          departureDate: v('tr_departure'),
          returnDate: v('tr_return'),
          purpose: v('tr_purpose'),
          estimatedCost: v('tr_cost') ? Number(v('tr_cost')) : null,
        };
      case 'Stationery':
        return { item: v('st_item'), quantity: Number(v('st_quantity')), location: v('st_location') };
      default:
        return { subject: v('ot_subject'), description: v('ot_description') };
    }
  }

  /** Show + enable the fieldset for `type`, hide + disable the others. */
  function showType(type) {
    $$('[data-type-section]').forEach((section) => {
      const active = section.dataset.typeSection === type;
      section.hidden = !active;
      section.disabled = !active;
    });
    $('#type-placeholder').hidden = Boolean(type);
  }

  function renderOpenRequests(user) {
    const open = EP.requests.forEmployee(user.id).filter((r) => r.status === 'Pending');
    const el = $('#open-requests');
    el.innerHTML = open.length
      ? open
          .slice(0, 4)
          .map(
            (r) => `<a class="activity-item" href="my-requests.html?id=${encodeURIComponent(r.id)}">
              ${EP.ui.typeChip(r.type)}
              <span><span class="activity-title">${EP.ui.escapeHtml(EP.requests.summaryOf(r))}</span><span class="activity-meta">${r.id} · ${EP.ui.timeAgo(r.createdAt)}</span></span>
              <span></span></a>`
          )
          .join('') + (open.length > 4 ? `<p class="muted small section">+ ${open.length - 4} more pending</p>` : '')
      : '<p class="muted small">Nothing pending. Nice!</p>';
  }

  EP.app.onReady((user) => {
    const form = $('#request-form');
    const submitBtn = form.querySelector('[type="submit"]');
    const today = V.todayYmd();

    // Dates: no past departures; return date can't precede departure.
    form.elements.tr_departure.min = today;
    form.elements.tr_return.min = today;
    form.elements.tr_departure.addEventListener('change', (e) => {
      form.elements.tr_return.min = e.target.value || today;
    });

    form.addEventListener('change', (event) => {
      if (event.target.name === 'type') {
        showType(event.target.value);
        V.clearError(form, 'type');
      }
    });

    form.addEventListener('reset', () => setTimeout(() => showType(''), 0));

    V.attachLiveValidation(form, () => SCHEMA);
    EP.ui.bindCharCounters(form);

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const { valid, errors } = V.validateForm(form, SCHEMA);
      if (!valid) {
        const n = Object.keys(errors).length;
        EP.ui.toast(`Please fix ${n} highlighted field${n === 1 ? '' : 's'}.`, { type: 'error', title: 'Check the form' });
        return;
      }

      const type = form.elements.type.value;
      EP.ui.setBusy(submitBtn, true, 'Submitting…');
      setTimeout(() => {
        try {
          const record = EP.requests.createRequest(user, {
            type,
            priority: form.elements.priority.value,
            details: collectDetails(form, type),
            comments: form.elements.comments.value.trim(),
          });
          EP.ui.toast(`${record.id} has been sent to your manager for approval.`, {
            title: `${EP.requests.TYPE_LABELS[type]} request submitted`,
            action: { label: 'View request', href: `my-requests.html?id=${record.id}` },
          });
          form.reset();
          renderOpenRequests(user);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } catch (err) {
          EP.ui.toast(err.message, { type: 'error', title: 'Could not submit' });
        } finally {
          EP.ui.setBusy(submitBtn, false);
        }
      }, 400);
    });

    // Deep link from the dashboard quick actions: new-request.html?type=Travel
    const preset = EP.ui.queryParam('type');
    if (preset && EP.requests.REQUEST_TYPES[preset]) {
      form.querySelector(`input[name="type"][value="${preset}"]`).checked = true;
      showType(preset);
    } else {
      showType('');
    }
    renderOpenRequests(user);
  });
})(window.EP);
