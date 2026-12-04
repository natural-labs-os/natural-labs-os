/**
 * Natural Labs OS
 * Enterprise Operations System
 *
 * Layout — Application
 */

// --------------------------------------------------
// Configuration
// --------------------------------------------------

export const APP_LAYOUT_BREAKPOINTS = Object.freeze({
  MOBILE: 768,
  DESKTOP: 1200,
});

export const APP_LAYOUT_SELECTORS = Object.freeze({
  NAVIGATION: '[data-app-navigation]',
  OUTLET: '[data-app-outlet]',
});

// --------------------------------------------------
// Render application layout
// --------------------------------------------------

export function renderAppLayout() {
  const layout = document.createElement('div');

  layout.className = 'app-layout';

  layout.dataset.sidebarMode = 'expanded';
  layout.dataset.sidebarState = 'closed';

  layout.innerHTML = `
    <div
      class="app-layout__navigation"
      data-app-navigation
    ></div>

    <main
      id="router-outlet"
      class="app-layout__content"
      data-app-outlet
      tabindex="-1"
    ></main>
  `;

  return layout;
}

// --------------------------------------------------
// Validation
// --------------------------------------------------

function assertAppLayout(layout) {
  if (
    !(layout instanceof HTMLElement) ||
    !layout.classList.contains('app-layout')
  ) {
    throw new TypeError(
      'app-layout/invalid-layout'
    );
  }
}

// --------------------------------------------------
// Layout references
// --------------------------------------------------

export function getAppLayoutElements(layout) {
  assertAppLayout(layout);

  const navigation = layout.querySelector(
    APP_LAYOUT_SELECTORS.NAVIGATION
  );

  const outlet = layout.querySelector(
    APP_LAYOUT_SELECTORS.OUTLET
  );

  if (!navigation || !outlet) {
    throw new Error(
      'app-layout/missing-elements'
    );
  }

  return Object.freeze({
    layout,
    navigation,
    outlet,
  });
}

// --------------------------------------------------
// Mount navigation
// --------------------------------------------------

export function setAppLayoutNavigation(
  layout,
  component
) {
  assertAppLayout(layout);

  if (!(component instanceof Node)) {
    throw new TypeError(
      'app-layout/invalid-navigation'
    );
  }

  const navigation = layout.querySelector(
    APP_LAYOUT_SELECTORS.NAVIGATION
  );

  if (!navigation) {
    throw new Error(
      'app-layout/navigation-not-found'
    );
  }

  navigation.replaceChildren(component);
}

// --------------------------------------------------
// Sidebar mode
// --------------------------------------------------

export function setAppLayoutSidebarMode(
  layout,
  mode
) {
  assertAppLayout(layout);

  if (
    mode !== 'expanded' &&
    mode !== 'collapsed'
  ) {
    throw new Error(
      'app-layout/invalid-sidebar-mode'
    );
  }

  layout.dataset.sidebarMode = mode;
}

// --------------------------------------------------
// Mobile navigation state
// --------------------------------------------------

export function setAppLayoutSidebarOpen(
  layout,
  open
) {
  assertAppLayout(layout);

  layout.dataset.sidebarState =
    open ? 'open' : 'closed';
}

export function isAppLayoutSidebarOpen(layout) {
  assertAppLayout(layout);

  return layout.dataset.sidebarState === 'open';
}

export function toggleAppLayoutSidebar(layout) {
  setAppLayoutSidebarOpen(
    layout,
    !isAppLayoutSidebarOpen(layout)
  );
}

// --------------------------------------------------
// Clear content
// --------------------------------------------------

export function clearAppLayoutContent(layout) {
  assertAppLayout(layout);

  layout
    .querySelector(APP_LAYOUT_SELECTORS.OUTLET)
    ?.replaceChildren();
}