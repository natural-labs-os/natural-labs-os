
/**
 * Natural Labs OS
 * Enterprise Operations System
 *
 * Shared Authentication Layout
 */

// --------------------------------------------------
// Layout modes
// --------------------------------------------------

export const AUTH_LAYOUT_MODES = Object.freeze({
  AUTHENTICATION: 'authentication',
  APPLICATION: 'application',
});

// --------------------------------------------------
// Layout rendering
// --------------------------------------------------

export function renderAuthLayout() {
  const layout = document.createElement('main');

  layout.className = 'auth-layout';

  layout.dataset.layoutMode =
    AUTH_LAYOUT_MODES.AUTHENTICATION;

  layout.innerHTML = `
    <aside
      class="auth-layout__brand"
      aria-label="Natural Labs OS"
    >

      <div class="auth-layout__identity">

        <span
          class="auth-layout__brand-mark"
          aria-hidden="true"
        >
          NL
        </span>

        <div class="auth-layout__identity-text">

          <span class="auth-layout__brand-name">
            Natural Labs OS
          </span>

          <span class="auth-layout__brand-caption">
            Enterprise Operations System
          </span>

        </div>

      </div>

      <div class="auth-layout__presentation">

        <p class="auth-layout__headline">
          Conectamos personas y
          <span>operaciones.</span>
        </p>

        <p class="auth-layout__description">
          Sistema interno de gestión empresarial.
        </p>

      </div>

      <footer class="auth-layout__brand-footer">
        Natural Labs Organic S.A.
      </footer>

    </aside>

    <div class="auth-layout__content">

      <div class="auth-layout__container">

        <div
          id="router-outlet"
          class="auth-layout__outlet"
        ></div>

        <footer class="auth-layout__footer">
          Acceso exclusivo para personal autorizado.
        </footer>

      </div>

    </div>
  `;

  return layout;
}

// --------------------------------------------------
// Layout mode
// --------------------------------------------------

export function setAuthLayoutMode(layout, mode) {
  if (!(layout instanceof HTMLElement)) {
    return;
  }

  if (!Object.values(AUTH_LAYOUT_MODES).includes(mode)) {
    throw new Error(
      '[Natural Labs OS] Invalid layout mode.'
    );
  }

  layout.dataset.layoutMode = mode;
}
