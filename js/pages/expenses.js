/**
 * pages/expenses.js — expense claim form with receipt upload (expenses.html)
 *
 * Receipts:
 *  - Accepts images (JPG/PNG/GIF/WEBP) and PDFs up to 2 MB (validated).
 *  - Images are drawn onto a canvas and re-encoded as a JPEG of at most
 *    1000px on the long side, so a 2 MB photo becomes roughly 100 KB of
 *    base64 in localStorage.
 *  - PDFs are stored as a base64 data URL so they can be reopened later.
 */
(function (EP) {
  'use strict';

  const { $, icon, escapeHtml, formatCurrency, formatBytes } = EP.ui;
  const V = EP.validation;

  const FILE_RULES = {
    maxBytes: 2 * 1024 * 1024,
    mimeTypes: ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf'],
    extensions: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'pdf'],
  };
  const THUMB_MAX_PX = 1000;
  const THUMB_QUALITY = 0.8;

  /** Upload state — the processed receipt lives here, not in the <input>. */
  const upload = { receipt: null, error: '', processing: false };

  const SCHEMA = {
    category: [{ rule: 'required', message: 'Choose a category.' }],
    amount: [
      { rule: 'required', message: 'Enter the amount.' },
      { rule: 'number' },
      { rule: 'min', value: 0.01, message: 'Amount must be more than $0.' },
      { rule: 'max', value: 10000, message: 'Claims over $10,000 need Finance approval.' },
      { rule: 'pattern', value: /^\d+(\.\d{1,2})?$/, message: 'Use at most 2 decimal places.' },
    ],
    date: [
      { rule: 'required', message: 'Enter the date of the expense.' },
      { rule: 'date' },
      { rule: 'notFuture', message: 'The expense date cannot be in the future.' },
      { rule: 'withinDays', value: 90, message: 'Expenses older than 90 days cannot be claimed.' },
    ],
    description: [{ rule: 'required', message: 'Describe the expense.' }, { rule: 'minLength', value: 10 }, { rule: 'maxLength', value: 500 }],
    receipt: [
      {
        rule: 'custom',
        test: () => {
          if (upload.processing) return true; // re-validated once processing finishes
          if (upload.error) return upload.error;
          return upload.receipt ? true : 'Please attach a receipt (image or PDF).';
        },
      },
    ],
  };

  /* ------------------------------------------------------------------
   * File processing
   * ------------------------------------------------------------------ */

  const readAsDataUrl = (file) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Could not read the file.'));
      reader.readAsDataURL(file);
    });

  const loadImage = (src) =>
    new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('This image appears to be damaged or unsupported.'));
      img.src = src;
    });

  /** Downscale an image file to a compact JPEG data URL. */
  async function makeThumbnail(file) {
    const img = await loadImage(await readAsDataUrl(file));
    const scale = Math.min(1, THUMB_MAX_PX / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff'; // flatten transparency onto white
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', THUMB_QUALITY);
  }

  /* ------------------------------------------------------------------
   * Page
   * ------------------------------------------------------------------ */

  EP.app.onReady((user) => {
    const form = $('#expense-form');
    const input = form.elements.receipt;
    const dropzone = $('#dropzone');
    const preview = $('#file-preview');
    const submitBtn = form.querySelector('[type="submit"]');

    form.elements.category.innerHTML =
      '<option value="">Select a category</option>' + EP.requests.EXPENSE_CATEGORIES.map((c) => `<option>${escapeHtml(c)}</option>`).join('');
    form.elements.date.max = V.todayYmd();
    form.elements.date.min = V.addDays(V.todayYmd(), -90);

    function renderPreview() {
      const r = upload.receipt;
      dropzone.hidden = Boolean(r) || upload.processing;
      preview.hidden = !r && !upload.processing;
      if (upload.processing) {
        preview.innerHTML = `<span class="file-preview-thumb"><span class="spinner" aria-hidden="true"></span></span><div class="file-preview-info"><p class="file-preview-name">Processing receipt…</p></div>`;
        return;
      }
      if (!r) return;
      const thumb = r.isImage ? `<img class="file-preview-thumb" src="${r.dataUrl}" alt="Receipt preview">` : `<span class="file-preview-thumb">${icon('file', 'icon--lg')}</span>`;
      preview.innerHTML = `
        ${thumb}
        <div class="file-preview-info">
          <p class="file-preview-name">${escapeHtml(r.name)}</p>
          <p class="file-preview-meta">${r.isImage ? 'Image' : 'PDF'} · ${formatBytes(r.size)}${r.isImage ? ' · resized for storage' : ''}</p>
        </div>
        <button type="button" class="btn btn--ghost btn--sm" data-remove-receipt>${icon('x')}<span>Remove</span></button>`;
    }

    /** Validate + process a chosen/dropped file. */
    async function handleFile(file) {
      upload.receipt = null;
      upload.error = V.validateFile(file, FILE_RULES);
      if (upload.error) {
        input.value = '';
        renderPreview();
        V.validateField(form, 'receipt', SCHEMA.receipt);
        return;
      }
      upload.processing = true;
      renderPreview();
      try {
        const isImage = file.type.startsWith('image/') || /\.(jpe?g|png|gif|webp)$/i.test(file.name);
        const dataUrl = isImage ? await makeThumbnail(file) : await readAsDataUrl(file);
        upload.receipt = { name: file.name, mime: file.type || 'application/pdf', size: file.size, isImage, dataUrl };
      } catch (err) {
        upload.error = err.message;
      } finally {
        upload.processing = false;
        input.value = '';
        renderPreview();
        V.validateField(form, 'receipt', SCHEMA.receipt);
      }
    }

    input.addEventListener('change', () => {
      if (input.files[0]) handleFile(input.files[0]);
    });

    // Drag & drop
    ['dragenter', 'dragover'].forEach((type) =>
      dropzone.addEventListener(type, (event) => {
        event.preventDefault();
        dropzone.classList.add('is-dragover');
      })
    );
    ['dragleave', 'drop'].forEach((type) =>
      dropzone.addEventListener(type, (event) => {
        event.preventDefault();
        dropzone.classList.remove('is-dragover');
      })
    );
    dropzone.addEventListener('drop', (event) => {
      const file = event.dataTransfer.files[0];
      if (file) handleFile(file);
    });

    preview.addEventListener('click', (event) => {
      if (!event.target.closest('[data-remove-receipt]')) return;
      upload.receipt = null;
      upload.error = '';
      renderPreview();
      input.focus();
    });

    form.addEventListener('reset', () => {
      upload.receipt = null;
      upload.error = '';
      setTimeout(renderPreview, 0);
    });

    V.attachLiveValidation(form, () => SCHEMA);
    EP.ui.bindCharCounters(form);

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (upload.processing) {
        EP.ui.toast('Your receipt is still being processed. Try again in a moment.', { type: 'info' });
        return;
      }
      const { valid, errors } = V.validateForm(form, SCHEMA);
      if (!valid) {
        const n = Object.keys(errors).length;
        EP.ui.toast(`Please fix ${n} highlighted field${n === 1 ? '' : 's'}.`, { type: 'error', title: 'Check the form' });
        return;
      }
      EP.ui.setBusy(submitBtn, true, 'Submitting…');
      setTimeout(() => {
        try {
          const record = EP.requests.createExpense(user, {
            category: form.elements.category.value,
            amount: Number(form.elements.amount.value),
            date: form.elements.date.value,
            description: form.elements.description.value.trim(),
            receipt: upload.receipt,
          });
          EP.ui.toast(`${formatCurrency(record.amount)} claim ${record.id} is awaiting approval.`, {
            title: 'Expense submitted',
            action: { label: 'View claim', href: `my-requests.html?id=${record.id}` },
          });
          form.reset();
          renderSidebar();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } catch (err) {
          EP.ui.toast(err.message, { type: 'error', title: 'Could not submit' });
        } finally {
          EP.ui.setBusy(submitBtn, false);
        }
      }, 400);
    });

    /** "This month" total and recent claims. */
    function renderSidebar() {
      const mine = EP.requests.forEmployee(user.id).filter((r) => r.kind === 'expense');
      const now = new Date();
      const monthKey = V.todayYmd().slice(0, 7);
      const thisMonth = mine.filter((r) => EP.requests.submittedYmd(r).startsWith(monthKey));
      $('#month-label').textContent = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(now);
      $('#month-total').textContent = formatCurrency(thisMonth.reduce((s, r) => s + r.amount, 0));
      $('#month-meta').textContent = `${thisMonth.length} claim${thisMonth.length === 1 ? '' : 's'} submitted · ${thisMonth.filter((r) => r.status === 'Pending').length} pending`;

      $('#recent-claims').innerHTML = mine.length
        ? mine
            .slice(0, 5)
            .map(
              (r) => `<a class="activity-item" href="my-requests.html?id=${encodeURIComponent(r.id)}">
                <span class="type-chip type-chip--expense">${icon('receipt')}</span>
                <span><span class="activity-title">${formatCurrency(r.amount)} · ${escapeHtml(r.category)}</span><span class="activity-meta">${r.id} · ${EP.ui.timeAgo(r.createdAt)}</span></span>
                ${EP.ui.statusBadge(r.status)}</a>`
            )
            .join('')
        : '<p class="muted small">No claims yet.</p>';
    }

    renderPreview();
    renderSidebar();
  });
})(window.EP);
