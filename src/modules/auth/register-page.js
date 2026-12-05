
/**
 * Natural Labs OS
 * Enterprise Operations System
 *
 * Module — Collaborator Registration
 */

import { authService } from '../../services/auth-service.js';

import { icon } from '@fortawesome/fontawesome-svg-core';

import {
  faLock,
  faEye,
  faEyeSlash,
  faUserPlus,
  faSpinner,
} from '@fortawesome/free-solid-svg-icons';

import {
  authConfig,
  validatePassword,
  getAuthErrorMessage,
} from '../../config/auth-config.js';

import {
  getRoleLabel,
} from '../../config/roles-config.js';

import {
  getInvitationTokenFromUrl,
  getInvitationErrorMessage,
} from '../../config/invitation-config.js';

import {
  invitationService,
} from '../../services/invitation-service.js';

// --------------------------------------------------
// Page rendering
// --------------------------------------------------

export function renderRegisterPage() {
  const page = document.createElement('section');

  page.className =
    'register-page animate-fade-up';

  page.innerHTML = `
    <div class="form">

      <header class="form-field">

        <h1>Completa tu registro</h1>

        <p>
          Establece tus credenciales para formar
          parte del equipo de Natural Labs.
        </p>

      </header>

      <p
        class="form-field__hint"
        data-register-status
        role="status"
        aria-live="polite"
      >
        Validando invitación...
      </p>

      <p
        class="form-field__error"
        data-register-error
        role="alert"
        hidden
      ></p>

      <form
        class="form"
        data-register-form
        hidden
        style="display: none"
        novalidate
      >

        <section class="card">

          <header class="card__header">

            <div class="card__heading">

              <h2 class="card__title">
                Información empresarial
              </h2>

              <p class="card__subtitle">
                Datos asignados por tu administrador.
              </p>

            </div>

          </header>

          <div class="card__body form">

            <div class="form-field">

              <label
                class="form-field__label"
                for="register-name"
              >
                Nombre completo
              </label>

              <input
                id="register-name"
                class="form-input"
                type="text"
                data-register-name
                readonly
              >

            </div>

            <div class="form-field">

              <label
                class="form-field__label"
                for="register-identifier"
                data-register-identifier-label
              >
                Número de nómina
              </label>

              <input
                id="register-identifier"
                class="form-input"
                type="text"
                autocomplete="username"
                data-register-identifier
                readonly
              >

            </div>

            <div class="form-field">

              <label
                class="form-field__label"
                for="register-role"
              >
                Rol empresarial
              </label>

              <input
                id="register-role"
                class="form-input"
                type="text"
                data-register-role
                readonly
              >

            </div>

          </div>

        </section>

        <div class="form-field">

          <label
            class="form-field__label"
            for="register-password"
          >
            Nueva contraseña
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
              id="register-password"
              name="password"
              class="form-input"
              type="password"
              autocomplete="new-password"
              autocapitalize="none"
              spellcheck="false"
              aria-describedby="
                register-password-hint
                register-password-error
              "
              placeholder="Establece tu contraseña"
              required
            >

            <button
              class="input-group__action"
              type="button"
              data-password-toggle
              aria-label="Mostrar contraseña"
              aria-controls="register-password"
            >
              ${icon(faEye).html.join('')}
            </button>

          </div>

          <p
            id="register-password-hint"
            class="form-field__hint"
          >
            Utiliza al menos
            ${authConfig.password.minLength}
            caracteres.
          </p>

          <p
            id="register-password-error"
            class="form-field__error"
            hidden
          ></p>

        </div>

        <div class="form-field">

          <label
            class="form-field__label"
            for="register-confirm-password"
          >
            Confirmar contraseña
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
              id="register-confirm-password"
              name="confirmPassword"
              class="form-input"
              type="password"
              autocomplete="new-password"
              autocapitalize="none"
              spellcheck="false"
              aria-describedby="register-confirm-error"
              placeholder="Repite tu contraseña"
              required
            >

            <button
              class="input-group__action"
              type="button"
              data-confirm-toggle
              aria-label="Mostrar contraseña"
              aria-controls="register-confirm-password"
            >
              ${icon(faEye).html.join('')}
            </button>

          </div>

          <p
            id="register-confirm-error"
            class="form-field__error"
            hidden
          ></p>

        </div>

        <p
          class="form-field__hint"
          data-register-preview
        >
          Conserva tu número de nómina o correo para iniciar sesión.
        </p>

        <button
          class="btn btn--accent btn--block"
          type="submit"
          data-register-button
        >

          <span
            class="btn__icon"
            aria-hidden="true"
          >
            ${icon(faUserPlus).html.join('')}
          </span>

          <span
            class="btn__spinner animate-spin"
            aria-hidden="true"
          >
            ${icon(faSpinner).html.join('')}
          </span>

          <span>
            Completar registro
          </span>

        </button>

      </form>

      <a
        href="/"
        class="btn btn--ghost btn--block"
        data-link
      >
        Volver al inicio de sesión
      </a>

    </div>
  `;

  return page;
}

// --------------------------------------------------
// Page lifecycle
// --------------------------------------------------

export function mountRegisterPage(page) {

  const form = page.querySelector(
    '[data-register-form]'
  );

  const statusOutput = page.querySelector(
    '[data-register-status]'
  );

  const errorOutput = page.querySelector(
    '[data-register-error]'
  );

  const nameInput = page.querySelector(
    '[data-register-name]'
  );

  const identifierInput = page.querySelector(
    '[data-register-identifier]'
  );

  const identifierLabel = page.querySelector(
    '[data-register-identifier-label]'
  );

  const roleInput = page.querySelector(
    '[data-register-role]'
  );

  const password = form.elements.password;

  const confirmation =
    form.elements.confirmPassword;

  const passwordToggle = page.querySelector(
    '[data-password-toggle]'
  );

  const confirmationToggle = page.querySelector(
    '[data-confirm-toggle]'
  );

  const passwordError = page.querySelector(
    '#register-password-error'
  );

  const confirmationError = page.querySelector(
    '#register-confirm-error'
  );

  const submitButton = page.querySelector(
    '[data-register-button]'
  );

  const controller = new AbortController();

  const listenerOptions = {
    signal: controller.signal,
  };

  let disposed = false;

  let invitation = null;
  let submitting = false;
  let registrationComplete = false;

  // ------------------------------------------------
  // Visibility
  // ------------------------------------------------

  function setVisible(element, visible) {
    element.hidden = !visible;

    if (visible) {
      element.style.removeProperty('display');

    } else {
      element.style.display = 'none';
    }
  }

  // ------------------------------------------------
  // General feedback
  // ------------------------------------------------

  function showStatus(message = '') {
    statusOutput.textContent = message;

    setVisible(
      statusOutput,
      Boolean(message)
    );
  }

  function showError(message = '') {
    errorOutput.textContent = message;

    setVisible(
      errorOutput,
      Boolean(message)
    );
  }

  // ------------------------------------------------
  // Field feedback
  // ------------------------------------------------

  function clearFieldError(field, output) {
    field.removeAttribute('aria-invalid');

    output.textContent = '';

    output.hidden = true;
  }

  function showFieldError(
    field,
    output,
    message
  ) {
    field.setAttribute(
      'aria-invalid',
      'true'
    );

    output.textContent = message;

    output.hidden = false;
  }

  // ------------------------------------------------
  // Password visibility
  // ------------------------------------------------

  function setPasswordVisibility(
    field,
    button,
    visible
  ) {
    field.type = visible
      ? 'text'
      : 'password';

    button.setAttribute(
      'aria-label',
      visible
        ? 'Ocultar contraseña'
        : 'Mostrar contraseña'
    );

    button.innerHTML = icon(
      visible ? faEyeSlash : faEye
    ).html.join('');
  }

  // ------------------------------------------------
  // Form validation
  // ------------------------------------------------

  function validateForm() {
    clearFieldError(
      password,
      passwordError
    );

    clearFieldError(
      confirmation,
      confirmationError
    );

    try {
      validatePassword(password.value);

    } catch (error) {
      showFieldError(
        password,
        passwordError,
        getAuthErrorMessage(error)
      );

      password.focus();

      return false;
    }

    if (!confirmation.value) {
      showFieldError(
        confirmation,
        confirmationError,
        'Confirma tu contraseña.'
      );

      confirmation.focus();

      return false;
    }

    if (
      password.value !==
      confirmation.value
    ) {
      showFieldError(
        confirmation,
        confirmationError,
        'Las contraseñas no coinciden.'
      );

      confirmation.focus();

      return false;
    }

    return true;
  }

  // ------------------------------------------------
  // Render invitation information
  // ------------------------------------------------

  function renderInvitation(data) {
    nameInput.value =
      data.displayName;

    identifierLabel.textContent =
      data.employeeNumber === null
        ? 'Correo electrónico'
        : 'Número de nómina';

    identifierInput.value =
      data.employeeNumber ??
      data.email;

    roleInput.value =
      getRoleLabel(data.role);

    setVisible(form, true);

    submitButton.disabled = false;

    showStatus();
  }

  // ------------------------------------------------
  // Initialize invitation
  // ------------------------------------------------

  async function initialize() {

    submitButton.disabled = true;

    showError();

    showStatus(
      'Validando invitación...'
    );

    try {
      const token =
        getInvitationTokenFromUrl();

      if (!token) {
        throw new Error(
          'invitation/invalid-token'
        );
      }

      const data =
        await invitationService
          .getAvailableInvitation(token);

      if (disposed) {
        return;
      }

      invitation = data;

      renderInvitation(invitation);

    } catch (error) {

      if (disposed) {
        return;
      }

      showStatus();

      setVisible(form, false);

      const code =
        error?.code ??
        error?.message;

      if (code === 'permission-denied') {
        showError(
          'La invitación no está disponible. ' +
          'Comunícate con tu administrador.'
        );

        return;
      }

      showError(
        getInvitationErrorMessage(error)
      );
    }
  }

  // ------------------------------------------------
  // Complete registration
  // ------------------------------------------------

  function setLoading(value) {
    submitting = value;
    password.disabled = value;
    confirmation.disabled = value;
    passwordToggle.disabled = value;
    confirmationToggle.disabled = value;
    submitButton.disabled = value || registrationComplete;
    submitButton.classList.toggle('btn--loading', value);
    form.setAttribute('aria-busy', String(value));
  }

  async function handleSubmit(event) {
    event.preventDefault();

    if (disposed || submitting || registrationComplete || !invitation) {
      return;
    }

    showError();

    if (!validateForm()) {
      return;
    }

    const token = getInvitationTokenFromUrl();
    if (!token) {
      showError('El enlace de invitación no es válido.');
      return;
    }

    const secret = password.value;

    setPasswordVisibility(password, passwordToggle, false);
    setPasswordVisibility(confirmation, confirmationToggle, false);

    setLoading(true);
    showStatus('Completando tu registro...');

    try {
      const result = await invitationService.registerCollaborator(token, secret);

      registrationComplete = true;

      if (disposed) {
        return;
      }

      password.value = '';
      confirmation.value = '';
      setVisible(form, false);
      showStatus('Registro completado. Iniciando sesión...');

      try {
        // Avoid switching another active account in the same browser.
        if (authService.isAuthenticated()) {
          throw new Error('auth/already-authenticated');
        }

        await authService.signIn(result.identifier, secret);

        if (!disposed) {
          showStatus('Registro completado. Ya puedes iniciar sesión.');
        }
      } catch {
        if (!disposed) {
          showStatus('Registro completado. Vuelve al inicio de sesión e ingresa con tus nuevas credenciales.');
        }
      }

    } catch (error) {
      if (disposed) {
        return;
      }

      showStatus();

      const code = error?.code ?? error?.message;

      if (code === 'invitation/registration-incomplete') {
        registrationComplete = true;
        setVisible(form, false);
        showError('No pudimos confirmar el registro empresarial. Comunícate con tu administrador antes de volver a intentarlo.');
      } else if (code === 'invitation/identity-unavailable') {
        registrationComplete = true;
        setVisible(form, false);
        showError('La identidad no está disponible. Comunícate con tu administrador. No se ha vinculado ninguna cuenta existente.');
      } else if (code === 'permission-denied') {
        setVisible(form, false);
        registrationComplete = true;
        showError('La invitación no está disponible. Solicita ayuda a tu administrador.');
      } else if (typeof code === 'string' && code.startsWith('auth/')) {
        showError(getAuthErrorMessage(error));
      } else {
        showError(getInvitationErrorMessage(error));
      }

    } finally {
      if (!disposed) {
        password.value = '';
        confirmation.value = '';
        setLoading(false);
      }
    }
  }

  // ------------------------------------------------
  // Event registration
  // ------------------------------------------------

  passwordToggle.addEventListener(
    'click',
    () => {
      setPasswordVisibility(
        password,
        passwordToggle,
        password.type === 'password'
      );
    },
    listenerOptions
  );

  confirmationToggle.addEventListener(
    'click',
    () => {
      setPasswordVisibility(
        confirmation,
        confirmationToggle,
        confirmation.type === 'password'
      );
    },
    listenerOptions
  );

  password.addEventListener(
    'input',
    () => {
      clearFieldError(
        password,
        passwordError
      );
    },
    listenerOptions
  );

  confirmation.addEventListener(
    'input',
    () => {
      clearFieldError(
        confirmation,
        confirmationError
      );
    },
    listenerOptions
  );

  form.addEventListener(
    'submit',
    handleSubmit,
    listenerOptions
  );

  void initialize();

  // ------------------------------------------------
  // Page cleanup
  // ------------------------------------------------

  return function cleanup() {
    disposed = true;

    controller.abort();

    invitation = null;

    password.value = '';

    confirmation.value = '';
  };
}
