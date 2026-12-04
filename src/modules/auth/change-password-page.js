
/**
 * Natural Labs OS
 * MODULE — Authentication
 *
 * Change Password Page
 */

import { icon } from '@fortawesome/fontawesome-svg-core';

import {
  faLock,
  faEye,
  faEyeSlash,
  faKey,
  faSpinner,
} from '@fortawesome/free-solid-svg-icons';

import {
  authConfig,
  validatePassword,
  getAuthErrorMessage,
} from '../../config/auth-config.js';

import {
  passwordService,
} from '../../services/password-service.js';

import {
  authService,
} from '../../services/auth-service.js';

import {
  router,
} from '../../core/router.js';

import {
  createModal,
  MODAL_VARIANTS,
} from '../../components/modal.js';

// --------------------------------------------------
// Password field renderer
// --------------------------------------------------

function renderPasswordField({
  id,
  label,
  autocomplete,
  placeholder,
}) {
  return `
    <div class="form-field">

      <label
        class="form-field__label"
        for="${id}"
      >
        ${label}
      </label>

      <div class="
        input-group
        input-group--leading
        input-group--trailing
      ">

        <span
          class="input-group__icon"
          aria-hidden="true"
        >
          ${icon(faLock).html.join('')}
        </span>

        <input
          id="${id}"
          name="${id}"
          class="form-input"
          type="password"
          autocomplete="${autocomplete}"
          autocapitalize="none"
          spellcheck="false"
          placeholder="${placeholder}"
          maxlength="${authConfig.password.maxLength}"
          aria-describedby="${id}-error"
          required
        />

        <button
          class="input-group__action"
          type="button"
          data-password-toggle="${id}"
          data-field-label="${label.toLowerCase()}"
          aria-label="Mostrar ${label.toLowerCase()}"
          aria-controls="${id}"
        >
          ${icon(faEye).html.join('')}
        </button>

      </div>

      <p
        id="${id}-error"
        class="form-field__error"
        hidden
      ></p>

    </div>
  `;
}

// --------------------------------------------------
// Page rendering
// --------------------------------------------------

export function renderChangePasswordPage() {
  const page = document.createElement('section');

  page.className =
    'change-password-page animate-fade-up';

  page.innerHTML = `
    <form
      id="change-password-form"
      class="form"
      aria-labelledby="change-password-title"
      novalidate
    >

      <header class="form-field">

        <h1 id="change-password-title">
          Cambiar contraseña
        </h1>

        <p>
          Actualiza tus credenciales de acceso.
        </p>

      </header>

      ${renderPasswordField({
        id: 'current-password',
        label: 'Contraseña actual',
        autocomplete: 'current-password',
        placeholder: 'Introduce tu contraseña actual',
      })}

      ${renderPasswordField({
        id: 'new-password',
        label: 'Nueva contraseña',
        autocomplete: 'new-password',
        placeholder: 'Introduce tu nueva contraseña',
      })}

      ${renderPasswordField({
        id: 'confirm-password',
        label: 'Confirmar nueva contraseña',
        autocomplete: 'new-password',
        placeholder: 'Repite tu nueva contraseña',
      })}

      <div class="form-field">

        <p class="form-field__label">
          Requisitos de contraseña
        </p>

        <p class="form-field__hint">
          Mínimo ${authConfig.password.minLength}
          caracteres.
        </p>

        <p class="form-field__hint">
          Debe ser diferente a la contraseña actual.
        </p>

        <p class="form-field__hint">
          Las nuevas contraseñas deben coincidir.
        </p>

      </div>

      <p
        id="password-feedback"
        class="form-field__error"
        role="alert"
        hidden
      ></p>

      <button
        id="change-password-button"
        class="btn btn--accent btn--block"
        type="submit"
      >

        <span
          class="btn__icon"
          aria-hidden="true"
        >
          ${icon(faKey).html.join('')}
        </span>

        <span
          class="btn__spinner animate-spin"
          aria-hidden="true"
        >
          ${icon(faSpinner).html.join('')}
        </span>

        <span id="change-password-label">
          Guardar contraseña
        </span>

      </button>

      <button
        id="cancel-password-change"
        class="btn btn--ghost btn--block"
        type="button"
      >
        Cancelar
      </button>

    </form>
  `;

  return page;
}

// --------------------------------------------------
// Page lifecycle
// --------------------------------------------------

export function mountChangePasswordPage(page) {
  const form = page.querySelector(
    '#change-password-form'
  );

  const currentPassword = page.querySelector(
    '#current-password'
  );

  const newPassword = page.querySelector(
    '#new-password'
  );

  const confirmPassword = page.querySelector(
    '#confirm-password'
  );

  const submitButton = page.querySelector(
    '#change-password-button'
  );

  const buttonLabel = page.querySelector(
    '#change-password-label'
  );

  const cancelButton = page.querySelector(
    '#cancel-password-change'
  );

  const feedback = page.querySelector(
    '#password-feedback'
  );

  const controls = form.querySelectorAll(
    'input, button'
  );

  const passwordToggles = form.querySelectorAll(
    '[data-password-toggle]'
  );

  const passwordFields = [
    currentPassword,
    newPassword,
    confirmPassword,
  ];

  const initialUid =
    authService.getCurrentUser()?.uid;

  let disposed = false;
  let submitting = false;
  let completed = false;

  let successModal = null;

  // ------------------------------------------------
  // Session validation
  // ------------------------------------------------

  function hasValidSession() {
    return Boolean(
      initialUid &&
      authService.getCurrentUser()?.uid === initialUid
    );
  }

  // ------------------------------------------------
  // Loading state
  // ------------------------------------------------

  function setLoading(loading) {
    submitting = loading;

    controls.forEach((control) => {
      control.disabled = loading || completed;
    });

    form.setAttribute(
      'aria-busy',
      String(loading)
    );

    submitButton.classList.toggle(
      'btn--loading',
      loading
    );

    buttonLabel.textContent = loading
      ? 'Guardando contraseña...'
      : 'Guardar contraseña';
  }

  // ------------------------------------------------
  // Field feedback
  // ------------------------------------------------

  function getFieldFeedback(field) {
    return page.querySelector(
      `#${field.id}-error`
    );
  }

  function clearFieldError(field) {
    const element = getFieldFeedback(field);

    field.removeAttribute('aria-invalid');

    element.textContent = '';
    element.hidden = true;
  }

  function showFieldError(field, message) {
    const element = getFieldFeedback(field);

    field.setAttribute(
      'aria-invalid',
      'true'
    );

    element.textContent = message;
    element.hidden = false;
  }

  function clearAllFieldErrors() {
    passwordFields.forEach(clearFieldError);
  }

  // ------------------------------------------------
  // General feedback
  // ------------------------------------------------

  function clearFeedback() {
    feedback.textContent = '';
    feedback.hidden = true;
  }

  function showFeedback(message, isError = true) {
    feedback.className = isError
      ? 'form-field__error'
      : 'form-field__success';

    feedback.setAttribute(
      'role',
      isError ? 'alert' : 'status'
    );

    feedback.textContent = message;
    feedback.hidden = false;
  }

  // ------------------------------------------------
  // Password visibility
  // ------------------------------------------------

  function setVisibility(button, visible) {
    const field = page.querySelector(
      `#${button.dataset.passwordToggle}`
    );

    field.type = visible
      ? 'text'
      : 'password';

    button.setAttribute(
      'aria-label',
      `${visible ? 'Ocultar' : 'Mostrar'} ${
        button.dataset.fieldLabel
      }`
    );

    button.innerHTML = icon(
      visible ? faEyeSlash : faEye
    ).html.join('');
  }

  function handlePasswordToggle(event) {
    if (disposed || submitting || completed) {
      return;
    }

    const button = event.currentTarget;

    const field = page.querySelector(
      `#${button.dataset.passwordToggle}`
    );

    setVisibility(
      button,
      field.type === 'password'
    );
  }

  function hidePasswords() {
    passwordToggles.forEach((button) => {
      setVisibility(button, false);
    });
  }

  function clearPasswords() {
    passwordFields.forEach((field) => {
      field.value = '';
    });

    hidePasswords();
  }

  // ------------------------------------------------
  // Form validation
  // ------------------------------------------------

  function validateForm() {
    clearAllFieldErrors();

    let firstInvalidField = null;

    function invalidate(field, message) {
      showFieldError(field, message);

      firstInvalidField ??= field;
    }

    // Current password

    if (!currentPassword.value) {
      invalidate(
        currentPassword,
        'Introduce tu contraseña actual.'
      );
    }

    // New password

    if (!newPassword.value) {
      invalidate(
        newPassword,
        'Introduce tu nueva contraseña.'
      );

    } else {
      try {
        validatePassword(newPassword.value);

        if (
          currentPassword.value ===
          newPassword.value
        ) {
          invalidate(
            newPassword,
            'La nueva contraseña debe ser diferente a la actual.'
          );
        }

      } catch (error) {
        invalidate(
          newPassword,
          getAuthErrorMessage(error)
        );
      }
    }

    // Password confirmation

    if (!confirmPassword.value) {
      invalidate(
        confirmPassword,
        'Confirma tu nueva contraseña.'
      );

    } else if (
      newPassword.value !== confirmPassword.value
    ) {
      invalidate(
        confirmPassword,
        'Las contraseñas no coinciden.'
      );
    }

    if (firstInvalidField) {
      firstInvalidField.focus();

      return false;
    }

    return true;
  }

  // ------------------------------------------------
  // Success confirmation
  // ------------------------------------------------

  async function showSuccessModal() {
    try {
      successModal = createModal({
        title: 'Contraseña actualizada',

        description:
          'Tu contraseña se actualizó correctamente. Utiliza tus nuevas credenciales en el próximo inicio de sesión.',

        variant: MODAL_VARIANTS.SUCCESS,

        confirmLabel: 'Continuar',

        dismissible: true,
      });

      await successModal.open();

    } finally {
      successModal?.destroy();

      successModal = null;
    }
  }

  // ------------------------------------------------
  // Change password
  // ------------------------------------------------

  async function handleSubmit(event) {
    event.preventDefault();

    if (disposed || submitting || completed) {
      return;
    }

    clearFeedback();

    if (!hasValidSession()) {
      await router.replace('/');

      return;
    }

    if (!validateForm()) {
      return;
    }

    const credentials = {
      currentPassword: currentPassword.value,
      newPassword: newPassword.value,
      confirmPassword: confirmPassword.value,
    };

    hidePasswords();
    setLoading(true);

    try {
      await passwordService.changePassword(
        credentials
      );

    } catch (error) {
      if (!disposed && hasValidSession()) {
        const code =
          error?.code || error?.message;

        const message =
          getAuthErrorMessage(error);

        setLoading(false);

        if (
          code === 'auth/invalid-current-password' ||
          code === 'auth/wrong-password' ||
          code === 'auth/invalid-credential'
        ) {
          currentPassword.value = '';

          showFieldError(
            currentPassword,
            'La contraseña actual es incorrecta.'
          );

          currentPassword.focus();

        } else {
          showFeedback(message);
        }
      }

      return;

    } finally {
      credentials.currentPassword = '';
      credentials.newPassword = '';
      credentials.confirmPassword = '';

      if (!disposed) {
        hidePasswords();
        setLoading(false);
      }
    }

    if (disposed || !hasValidSession()) {
      return;
    }

    // Firebase has successfully updated
    // the authenticated user's password.

    completed = true;

    clearPasswords();
    clearAllFieldErrors();

    setLoading(false);

    showFeedback(
      'Tu contraseña se actualizó correctamente.',
      false
    );

    // Modal errors must not be interpreted
    // as password update errors.

    try {
      await showSuccessModal();

    } catch (error) {
      console.warn(
        '[Natural Labs OS] Success modal error:',
        error
      );

      if (!disposed) {
        cancelButton.textContent = 'Continuar';
        cancelButton.disabled = false;
      }

      return;
    }

    if (!disposed && hasValidSession()) {
      try {
        await router.replace('/home');

      } catch (error) {
        if (!disposed) {
          cancelButton.textContent = 'Continuar';
          cancelButton.disabled = false;
        }
      }
    }
  }

  // ------------------------------------------------
  // Cancel operation
  // ------------------------------------------------

  async function handleCancel() {
    if (disposed || submitting) {
      return;
    }

    clearPasswords();

    await router.navigate('/home');
  }

  // ------------------------------------------------
  // Input feedback
  // ------------------------------------------------

  function handleInput(event) {
    const field = event.target;

    if (!passwordFields.includes(field)) {
      return;
    }

    clearFieldError(field);
    clearFeedback();

    if (field === currentPassword) {
      clearFieldError(newPassword);
    }

    if (field === newPassword) {
      clearFieldError(confirmPassword);
    }
  }

  // ------------------------------------------------
  // Event registration
  // ------------------------------------------------

  form.addEventListener(
    'submit',
    handleSubmit
  );

  form.addEventListener(
    'input',
    handleInput
  );

  cancelButton.addEventListener(
    'click',
    handleCancel
  );

  passwordToggles.forEach((button) => {
    button.addEventListener(
      'click',
      handlePasswordToggle
    );
  });

  // ------------------------------------------------
  // Page cleanup
  // --------------------------------------------------

  return function cleanup() {
    disposed = true;

    successModal?.destroy();

    successModal = null;

    clearPasswords();

    form.removeEventListener(
      'submit',
      handleSubmit
    );

    form.removeEventListener(
      'input',
      handleInput
    );

    cancelButton.removeEventListener(
      'click',
      handleCancel
    );

    passwordToggles.forEach((button) => {
      button.removeEventListener(
        'click',
        handlePasswordToggle
      );
    });
  };
}
