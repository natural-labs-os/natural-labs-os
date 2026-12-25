import { foodRequest } from '../services/food-service.js';
import { setFoodNavigationAccess } from '../config/navigation-config.js';
/**
 * Natural Labs OS
 * Enterprise Operations System
 *
 * Core — Application Shell Controller
 */

import {
  APP_LAYOUT_BREAKPOINTS,
  setAppLayoutNavigation,
  setAppLayoutSidebarMode,
  setAppLayoutSidebarOpen,
  isAppLayoutSidebarOpen,
} from '../layouts/app-layout.js';

import {
  renderSidebar,
  setSidebarActivePath,
  setSidebarCollapsed,
  setSidebarMobileOpen,
  setSidebarBusy,
} from '../components/sidebar.js';

// --------------------------------------------------
// Configuration
// --------------------------------------------------

const STORAGE_KEY = 'nlos:sidebar-mode';

export const SIDEBAR_MODES = Object.freeze({
  EXPANDED: 'expanded',
  COLLAPSED: 'collapsed',
});

// --------------------------------------------------
// Application Shell Controller
// --------------------------------------------------

class AppShellController {

  #layout = null;
  #container = null;

  #sidebar = null;
  #profile = null;
  #foodTimer = null;
  #foodAccess = false;
  #foodRequestId = 0;

  #currentPath = '/home';

  #mode = SIDEBAR_MODES.EXPANDED;

  #desktopMedia = null;
  #mobileMedia = null;

  #previousFocus = null;
  #removeListeners = null;

  #busy = false;
  #initialized = false;

  // ------------------------------------------------
  // Initialization
  // ------------------------------------------------

  init({ layout } = {}) {
    if (this.#initialized) {
      if (this.#layout === layout) {
        return;
      }

      this.destroy();
    }

    if (
      !(layout instanceof HTMLElement) ||
      !layout.classList.contains('app-layout')
    ) {
      throw new TypeError(
        'app-shell/invalid-layout'
      );
    }

    this.#layout = layout;

    this.#container = layout.querySelector(
      '[data-app-navigation]'
    );

    if (!this.#container) {
      throw new Error(
        'app-shell/navigation-not-found'
      );
    }

    this.#desktopMedia = window.matchMedia(
      `(min-width: ${APP_LAYOUT_BREAKPOINTS.DESKTOP}px)`
    );

    this.#mobileMedia = window.matchMedia(
      `(max-width: ${APP_LAYOUT_BREAKPOINTS.MOBILE - 0.02}px)`
    );

    this.#mode = this.#readPreference();

    this.#initialized = true;

    this.#registerListeners();

    this.#applyMode();
  }

  // ------------------------------------------------
  // Profile synchronization
  // ------------------------------------------------

  setProfile(profile, foodRefresh = false) {
    this.#assertInitialized();

    if (!profile) {
      this.clear();
      return;
    }

    if (
      this.#profile === profile &&
      this.#sidebar && !foodRefresh
    ) {
      return;
    }

    this.closeMobileSidebar({
      restoreFocus: false,
    });

    if (!foodRefresh) {
      clearInterval(this.#foodTimer);
      this.#foodAccess = false;
      setFoodNavigationAccess(false);
      const updateFood = async () => {
        const requestId = ++this.#foodRequestId;
        let allowed = false;
        try { allowed = (await foodRequest('access')).warehouses.length > 0; } catch {}
        if (this.#profile !== profile || requestId !== this.#foodRequestId || allowed === this.#foodAccess) return;
        this.#foodAccess = allowed;
        setFoodNavigationAccess(allowed);
        this.setProfile(profile, true);
      };
      queueMicrotask(updateFood);
      this.#foodTimer = setInterval(updateFood, 30000);
    }
    const sidebar = renderSidebar({
      profile,
      currentPath: this.#currentPath,
      collapsed: this.#isCollapsed(),
    });

    setAppLayoutNavigation(
      this.#layout,
      sidebar
    );

    this.#sidebar = sidebar;
    this.#profile = profile;

    setSidebarBusy(
      this.#sidebar,
      this.#busy
    );

    this.#applyMode();
  }

  // ------------------------------------------------
  // Route synchronization
  // ------------------------------------------------

  setActivePath(path) {
    if (
      typeof path !== 'string' ||
      !path.startsWith('/')
    ) {
      return;
    }

    this.#currentPath = path;

    if (this.#sidebar) {
      setSidebarActivePath(
        this.#sidebar,
        path
      );
    }
  }

  // ------------------------------------------------
  // Desktop Sidebar mode
  // ------------------------------------------------

  getSidebarMode() {
    return this.#mode;
  }

  setSidebarMode(mode) {
    this.#assertInitialized();

    if (
      !Object.values(SIDEBAR_MODES).includes(mode)
    ) {
      throw new Error(
        'app-shell/invalid-sidebar-mode'
      );
    }

    this.#mode = mode;

    this.#savePreference(mode);

    this.#applyMode();
  }

  toggleSidebarMode() {
    this.#assertInitialized();

    if (!this.#desktopMedia?.matches) {
      return;
    }

    this.setSidebarMode(
      this.#mode === SIDEBAR_MODES.EXPANDED
        ? SIDEBAR_MODES.COLLAPSED
        : SIDEBAR_MODES.EXPANDED
    );
  }

  #isCollapsed() {
    if (this.#mobileMedia?.matches) {
      return false;
    }

    return (
      !this.#desktopMedia?.matches ||
      this.#mode === SIDEBAR_MODES.COLLAPSED
    );
  }

  #applyMode() {
    if (!this.#layout) {
      return;
    }

    const collapsed = this.#isCollapsed();

    setAppLayoutSidebarMode(
      this.#layout,
      collapsed
        ? SIDEBAR_MODES.COLLAPSED
        : SIDEBAR_MODES.EXPANDED
    );

    if (this.#sidebar) {
      setSidebarCollapsed(
        this.#sidebar,
        collapsed
      );
    }

    this.#synchronizeAccessibility();
  }

  // ------------------------------------------------
  // Mobile navigation
  // ------------------------------------------------

  openMobileSidebar() {
    if (
      !this.#initialized ||
      !this.#mobileMedia?.matches ||
      !this.#profile ||
      !this.#sidebar ||
      !this.#layout.isConnected ||
      this.#container.hidden
    ) {
      return;
    }

    if (isAppLayoutSidebarOpen(this.#layout)) {
      return;
    }

    this.#previousFocus = document.activeElement;

    setAppLayoutSidebarOpen(
      this.#layout,
      true
    );

    setSidebarMobileOpen(
      this.#sidebar,
      true
    );

    this.#synchronizeAccessibility();

    this.#sidebar
      .querySelector('[data-mobile-sidebar-close]')
      ?.focus({
        preventScroll: true,
      });
  }

  closeMobileSidebar({
    restoreFocus = true,
  } = {}) {
    if (!this.#layout) {
      return;
    }

    const wasOpen =
      isAppLayoutSidebarOpen(this.#layout);

    setAppLayoutSidebarOpen(
      this.#layout,
      false
    );

    if (this.#sidebar) {
      setSidebarMobileOpen(
        this.#sidebar,
        false
      );
    }

    this.#synchronizeAccessibility();

    if (wasOpen && restoreFocus) {
      const previous = this.#previousFocus;

      if (
        previous instanceof HTMLElement &&
        previous.isConnected &&
        previous.getClientRects().length > 0 &&
        !previous.closest('[inert]')
      ) {
        previous.focus({
          preventScroll: true,
        });

      } else {
        this.#layout
          .querySelector('[data-app-outlet]')
          ?.focus({
            preventScroll: true,
          });
      }
    }

    this.#previousFocus = null;
  }

  toggleMobileSidebar() {
    if (!this.#layout) {
      return;
    }

    if (isAppLayoutSidebarOpen(this.#layout)) {
      this.closeMobileSidebar();

    } else {
      this.openMobileSidebar();
    }
  }

  // ------------------------------------------------
  // Accessibility
  // ------------------------------------------------

  #synchronizeAccessibility() {
    if (!this.#layout) {
      return;
    }

    const mobile = Boolean(
      this.#mobileMedia?.matches
    );

    const open =
      mobile &&
      isAppLayoutSidebarOpen(this.#layout);

    const outlet = this.#layout.querySelector(
      '[data-app-outlet]'
    );

    const panel = this.#sidebar?.querySelector(
      '[data-sidebar-panel]'
    );

    const mobileBar = this.#sidebar?.querySelector(
      '.sidebar__mobile-bar'
    );

    if (outlet) {
      outlet.inert = open || outlet.hidden;
    }

    if (mobileBar) {
      mobileBar.inert = open;
    }

    if (!panel) {
      return;
    }

    panel.inert = mobile && !open;

    if (open) {
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');

    } else {
      panel.removeAttribute('role');
      panel.removeAttribute('aria-modal');
    }
  }

  #getFocusableElements() {
    const panel = this.#sidebar?.querySelector(
      '[data-sidebar-panel]'
    );

    if (!panel) {
      return [];
    }

    return Array.from(
      panel.querySelectorAll(`
        a[href],
        button:not(:disabled),
        [tabindex]:not([tabindex="-1"])
      `)
    ).filter((element) => {
      return (
        element.getClientRects().length > 0 &&
        !element.closest('[inert]')
      );
    });
  }

  // ------------------------------------------------
  // Session busy state
  // ------------------------------------------------

  setBusy(busy) {
    this.#busy = Boolean(busy);

    if (this.#sidebar) {
      setSidebarBusy(
        this.#sidebar,
        this.#busy
      );
    }
  }

  // ------------------------------------------------
  // Visual preferences
  // ------------------------------------------------

  #readPreference() {
    try {
      const value = window.localStorage.getItem(
        STORAGE_KEY
      );

      if (
        Object.values(SIDEBAR_MODES).includes(value)
      ) {
        return value;
      }

    } catch (error) {
      console.warn(
        '[Natural Labs OS] Sidebar preference unavailable.'
      );
    }

    return SIDEBAR_MODES.EXPANDED;
  }

  #savePreference(mode) {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        mode
      );

    } catch (error) {
      console.warn(
        '[Natural Labs OS] Sidebar preference could not be saved.'
      );
    }
  }

  // ------------------------------------------------
  // Event listeners
  // ------------------------------------------------

  #registerListeners() {
    const handleClick = (event) => {
      const target =
        event.target instanceof Element
          ? event.target
          : null;

      if (
        !target ||
        !this.#sidebar?.contains(target)
      ) {
        return;
      }

      if (
        target.closest('[data-mobile-sidebar-toggle]')
      ) {
        this.toggleMobileSidebar();
        return;
      }

      if (
        target.closest('[data-mobile-sidebar-close]') ||
        target.closest('[data-sidebar-overlay]')
      ) {
        this.closeMobileSidebar();
        return;
      }

      if (
        target.closest('[data-sidebar-toggle]')
      ) {
        this.toggleSidebarMode();
        return;
      }

      const link = target.closest(
        'a[data-navigation-id]'
      );

      if (
        link &&
        this.#mobileMedia?.matches &&
        event.button === 0 &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey &&
        !event.altKey
      ) {
        this.closeMobileSidebar();
      }
    };

    const handleKeydown = (event) => {
      if (
        !this.#mobileMedia?.matches ||
        !isAppLayoutSidebarOpen(this.#layout)
      ) {
        return;
      }

      if (event.key === 'Escape') {
        event.preventDefault();

        this.closeMobileSidebar();

        return;
      }

      if (event.key !== 'Tab') {
        return;
      }

      const focusable = this.#getFocusableElements();

      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }

      const first = focusable[0];

      const last =
        focusable[focusable.length - 1];

      const active = document.activeElement;

      if (!focusable.includes(active)) {
        event.preventDefault();

        (event.shiftKey ? last : first).focus();

        return;
      }

      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();

      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    const handleViewportChange = () => {
      this.closeMobileSidebar({
        restoreFocus: true,
      });

      this.#applyMode();
    };

    this.#layout.addEventListener(
      'click',
      handleClick
    );

    this.#layout.addEventListener(
      'keydown',
      handleKeydown
    );

    this.#desktopMedia.addEventListener(
      'change',
      handleViewportChange
    );

    this.#mobileMedia.addEventListener(
      'change',
      handleViewportChange
    );

    this.#removeListeners = () => {
      this.#layout?.removeEventListener(
        'click',
        handleClick
      );

      this.#layout?.removeEventListener(
        'keydown',
        handleKeydown
      );

      this.#desktopMedia?.removeEventListener(
        'change',
        handleViewportChange
      );

      this.#mobileMedia?.removeEventListener(
        'change',
        handleViewportChange
      );
    };
  }

  // ------------------------------------------------
  // Initialization validation
  // ------------------------------------------------

  #assertInitialized() {
    if (!this.#initialized) {
      throw new Error(
        'app-shell/not-initialized'
      );
    }
  }

  // ------------------------------------------------
  // Clear private data
  // ------------------------------------------------

  clear() {
    clearInterval(this.#foodTimer);
    this.#foodTimer = null;
    this.#foodRequestId++;
    this.#foodAccess = false;
    setFoodNavigationAccess(false);
    this.closeMobileSidebar({
      restoreFocus: false,
    });

    this.#container?.replaceChildren();

    this.#sidebar = null;
    this.#profile = null;

    this.#currentPath = '/home';
  }

  // ------------------------------------------------
  // Cleanup
  // ------------------------------------------------

  destroy() {
    this.#removeListeners?.();

    this.clear();

    this.#removeListeners = null;

    this.#desktopMedia = null;
    this.#mobileMedia = null;

    this.#previousFocus = null;

    this.#container = null;
    this.#layout = null;

    this.#busy = false;
    this.#initialized = false;

    this.#mode = SIDEBAR_MODES.EXPANDED;
  }
}

// --------------------------------------------------
// Singleton
// --------------------------------------------------

export const appShellController =
  new AppShellController();