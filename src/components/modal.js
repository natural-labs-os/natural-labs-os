
/**
 * Natural Labs OS
 * UI Components — Modal
 */

import { icon } from '@fortawesome/fontawesome-svg-core';

import {
  faXmark,
  faCircleInfo,
  faCircleQuestion,
  faTriangleExclamation,
  faCircleExclamation,
  faCircleCheck,
} from '@fortawesome/free-solid-svg-icons';

// --------------------------------------------------
// Modal variants
// --------------------------------------------------

export const MODAL_VARIANTS = Object.freeze({
  INFORMATION: 'information',
  CONFIRMATION: 'confirmation',
  WARNING: 'warning',
  DANGER: 'danger',
  SUCCESS: 'success',
});

const MODAL_ICONS = Object.freeze({
  information: faCircleInfo,
  confirmation: faCircleQuestion,
  warning: faTriangleExclamation,
  danger: faCircleExclamation,
  success: faCircleCheck,
});

// --------------------------------------------------
// Modal state
// --------------------------------------------------

let modalSequence = 0;

let activeModal = null;

// --------------------------------------------------
// Modal creation
// --------------------------------------------------

export function createModal({
  title = '',
  description = '',
  content = null,

  variant = MODAL_VARIANTS.INFORMATION,

  confirmLabel = 'Entendido',
  cancelLabel = null,

  dismissible = true,
} = {}) {
  if (!Object.values(MODAL_VARIANTS).includes(variant)) {
    throw new Error(
      '[Natural Labs OS] Invalid modal variant.'
    );
  }

  if (
    content !== null &&
    !(content instanceof Node)
  ) {
    throw new TypeError(
      '[Natural Labs OS] Modal content must be a DOM node.'
    );
  }

  const modalId = `nlos-modal-${++modalSequence}`;

  const dialog = document.createElement('dialog');

  dialog.className = 'modal';

  dialog.dataset.variant = variant;

  dialog.setAttribute(
    'aria-labelledby',
    `${modalId}-title`
  );

  dialog.innerHTML = `
    <div class="modal__panel">

      <header class="modal__header">

        <span
          class="modal__icon"
          aria-hidden="true"
        >
          ${icon(MODAL_ICONS[variant]).html.join('')}
        </span>

        <button
          class="btn btn--ghost btn--icon modal__close"
          type="button"
          aria-label="Cerrar ventana"
          data-modal-close
        >
          ${icon(faXmark).html.join('')}
        </button>

      </header>

      <div class="modal__heading">

        <h2
          id="${modalId}-title"
          class="modal__title"
        ></h2>

        <p
          id="${modalId}-description"
          class="modal__description"
          hidden
        ></p>

      </div>

      <div
        class="modal__body"
        hidden
      ></div>

      <footer class="modal__footer">

        <button
          class="btn btn--secondary btn--block"
          type="button"
          data-modal-cancel
          hidden
        ></button>

        <button
          class="btn btn--accent btn--block"
          type="button"
          data-modal-confirm
        ></button>

      </footer>

    </div>
  `;

  const titleElement =
    dialog.querySelector('.modal__title');

  const descriptionElement =
    dialog.querySelector('.modal__description');

  const bodyElement =
    dialog.querySelector('.modal__body');

  const closeButton =
    dialog.querySelector('[data-modal-close]');

  const cancelButton =
    dialog.querySelector('[data-modal-cancel]');

  const confirmButton =
    dialog.querySelector('[data-modal-confirm]');

  // ------------------------------------------------
  // Content configuration
  // ------------------------------------------------

  titleElement.textContent = title;

  if (description) {
    descriptionElement.textContent = description;
    descriptionElement.hidden = false;

    dialog.setAttribute(
      'aria-describedby',
      `${modalId}-description`
    );
  }

  if (content) {
    bodyElement.append(content);
    bodyElement.hidden = false;
  }

  confirmButton.textContent = confirmLabel;

  closeButton.hidden = !dismissible;

  if (cancelLabel) {
    cancelButton.textContent = cancelLabel;
    cancelButton.hidden = false;
  }

  if (variant === MODAL_VARIANTS.DANGER) {
    confirmButton.classList.remove('btn--accent');
    confirmButton.classList.add('btn--danger');
  }

  // ------------------------------------------------
  // Instance state
  // ------------------------------------------------

  let destroyed = false;

  let previousFocus = null;

  let resolveResult = null;

  let pendingResult = null;

  // ------------------------------------------------
  // Modal lifecycle
  // ------------------------------------------------

  function open() {
    if (destroyed) {
      throw new Error(
        '[Natural Labs OS] Modal has been destroyed.'
      );
    }

    if (pendingResult) {
      return pendingResult;
    }

    if (activeModal && activeModal !== api) {
      throw new Error(
        '[Natural Labs OS] Another modal is already open.'
      );
    }

    previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    dialog.returnValue = '';

    document.body.append(dialog);

    try {
      dialog.showModal();

    } catch (error) {
      dialog.remove();

      previousFocus = null;

      throw error;
    }

    activeModal = api;

    pendingResult = new Promise((resolve) => {
      resolveResult = resolve;
    });

    const initialFocus =
      !cancelButton.hidden
        ? cancelButton
        : confirmButton;

    initialFocus.focus();

    return pendingResult;
  }

  function close(result = 'dismissed') {
    if (dialog.open) {
      dialog.close(result);
    }
  }

  function finish(result) {
    if (activeModal === api) {
      activeModal = null;
    }

    dialog.remove();

    const resolve = resolveResult;

    resolveResult = null;
    pendingResult = null;

    if (
      previousFocus?.isConnected &&
      !previousFocus.matches(':disabled')
    ) {
      previousFocus.focus();
    }

    previousFocus = null;

    resolve?.(result);
  }

  // ------------------------------------------------
  // Event handlers
  // ------------------------------------------------

  function handleConfirm() {
    close('confirmed');
  }

  function handleCancel() {
    close('cancelled');
  }

  function handleDismiss() {
    if (dismissible) {
      close('dismissed');
    }
  }

  function handleNativeCancel(event) {
    event.preventDefault();

    handleDismiss();
  }

  function handleClose() {
    finish(
      dialog.returnValue || 'dismissed'
    );
  }

  // ------------------------------------------------
  // Event registration
  // ------------------------------------------------

  confirmButton.addEventListener(
    'click',
    handleConfirm
  );

  cancelButton.addEventListener(
    'click',
    handleCancel
  );

  closeButton.addEventListener(
    'click',
    handleDismiss
  );

  dialog.addEventListener(
    'cancel',
    handleNativeCancel
  );

  dialog.addEventListener(
    'close',
    handleClose
  );

  // ------------------------------------------------
  // Instance cleanup
  // ------------------------------------------------

  function destroy() {
    if (destroyed) {
      return;
    }

    destroyed = true;

    confirmButton.removeEventListener(
      'click',
      handleConfirm
    );

    cancelButton.removeEventListener(
      'click',
      handleCancel
    );

    closeButton.removeEventListener(
      'click',
      handleDismiss
    );

    dialog.removeEventListener(
      'cancel',
      handleNativeCancel
    );

    dialog.removeEventListener(
      'close',
      handleClose
    );

    if (dialog.open) {
      dialog.close('dismissed');
    }

    finish('dismissed');
  }

  // ------------------------------------------------
  // Public API
  // ------------------------------------------------

  const api = Object.freeze({
    open,
    close,
    destroy,

    isOpen() {
      return dialog.open;
    },
  });

  return api;
}

// --------------------------------------------------
// Single-use modal
// --------------------------------------------------

export async function showModal(options = {}) {
  const modal = createModal(options);

  try {
    return await modal.open();

  } finally {
    modal.destroy();
  }
}
