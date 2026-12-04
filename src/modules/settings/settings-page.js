
/**
 * Natural Labs OS
 * Enterprise Operations System
 *
 * Module — Personal Settings
 */

import {
  icon,
} from '@fortawesome/fontawesome-svg-core';

import {
  faPalette,
  faShieldHalved,
  faKey,
} from '@fortawesome/free-solid-svg-icons';

import {
  themeManager,
} from '../../core/theme-manager.js';

// --------------------------------------------------
// Theme options
// --------------------------------------------------

const THEME_OPTIONS = Object.freeze([
  Object.freeze({
    value: 'system',
    label: 'Automático',
  }),

  Object.freeze({
    value: 'light',
    label: 'Claro',
  }),

  Object.freeze({
    value: 'dark',
    label: 'Oscuro',
  }),
]);

// --------------------------------------------------
// Render theme options
// --------------------------------------------------

function renderThemeOptions() {
  return THEME_OPTIONS
    .map((option) => `
      <label
        class="card__actions"
        for="theme-${option.value}"
      >
        <input
          id="theme-${option.value}"
          type="radio"
          name="theme-preference"
          value="${option.value}"
        >

        <span>${option.label}</span>
      </label>
    `)
    .join('');
}

// --------------------------------------------------
// Appearance card
// --------------------------------------------------

function renderAppearanceCard() {
  return `
    <section
      class="card"
      aria-labelledby="appearance-title"
    >

      <div class="card__header">

        <div
          class="card__icon"
          aria-hidden="true"
        >
          ${icon(faPalette).html.join('')}
        </div>

        <div class="card__heading">

          <h2
            id="appearance-title"
            class="card__title"
          >
            Apariencia
          </h2>

          <p class="card__subtitle">
            Personaliza la apariencia del sistema.
          </p>

        </div>

      </div>

      <div class="card__body">

        <div class="form-field">

          <p
            id="theme-preference-label"
            class="form-field__label"
          >
            Tema del sistema
          </p>

          <div
            class="form"
            role="group"
            aria-labelledby="theme-preference-label"
            aria-describedby="theme-preference-hint"
          >

            ${renderThemeOptions()}

          </div>

          <p
            id="theme-preference-hint"
            class="form-field__hint"
          >
            La opción automática utiliza las
            preferencias de tu dispositivo.
          </p>

          <p
            class="form-field__error"
            data-theme-error
            role="alert"
            hidden
          ></p>

        </div>

      </div>

    </section>
  `;
}

// --------------------------------------------------
// Security card
// --------------------------------------------------

function renderSecurityCard() {
  return `
    <section
      class="card"
      aria-labelledby="security-title"
    >

      <div class="card__header">

        <div
          class="card__icon"
          aria-hidden="true"
        >
          ${icon(faShieldHalved).html.join('')}
        </div>

        <div class="card__heading">

          <h2
            id="security-title"
            class="card__title"
          >
            Seguridad
          </h2>

          <p class="card__subtitle">
            Administra la contraseña de tu
            cuenta personal.
          </p>

        </div>

      </div>

      <div class="card__footer">

        <a
          class="btn btn--secondary"
          href="/change-password"
          data-link
        >
          <span
            class="btn__icon"
            aria-hidden="true"
          >
            ${icon(faKey).html.join('')}
          </span>

          <span>Cambiar contraseña</span>
        </a>

      </div>

    </section>
  `;
}

// --------------------------------------------------
// Settings page
// --------------------------------------------------

export function renderSettingsPage() {
  const page =
    document.createElement('section');

  page.className =
    'settings-page animate-fade-up';

  page.innerHTML = `
    <div class="form">

      <header class="form-field">

        <h1>Configuración</h1>

        <p>
          Personaliza tu experiencia en Natural Labs OS.
        </p>

      </header>

      <div class="card-grid">

        ${renderAppearanceCard()}

        ${renderSecurityCard()}

      </div>

    </div>
  `;

  return page;
}

// --------------------------------------------------
// Settings lifecycle
// --------------------------------------------------

export function mountSettingsPage(page) {
  const themeInputs = Array.from(
    page.querySelectorAll(
      'input[name="theme-preference"]'
    )
  );

  const feedback = page.querySelector(
    '[data-theme-error]'
  );

  // ------------------------------------------------
  // Synchronize theme preference
  // ------------------------------------------------

  const synchronizeTheme = () => {
    const preference =
      themeManager.getPreference();

    for (const input of themeInputs) {
      input.checked =
        input.value === preference;
    }
  };

  // ------------------------------------------------
  // Theme feedback
  // ------------------------------------------------

  const clearFeedback = () => {
    feedback.textContent = '';

    feedback.hidden = true;
  };

  const showFeedback = (message) => {
    feedback.textContent = message;

    feedback.hidden = false;
  };

  // ------------------------------------------------
  // Theme change
  // ------------------------------------------------

  const handleThemeChange = (event) => {
    const input = event.currentTarget;

    if (!input.checked) {
      return;
    }

    clearFeedback();

    try {
      themeManager.setTheme(input.value);

      synchronizeTheme();

    } catch (error) {
      synchronizeTheme();

      showFeedback(
        'No se pudo actualizar la apariencia.'
      );

      console.error(
        '[Natural Labs OS] Theme update failed:',
        error
      );
    }
  };

  // ------------------------------------------------
  // Register listeners
  // ------------------------------------------------

  synchronizeTheme();

  for (const input of themeInputs) {
    input.addEventListener(
      'change',
      handleThemeChange
    );
  }

  const unsubscribe =
    themeManager.subscribe(
      synchronizeTheme
    );

  // ------------------------------------------------
  // Cleanup
  // ------------------------------------------------

  return () => {
    for (const input of themeInputs) {
      input.removeEventListener(
        'change',
        handleThemeChange
      );
    }

    unsubscribe?.();
  };
}
