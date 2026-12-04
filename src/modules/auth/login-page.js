
/**
 * Natural Labs OS
 * MODULE — Authentication
 *
 * Login Page
 */

import { icon } from '@fortawesome/fontawesome-svg-core';

import {
  faUser,
  faLock,
  faEye,
  faEyeSlash,
  faRightToBracket,
  faSpinner,
} from '@fortawesome/free-solid-svg-icons';

import {
  authService,
} from '../../services/auth-service.js';

import {
  normalizeIdentifier,
  getAuthErrorMessage,
} from '../../config/auth-config.js';

import {
  createModal,
  MODAL_VARIANTS,
} from '../../components/modal.js';

// --------------------------------------------------
// Page rendering
// --------------------------------------------------

export function renderLoginPage() {
  const page = document.createElement('section');

  page.className = 'login-page animate-fade-up';

  page.innerHTML = `
    <form
      id="login-form"
      class="form"
      aria-labelledby="login-title"
      novalidate
    >

      <header class="form-field">

        <h1 id="login-title">
          Iniciar sesión
        </h1>

        <p>
          Introduce tus credenciales para acceder al sistema.
        </p>

      </header>

      <div class="form-field">

        <label
          class="form-field__label"
          for="identifier"
        >
          Número de nómina o correo electrónico
        </label>

        <div class="input-group input-group--leading">

          <span
            class="input-group__icon"
            aria-hidden="true"
          >
            ${icon(faUser).html.join('')}
          </span>

          <input
            id="identifier"
            class="form-input"
            type="text"
            name="identifier"
            autocomplete="username"
            autocapitalize="none"
            spellcheck="false"
            placeholder="Introduce tu usuario"
            aria-describedby="identifier-error"
            required
          />

        </div>

        <p
          id="identifier-error"
          class="form-field__error"
          hidden
        ></p>

      </div>

      <div class="form-field">

        <label
          class="form-field__label"
          for="password"
        >
          Contraseña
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
            id="password"
            class="form-input"
            type="password"
            name="password"
            autocomplete="current-password"
            autocapitalize="none"
            spellcheck="false"
            placeholder="Introduce tu contraseña"
            aria-describedby="password-error"
            required
          />

          <button
            id="password-toggle"
            class="input-group__action"
            type="button"
            aria-label="Mostrar contraseña"
            aria-controls="password"
          >
            ${icon(faEye).html.join('')}
          </button>

        </div>

        <p
          id="password-error"
          class="form-field__error"
          hidden
        ></p>

      </div>

      <p
        id="login-error"
        class="form-field__error"
        role="alert"
        hidden
      ></p>

      <button
        id="login-button"
        class="btn btn--accent btn--block"
        type="submit"
      >

        <span
          class="btn__icon"
          aria-hidden="true"
        >
          ${icon(faRightToBracket).html.join('')}
        </span>

        <span
          class="btn__spinner animate-spin"
          aria-hidden="true"
        >
          ${icon(faSpinner).html.join('')}
        </span>

        <span id="login-button-label">
          Iniciar sesión
        </span>

      </button>

      <button
        id="password-assistance"
        class="btn btn--ghost btn--block"
        type="button"
        aria-haspopup="dialog"
      >
        ¿Olvidaste tu contraseña?
      </button>

    </form>
  `;

  return page;
}

// --------------------------------------------------
// Password assistance
// --------------------------------------------------

function createPasswordAssistanceModal() {
  const content = document.createElement('div');

  content.className = 'form';

  const instructions = document.createElement('p');

  instructions.textContent =
    'Ten a mano tu número de nómina para facilitar la identificación de tu cuenta.';

  const emailInstructions =
    document.createElement('p');

  emailInstructions.textContent =
    'Si utilizas una cuenta con correo electrónico real, también puedes solicitar un enlace de recuperación.';

  const recoveryLink = document.createElement('a');

  recoveryLink.href = '/recover-password';

  recoveryLink.className =
    'btn btn--ghost btn--block';

  recoveryLink.setAttribute('data-link', '');

  recoveryLink.textContent =
    'Recuperar mediante correo electrónico';

  content.append(
    instructions,
    emailInstructions,
    recoveryLink
  );

  const modal = createModal({
    title: '¿Olvidaste tu contraseña?',

    description:
      'Comunícate con el encargado de tu bodega para recuperar el acceso a tu cuenta.',

    content,

    variant: MODAL_VARIANTS.INFORMATION,

    confirmLabel: 'Entendido',

    dismissible: true,
  });

  recoveryLink.addEventListener('click', () => {
    modal.close('dismissed');
  });

  return modal;
}

// --------------------------------------------------
// Page lifecycle
// --------------------------------------------------

export function mountLoginPage(page) {
  const form =
    page.querySelector('#login-form');

  const identifier =
    page.querySelector('#identifier');

  const password =
    page.querySelector('#password');

  const identifierError =
    page.querySelector('#identifier-error');

  const passwordError =
    page.querySelector('#password-error');

  const passwordToggle =
    page.querySelector('#password-toggle');

  const loginButton =
    page.querySelector('#login-button');

  const loginButtonLabel =
    page.querySelector('#login-button-label');

  const errorElement =
    page.querySelector('#login-error');

  const assistanceButton =
    page.querySelector('#password-assistance');

  let disposed = false;
  let submitting = false;

  let assistanceModal = null;

  // ------------------------------------------------
  // Loading state
  // ------------------------------------------------

  function setLoading(loading) {
    submitting = loading;

    identifier.disabled = loading;
    password.disabled = loading;
    passwordToggle.disabled = loading;
    loginButton.disabled = loading;
    assistanceButton.disabled = loading;

    form.setAttribute(
      'aria-busy',
      String(loading)
    );

    loginButton.classList.toggle(
      'btn--loading',
      loading
    );

    loginButtonLabel.textContent = loading
      ? 'Iniciando sesión...'
      : 'Iniciar sesión';
  }

  // ------------------------------------------------
  // Field validation feedback
  // ------------------------------------------------

  function clearFieldError(field, feedback) {
    field.removeAttribute('aria-invalid');

    feedback.textContent = '';
    feedback.hidden = true;
  }

  function showFieldError(
    field,
    feedback,
    message
  ) {
    field.setAttribute(
      'aria-invalid',
      'true'
    );

    feedback.textContent = message;
    feedback.hidden = false;
  }

  // ------------------------------------------------
  // General authentication feedback
  // ------------------------------------------------

  function clearError() {
    errorElement.textContent = '';
    errorElement.hidden = true;
  }

  function showError(message) {
    errorElement.hidden = false;
    errorElement.textContent = message;
  }

  // ------------------------------------------------
  // Password visibility
  // ------------------------------------------------

  function setPasswordVisibility(visible) {
    password.type = visible
      ? 'text'
      : 'password';

    passwordToggle.setAttribute(
      'aria-label',
      visible
        ? 'Ocultar contraseña'
        : 'Mostrar contraseña'
    );

    passwordToggle.innerHTML = icon(
      visible ? faEyeSlash : faEye
    ).html.join('');
  }

  function handlePasswordToggle() {
    if (disposed || submitting) {
      return;
    }

    setPasswordVisibility(
      password.type === 'password'
    );
  }

  // ------------------------------------------------
  // Form validation
  // ------------------------------------------------

  function validateForm() {
    clearFieldError(
      identifier,
      identifierError
    );

    clearFieldError(
      password,
      passwordError
    );

    let firstInvalidField = null;

    if (!identifier.value.trim()) {
      showFieldError(
        identifier,
        identifierError,
        'Introduce tu número de nómina o correo electrónico.'
      );

      firstInvalidField = identifier;

    } else {
      try {
        normalizeIdentifier(
          identifier.value
        );

      } catch {
        showFieldError(
          identifier,
          identifierError,
          'Introduce un número de nómina o correo electrónico válido.'
        );

        firstInvalidField = identifier;
      }
    }

    if (password.value.length === 0) {
      showFieldError(
        password,
        passwordError,
        'Introduce tu contraseña.'
      );

      firstInvalidField ??= password;
    }

    if (firstInvalidField) {
      firstInvalidField.focus();

      return false;
    }

    return true;
  }

  // ------------------------------------------------
  // Authentication
  // ------------------------------------------------

  async function handleSubmit(event) {
    event.preventDefault();

    if (submitting || disposed) {
      return;
    }

    clearError();

    if (!validateForm()) {
      return;
    }

    const loginIdentifier =
      identifier.value.trim();

    const loginPassword =
      password.value;

    setPasswordVisibility(false);

    setLoading(true);

    let authenticated = false;

    try {
      await authService.signIn(
        loginIdentifier,
        loginPassword
      );

      authenticated = true;

      // Session navigation is managed centrally.
      // Future security guards will determine
      // the authorized destination.

    } catch (error) {
      if (!disposed) {
        showError(
          getAuthErrorMessage(error)
        );
      }

    } finally {
      if (!disposed) {
        password.value = '';

        setPasswordVisibility(false);

        setLoading(false);

        if (!authenticated) {
          password.focus();
        }
      }
    }
  }

  // ------------------------------------------------
  // Input handlers
  // ------------------------------------------------

  function handleIdentifierInput() {
    clearFieldError(
      identifier,
      identifierError
    );

    clearError();
  }

  function handlePasswordInput() {
    clearFieldError(
      password,
      passwordError
    );

    clearError();
  }

  // ------------------------------------------------
  // Password assistance
  // ------------------------------------------------

  async function handleAssistanceClick() {
    if (
      disposed ||
      submitting ||
      assistanceModal
    ) {
      return;
    }

    setPasswordVisibility(false);

    try {
      assistanceModal =
        createPasswordAssistanceModal();

      await assistanceModal.open();

    } catch (error) {
      console.error(
        '[Natural Labs OS] Password assistance error:',
        error
      );

      if (!disposed) {
        showError(
          'No se pudo abrir la ventana de asistencia.'
        );
      }

    } finally {
      assistanceModal?.destroy();

      assistanceModal = null;
    }
  }

  // ------------------------------------------------
  // Event registration
  // ------------------------------------------------

  form.addEventListener(
    'submit',
    handleSubmit
  );

  identifier.addEventListener(
    'input',
    handleIdentifierInput
  );

  password.addEventListener(
    'input',
    handlePasswordInput
  );

  passwordToggle.addEventListener(
    'click',
    handlePasswordToggle
  );

  assistanceButton.addEventListener(
    'click',
    handleAssistanceClick
  );

  // ------------------------------------------------
  // Page cleanup
  // --------------------------------------------------

  return function cleanup() {
    disposed = true;

    assistanceModal?.destroy();

    assistanceModal = null;

    password.value = '';

    setPasswordVisibility(false);

    form.removeEventListener(
      'submit',
      handleSubmit
    );

    identifier.removeEventListener(
      'input',
      handleIdentifierInput
    );

    password.removeEventListener(
      'input',
      handlePasswordInput
    );

    passwordToggle.removeEventListener(
      'click',
      handlePasswordToggle
    );

    assistanceButton.removeEventListener(
      'click',
      handleAssistanceClick
    );
  };
}
