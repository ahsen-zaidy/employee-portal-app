/**
 * validation.js
 * ------------------------------------------------------------------
 * Small declarative form-validation library with inline error messages.
 *
 * A schema maps field names to an array of rules:
 *
 *   const schema = {
 *     amount: [{ rule: 'required' }, { rule: 'min', value: 0.01, message: 'Must be more than $0.' }],
 *     notes:  [{ rule: 'maxLength', value: 500 }],
 *     end:    [{ rule: 'custom', test: (value, form) => value >= form.elements.start.value || 'End must be after start.' }],
 *   };
 *
 *   const { valid } = EP.validation.validateForm(form, schema);
 *
 * Fields that are disabled (for example inside a hidden, disabled
 * <fieldset>) are skipped, which is how the dynamic request form only
 * validates the section for the selected type.
 *
 * Markup convention: each control sits inside an element with class
 * "field"; the error message is rendered into a ".field-error" element
 * in that wrapper (created on demand) and linked with aria-describedby.
 */
window.EP = window.EP || {};

(function (EP) {
  'use strict';

  const isBlank = (v) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');

  /** Today's date as local YYYY-MM-DD (date inputs use this format, so string comparison works). */
  const todayYmd = () => EP.storage.toYmd(Date.now());

  /** Shift a YYYY-MM-DD string by n days. */
  function addDays(ymd, days) {
    const [y, m, d] = ymd.split('-').map(Number);
    return EP.storage.toYmd(new Date(y, m - 1, d + days).getTime());
  }

  /**
   * Rule implementations. Each returns `true` when valid, otherwise a
   * default error message (which the schema can override via `message`).
   * Non-required rules pass on empty values so optional fields can be blank.
   */
  const RULES = {
    required: (value) => !isBlank(value) || 'This field is required.',
    minLength: (value, { value: n }) => isBlank(value) || value.trim().length >= n || `Enter at least ${n} characters.`,
    maxLength: (value, { value: n }) => isBlank(value) || value.length <= n || `Keep this under ${n} characters.`,
    number: (value) => isBlank(value) || Number.isFinite(Number(value)) || 'Enter a valid number.',
    integer: (value) => isBlank(value) || /^-?\d+$/.test(String(value).trim()) || 'Enter a whole number.',
    min: (value, { value: n }) => isBlank(value) || Number(value) >= n || `Must be at least ${n}.`,
    max: (value, { value: n }) => isBlank(value) || Number(value) <= n || `Must be no more than ${n}.`,
    pattern: (value, { value: re }) => isBlank(value) || re.test(value) || 'Invalid format.',
    date: (value) => isBlank(value) || (/^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(value).getTime())) || 'Enter a valid date.',
    notFuture: (value) => isBlank(value) || value <= todayYmd() || 'Date cannot be in the future.',
    notPast: (value) => isBlank(value) || value >= todayYmd() || 'Date cannot be in the past.',
    withinDays: (value, { value: n }) => isBlank(value) || value >= addDays(todayYmd(), -n) || `Date must be within the last ${n} days.`,
    custom: (value, rule, form) => rule.test(value, form),
  };

  /** Read a control's value; handles radio groups, checkboxes and file inputs. */
  function getValue(form, name) {
    const el = form.elements[name];
    if (!el) return undefined;
    if (el instanceof RadioNodeList) return el.value;
    if (el.type === 'checkbox') return el.checked ? el.value : '';
    if (el.type === 'file') return el.files && el.files[0] ? el.files[0] : null;
    return el.value;
  }

  /** The element used for focus / aria attributes (first radio in a group). */
  function getControl(form, name) {
    const el = form.elements[name];
    if (!el) return null;
    return el instanceof RadioNodeList ? el[0] : el;
  }

  /** Disabled controls (or ones in a disabled fieldset) are not validated. */
  function isActive(control) {
    return control && !control.disabled && !control.closest('fieldset:disabled');
  }

  function errorElementFor(control) {
    const wrapper = control.closest('.field') || control.parentElement;
    let errorEl = wrapper.querySelector('.field-error');
    if (!errorEl) {
      errorEl = document.createElement('p');
      errorEl.className = 'field-error';
      wrapper.appendChild(errorEl);
    }
    if (!errorEl.id) errorEl.id = `${control.id || control.name}-error`;
    return { wrapper, errorEl };
  }

  /** Show an inline error under a field. */
  function showError(form, name, message) {
    const control = getControl(form, name);
    if (!control) return;
    const { wrapper, errorEl } = errorElementFor(control);
    errorEl.innerHTML = `${EP.ui.icon('alert')}<span>${EP.ui.escapeHtml(message)}</span>`;
    wrapper.classList.add('has-error');
    const group = form.elements[name] instanceof RadioNodeList ? Array.from(form.elements[name]) : [control];
    group.forEach((c) => {
      c.setAttribute('aria-invalid', 'true');
      const describedBy = new Set((c.getAttribute('aria-describedby') || '').split(' ').filter(Boolean));
      describedBy.add(errorEl.id);
      c.setAttribute('aria-describedby', [...describedBy].join(' '));
    });
  }

  /** Remove an inline error. */
  function clearError(form, name) {
    const control = getControl(form, name);
    if (!control) return;
    const wrapper = control.closest('.field') || control.parentElement;
    wrapper.classList.remove('has-error');
    const errorEl = wrapper.querySelector('.field-error');
    if (errorEl) errorEl.textContent = '';
    const group = form.elements[name] instanceof RadioNodeList ? Array.from(form.elements[name]) : [control];
    group.forEach((c) => c.removeAttribute('aria-invalid'));
  }

  /** Validate a single field; returns the first error message or ''. */
  function validateField(form, name, rules) {
    const control = getControl(form, name);
    if (!isActive(control)) {
      clearError(form, name);
      return '';
    }
    const value = getValue(form, name);
    for (const rule of rules) {
      const check = RULES[rule.rule];
      if (!check) throw new Error(`Unknown validation rule "${rule.rule}"`);
      const result = check(value, rule, form);
      if (result !== true) {
        const message = rule.message || (typeof result === 'string' ? result : 'Invalid value.');
        showError(form, name, message);
        return message;
      }
    }
    clearError(form, name);
    return '';
  }

  /**
   * Validate every field in a schema. Focuses the first invalid field.
   * @returns {{valid: boolean, errors: Record<string,string>}}
   */
  function validateForm(form, schema) {
    const errors = {};
    let first = null;
    Object.entries(schema).forEach(([name, rules]) => {
      const message = validateField(form, name, rules);
      if (message) {
        errors[name] = message;
        if (!first) first = getControl(form, name);
      }
    });
    if (first) first.focus({ preventScroll: false });
    form.classList.add('was-validated');
    return { valid: !first, errors };
  }

  /**
   * Re-validate fields as the user edits them, once they have been
   * touched (blurred) or the form has been submitted once.
   * @param {HTMLFormElement} form
   * @param {() => object} getSchema  Called each time so dynamic schemas work.
   */
  function attachLiveValidation(form, getSchema) {
    const touched = new Set();
    const handler = (event) => {
      const name = event.target.name;
      if (!name) return;
      if (event.type === 'focusout') touched.add(name);
      if (!touched.has(name) && !form.classList.contains('was-validated')) return;
      const schema = getSchema();
      if (schema[name]) validateField(form, name, schema[name]);
      // Re-check fields that depend on this one (e.g. return date vs departure date).
      Object.entries(schema).forEach(([other, rules]) => {
        if (other !== name && rules.some((r) => r.dependsOn === name) && (touched.has(other) || form.classList.contains('was-validated'))) {
          validateField(form, other, rules);
        }
      });
    };
    form.addEventListener('input', handler);
    form.addEventListener('change', handler);
    form.addEventListener('focusout', handler);
    form.addEventListener('reset', () => {
      touched.clear();
      form.classList.remove('was-validated');
      Object.keys(getSchema()).forEach((name) => clearError(form, name));
    });
  }

  /**
   * Validate an uploaded file's type and size.
   * @param {File} file
   * @param {{maxBytes: number, mimeTypes: string[], extensions: string[]}} opts
   * @returns {string} error message, or '' when valid
   */
  function validateFile(file, { maxBytes, mimeTypes, extensions }) {
    if (!file) return 'Please attach a receipt.';
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const typeOk = mimeTypes.includes(file.type) || (!file.type && extensions.includes(ext));
    if (!typeOk) return `“${file.name}” is not a supported file. Upload an image (${extensions.filter((e) => e !== 'pdf').join(', ').toUpperCase()}) or a PDF.`;
    if (file.size > maxBytes) return `File is ${EP.ui.formatBytes(file.size)}. The maximum size is ${EP.ui.formatBytes(maxBytes)}.`;
    if (file.size === 0) return 'This file is empty.';
    return '';
  }

  EP.validation = {
    RULES,
    todayYmd,
    addDays,
    validateField,
    validateForm,
    attachLiveValidation,
    showError,
    clearError,
    validateFile,
  };
})(window.EP);
