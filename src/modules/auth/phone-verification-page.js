
/**
 * Natural Labs OS
 * Enterprise Operations System
 *
 * Phone Verification Module
 */

import { phoneService } from '../../services/phone-service.js';
import { authService } from '../../services/auth-service.js';

// --------------------------------------------------
// Error messages
// --------------------------------------------------

function getPhoneErrorMessage(error) {
  const code = error?.code ?? error?.message;

  const messages = {
    'auth/invalid-phone-number':
      'Introduce un número telefónico válido.',

    'auth/invalid-verification-code':
      'El código de verificación es incorrecto.',

    'auth/code-expired':
      'El código ha expirado. Solicita uno nuevo.',

    'auth/session-expired':
      'La verificación ha expirado.',

    'auth/credential-already-in-use':
      'El teléfono está vinculado a otra cuenta.',

    'auth/provider-already-linked':
      'Tu cuenta ya tiene un teléfono vinculado.',

    'auth/invalid-credential':
      'La contraseña actual es incorrecta.',

    'auth/wrong-password':
      'La contraseña actual es incorrecta.',

    'auth/too-many-requests':
      'Demasiadas solicitudes. Intenta más tarde.',

    'auth/network-request-failed':
      'Comprueba tu conexión a internet.',

    'auth/quota-exceeded':
      'El servicio de verificación no está disponible.',

    'auth/session-changed':
      'Tu sesión ha cambiado. Inicia sesión nuevamente.',
  };

  return messages[code] ??
    'No se pudo completar la verificación.';
}

// --------------------------------------------------
// Render
// --------------------------------------------------

export function renderPhoneVerificationPage() {
  const page = document.createElement('section');

  page.className = 'phone-verification-page';

  page.innerHTML = `
    <h1>Verificar teléfono</h1>

    <p>
      Vincula tu número telefónico para recuperar
      tu contraseña de forma segura.
    </p>

    <form class="form" id="phone-request-form">

      <div class="form-field">
        <label for="phone-number">
          Número telefónico
        </label>

        <input
          class="form-input"
          id="phone-number"
          name="phone"
          type="tel"
          autocomplete="tel"
          placeholder="+502"
          required
        >
      </div>

      <div class="form-field">
        <label for="phone-current-password">
          Contraseña actual
        </label>

        <input
          class="form-input"
          id="phone-current-password"
          name="password"
          type="password"
          autocomplete="current-password"
          required
        >
      </div>

      <div id="phone-recaptcha"></div>

      <button
        class="button button--primary"
        type="submit"
      >
        Enviar código
      </button>

    </form>

    <form
      class="form"
      id="phone-confirm-form"
      hidden
    >

      <div class="form-field">
        <label for="phone-verification-code">
          Código de verificación
        </label>

        <input
          class="form-input"
          id="phone-verification-code"
          name="code"
          type="text"
          inputmode="numeric"
          autocomplete="one-time-code"
          pattern="[0-9]{6}"
          maxlength="6"
          placeholder="000000"
          required
        >
      </div>

      <button
        class="button button--primary"
        type="submit"
      >
        Verificar teléfono
      </button>

      <button
        class="button button--secondary"
        id="phone-restart"
        type="button"
      >
        Solicitar otro código
      </button>

    </form>

    <p
      id="phone-feedback"
      role="status"
      aria-live="polite"
    ></p>

    <a
      id="phone-continue"
      href="/change-password"
      data-link
      hidden
    >
      Continuar al cambio de contraseña
    </a>

    <a href="/home" data-link>
      Volver al inicio
    </a>
  `;

  return page;
}

// --------------------------------------------------
// Mount
// --------------------------------------------------

export function mountPhoneVerificationPage(page) {
  const requestForm =
    page.querySelector('#phone-request-form');

  const confirmForm =
    page.querySelector('#phone-confirm-form');

  const recaptchaContainer =
    page.querySelector('#phone-recaptcha');

  const feedback =
    page.querySelector('#phone-feedback');

  const continueLink =
    page.querySelector('#phone-continue');

  const restartButton =
    page.querySelector('#phone-restart');

  const passwordInput =
    page.querySelector('#phone-current-password');

  let disposed = false;
  let busy = false;

  // ------------------------------------------------
  // Feedback
  // ------------------------------------------------

  function showFeedback(message, type = 'info') {
    if (disposed) return;

    feedback.textContent = message;
    feedback.dataset.type = type;
  }

  // ------------------------------------------------
  // Loading state
  // ------------------------------------------------

  function setBusy(value) {
    busy = value;

    if (disposed) return;

    const controls = page.querySelectorAll(
      'input, button'
    );

    controls.forEach((control) => {
      control.disabled = value;
    });

    page.setAttribute(
      'aria-busy',
      String(value)
    );
  }

  // ------------------------------------------------
  // Completed state
  // ------------------------------------------------

  function showCompleted() {
    requestForm.hidden = true;
    confirmForm.hidden = true;

    continueLink.hidden = false;

    showFeedback(
      'Tu teléfono está vinculado correctamente.',
      'success'
    );
  }

  // ------------------------------------------------
  // Request code
  // ------------------------------------------------

  async function handleRequest(event) {
    event.preventDefault();

    if (busy || disposed) return;

    const data = new FormData(requestForm);

    const phoneNumber =
      String(data.get('phone') ?? '');

    const currentPassword =
      String(data.get('password') ?? '');

    setBusy(true);

    showFeedback(
      'Solicitando código de verificación...'
    );

    try {
      await phoneService.requestLinkCode({
        phoneNumber,
        currentPassword,
        container: recaptchaContainer,
      });

      if (disposed) {
        phoneService.cancelVerification();
        return;
      }

      passwordInput.value = '';

      requestForm.hidden = true;
      confirmForm.hidden = false;

      showFeedback(
        'Introduce tu código de verificación.'
      );

    } catch (error) {
      showFeedback(
        getPhoneErrorMessage(error),
        'error'
      );

    } finally {
      setBusy(false);

      if (disposed) {
        phoneService.cancelVerification();
      }
    }
  }

  // ------------------------------------------------
  // Confirm code
  // ------------------------------------------------

  async function handleConfirm(event) {
    event.preventDefault();

    if (busy || disposed) return;

    const data = new FormData(confirmForm);

    const code = String(data.get('code') ?? '');

    setBusy(true);

    showFeedback('Verificando teléfono...');

    try {
      const result =
        await phoneService.confirmLinkCode(code);

      if (disposed) return;

      const currentUser =
        authService.getCurrentUser();

      if (currentUser?.uid !== result.uid) {
        throw new Error('auth/session-changed');
      }

      confirmForm.reset();

      showCompleted();

    } catch (error) {
      showFeedback(
        getPhoneErrorMessage(error),
        'error'
      );

    } finally {
      setBusy(false);

      if (disposed) {
        phoneService.cancelVerification();
      }
    }
  }

  // ------------------------------------------------
  // Restart verification
  // ------------------------------------------------

  function handleRestart() {
    if (busy || disposed) return;

    phoneService.cancelVerification();

    confirmForm.reset();

    confirmForm.hidden = true;
    requestForm.hidden = false;

    showFeedback(
      'Puedes solicitar un nuevo código.'
    );
  }

  // ------------------------------------------------
  // Initial state
  // ------------------------------------------------

  if (phoneService.getLinkedPhoneNumber()) {
    showCompleted();
  }

  // ------------------------------------------------
  // Events
  // ------------------------------------------------

  requestForm.addEventListener(
    'submit',
    handleRequest
  );

  confirmForm.addEventListener(
    'submit',
    handleConfirm
  );

  restartButton.addEventListener(
    'click',
    handleRestart
  );

  // ------------------------------------------------
  // Cleanup
  // ------------------------------------------------

  return () => {
    disposed = true;

    passwordInput.value = '';

    requestForm.removeEventListener(
      'submit',
      handleRequest
    );

    confirmForm.removeEventListener(
      'submit',
      handleConfirm
    );

    restartButton.removeEventListener(
      'click',
      handleRestart
    );

    phoneService.cancelVerification();
  };
}
