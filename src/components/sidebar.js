/**
 * Natural Labs OS
 * Enterprise Operations System
 *
 * Component — Unified Sidebar
 */

import { icon } from '@fortawesome/fontawesome-svg-core';

import {
  faTableColumns,
  faWarehouse,
  faLayerGroup,
  faUsers,
  faUtensils,
  faKey,
  faGear,
  faRightFromBracket,
  faChevronLeft,
  faCircle,
  faBars,
  faXmark,
} from '@fortawesome/free-solid-svg-icons';

import {
  isValidRole,
  getRoleLabel,
} from '../config/roles-config.js';

import {
  NAVIGATION_TYPES,
  NAVIGATION_ACTIONS,
  NAVIGATION_GROUPS,
  getNavigationGroups,
  getActiveNavigationItem,
} from '../config/navigation-config.js';

// --------------------------------------------------
// Icon registry
// --------------------------------------------------

const SIDEBAR_ICONS = Object.freeze({
  dashboard: faTableColumns,
  warehouse: faWarehouse,
  layers: faLayerGroup,
  users: faUsers,
  utensils: faUtensils,
  key: faKey,
  settings: faGear,
  logout: faRightFromBracket,
});

// --------------------------------------------------
// Element helpers
// --------------------------------------------------

function createElement(tagName, className) {
  const element = document.createElement(tagName);

  if (className) {
    element.className = className;
  }

  return element;
}

function renderIcon(definition, className) {
  const element = createElement(
    'span',
    className
  );

  element.setAttribute('aria-hidden', 'true');

  element.innerHTML =
    icon(definition).html.join('');

  return element;
}

function renderNavigationIcon(name) {
  return renderIcon(
    SIDEBAR_ICONS[name] ?? faCircle,
    'sidebar__item-icon'
  );
}

// --------------------------------------------------
// Profile helpers
// --------------------------------------------------

function getProfileInitials(displayName) {
  if (
    typeof displayName !== 'string' ||
    !displayName.trim()
  ) {
    return 'NL';
  }

  return displayName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join('')
    .toUpperCase();
}

function assertProfile(profile) {
  if (
    !profile ||
    typeof profile.uid !== 'string' ||
    !profile.uid.trim() ||
    typeof profile.displayName !== 'string' ||
    !profile.displayName.trim() ||
    !isValidRole(profile.role) ||
    profile.status !== 'active' ||
    profile.security?.mustChangePassword !== false
  ) {
    throw new Error(
      'sidebar/invalid-profile'
    );
  }
}

function assertSidebar(sidebar) {
  if (
    !(sidebar instanceof HTMLElement) ||
    !sidebar.classList.contains('sidebar')
  ) {
    throw new TypeError(
      'sidebar/invalid-element'
    );
  }
}

// --------------------------------------------------
// Brand
// --------------------------------------------------

function renderBrand() {
  const brand = createElement(
    'div',
    'sidebar__brand'
  );

  const mark = createElement(
    'span',
    'sidebar__brand-mark'
  );

  mark.textContent = 'NL';
  mark.setAttribute('aria-hidden', 'true');

  const information = createElement(
    'div',
    'sidebar__brand-information'
  );

  const name = createElement(
    'span',
    'sidebar__brand-name'
  );

  name.textContent = 'Natural Labs OS';

  const caption = createElement(
    'span',
    'sidebar__brand-caption'
  );

  caption.textContent =
    'Enterprise Operations System';

  information.append(name, caption);

  brand.append(mark, information);

  return brand;
}

// --------------------------------------------------
// Mobile navigation bar
// --------------------------------------------------

function renderMobileBar() {
  const bar = createElement(
    'div',
    'sidebar__mobile-bar'
  );

  const button = createElement(
    'button',
    'sidebar__control sidebar__mobile-toggle'
  );

  button.type = 'button';

  button.dataset.mobileSidebarToggle = '';

  button.setAttribute(
    'aria-label',
    'Abrir menú de navegación'
  );

  button.setAttribute(
    'aria-controls',
    'app-sidebar'
  );

  button.setAttribute(
    'aria-expanded',
    'false'
  );

  button.append(
    renderIcon(
      faBars,
      'sidebar__control-icon'
    )
  );

  const title = createElement(
    'span',
    'sidebar__mobile-title'
  );

  title.textContent = 'Natural Labs OS';

  bar.append(button, title);

  return bar;
}

// --------------------------------------------------
// Desktop collapse control
// --------------------------------------------------

function renderCollapseControl() {
  const button = createElement(
    'button',
    'sidebar__control sidebar__toggle'
  );

  button.type = 'button';

  button.dataset.sidebarToggle = '';

  button.setAttribute(
    'aria-label',
    'Reducir barra lateral'
  );

  button.setAttribute(
    'aria-controls',
    'app-sidebar'
  );

  button.title = 'Reducir barra lateral';

  button.append(
    renderIcon(
      faChevronLeft,
      'sidebar__toggle-icon'
    )
  );

  return button;
}

// --------------------------------------------------
// Mobile close control
// --------------------------------------------------

function renderMobileCloseControl() {
  const button = createElement(
    'button',
    'sidebar__control sidebar__mobile-close'
  );

  button.type = 'button';

  button.dataset.mobileSidebarClose = '';

  button.setAttribute(
    'aria-label',
    'Cerrar menú de navegación'
  );

  button.append(
    renderIcon(
      faXmark,
      'sidebar__control-icon'
    )
  );

  return button;
}

// --------------------------------------------------
// Navigation links
// --------------------------------------------------

function renderNavigationLink(item) {
  const link = createElement(
    'a',
    'sidebar__item'
  );

  link.href = item.path;
  link.dataset.link = '';
  link.dataset.navigationId = item.id;

  link.title = item.label;

  link.setAttribute(
    'aria-label',
    item.label
  );

  const label = createElement(
    'span',
    'sidebar__item-label'
  );

  label.textContent = item.label;

  link.append(
    renderNavigationIcon(item.icon),
    label
  );

  return link;
}

// --------------------------------------------------
// Navigation actions
// --------------------------------------------------

function renderNavigationAction(item) {
  const button = createElement(
    'button',
    'sidebar__item sidebar__item--action'
  );

  button.type = 'button';

  button.dataset.navigationId = item.id;
  button.dataset.navigationAction = item.action;

  button.title = item.label;

  button.setAttribute(
    'aria-label',
    item.label
  );

  if (
    item.action ===
    NAVIGATION_ACTIONS.SIGN_OUT
  ) {
    button.dataset.sessionLogout = '';
  }

  const label = createElement(
    'span',
    'sidebar__item-label'
  );

  label.textContent = item.label;

  button.append(
    renderNavigationIcon(item.icon),
    label
  );

  return button;
}

function renderNavigationItem(item) {
  switch (item.type) {
    case NAVIGATION_TYPES.LINK:
      return renderNavigationLink(item);

    case NAVIGATION_TYPES.ACTION:
      return renderNavigationAction(item);

    default:
      throw new Error(
        'sidebar/invalid-navigation-type'
      );
  }
}

// --------------------------------------------------
// Navigation groups
// --------------------------------------------------

function renderNavigationGroup(group) {
  const section = createElement(
    'div',
    'sidebar__group'
  );

  section.dataset.navigationGroup =
    group.id;

  const heading = createElement(
    'h2',
    'sidebar__group-title'
  );

  heading.textContent = group.label;

  const list = createElement(
    'ul',
    'sidebar__group-items'
  );

  for (const item of group.items) {
    const listItem = createElement(
      'li',
      'sidebar__group-item'
    );

    listItem.append(
      renderNavigationItem(item)
    );

    list.append(listItem);
  }

  section.append(heading, list);

  return section;
}

// --------------------------------------------------
// User profile
// --------------------------------------------------

function renderProfile(profile) {
  const container = createElement(
    'div',
    'sidebar__profile'
  );

  const avatar = createElement(
    'span',
    'sidebar__profile-avatar'
  );

  avatar.textContent =
    getProfileInitials(profile.displayName);

  avatar.setAttribute('aria-hidden', 'true');

  const information = createElement(
    'div',
    'sidebar__profile-information'
  );

  const name = createElement(
    'span',
    'sidebar__profile-name'
  );

  name.textContent = profile.displayName;

  const role = createElement(
    'span',
    'sidebar__profile-role'
  );

  role.textContent = getRoleLabel(profile.role);

  information.append(name, role);

  container.append(avatar, information);

  container.title =
    `${profile.displayName} — ${getRoleLabel(profile.role)}`;

  container.setAttribute(
    'aria-label',
    container.title
  );

  return container;
}

// --------------------------------------------------
// Render unified Sidebar
// --------------------------------------------------

export function renderSidebar({
  profile,
  currentPath = '/home',
  collapsed = false,
} = {}) {
  assertProfile(profile);

  const sidebar = createElement(
    'div',
    'sidebar'
  );

  sidebar.dataset.role = profile.role;
  sidebar.dataset.open = 'false';

  // Mobile bar

  const mobileBar = renderMobileBar();

  // Overlay

  const overlay = createElement(
    'div',
    'sidebar__overlay'
  );

  overlay.dataset.sidebarOverlay = '';
  overlay.hidden = true;

  overlay.setAttribute(
    'aria-hidden',
    'true'
  );

  // Sidebar panel

  const panel = createElement(
    'aside',
    'sidebar__panel'
  );

  panel.id = 'app-sidebar';
  panel.dataset.sidebarPanel = '';
  panel.tabIndex = -1;

  panel.setAttribute(
    'aria-label',
    'Menú de navegación'
  );

  // Brand and controls

  const header = createElement(
    'div',
    'sidebar__header'
  );

  header.append(
    renderBrand(),
    renderCollapseControl(),
    renderMobileCloseControl()
  );

  // Navigation

  const navigation = createElement(
    'nav',
    'sidebar__navigation'
  );

  navigation.setAttribute(
    'aria-label',
    'Navegación principal'
  );

  // Account

  const footer = createElement(
    'div',
    'sidebar__footer'
  );

  const accountNavigation = createElement(
    'nav',
    'sidebar__account-navigation'
  );

  accountNavigation.setAttribute(
    'aria-label',
    'Opciones de cuenta'
  );

  const groups =
    getNavigationGroups(profile.role);

  for (const group of groups) {
    const section = renderNavigationGroup(group);

    if (
      group.id === NAVIGATION_GROUPS.ACCOUNT
    ) {
      accountNavigation.append(section);

    } else {
      navigation.append(section);
    }
  }

  if (accountNavigation.childElementCount > 0) {
    footer.append(accountNavigation);
  }

  const feedback = createElement(
    'p',
    'sidebar__feedback'
  );

  feedback.dataset.sessionError = '';

  feedback.setAttribute('role', 'alert');

  feedback.hidden = true;

  footer.append(
    feedback,
    renderProfile(profile)
  );

  panel.append(
    header,
    navigation,
    footer
  );

  sidebar.append(
    mobileBar,
    overlay,
    panel
  );

  setSidebarActivePath(sidebar, currentPath);

  setSidebarCollapsed(sidebar, collapsed);

  setSidebarMobileOpen(sidebar, false);

  return sidebar;
}

// --------------------------------------------------
// Active navigation
// --------------------------------------------------

export function setSidebarActivePath(
  sidebar,
  currentPath
) {
  assertSidebar(sidebar);

  const activeItem = getActiveNavigationItem(
    sidebar.dataset.role,
    currentPath
  );

  const links = sidebar.querySelectorAll(
    'a[data-navigation-id]'
  );

  for (const link of links) {
    const isActive =
      link.dataset.navigationId === activeItem?.id;

    link.classList.toggle(
      'sidebar__item--active',
      isActive
    );

    if (isActive) {
      if (link.pathname === currentPath) {
        link.setAttribute('aria-current', 'page');

      } else {
        link.setAttribute('aria-current', 'location');
      }

    } else {
      link.removeAttribute('aria-current');
    }
  }
}

// --------------------------------------------------
// Desktop collapsed state
// --------------------------------------------------

export function setSidebarCollapsed(
  sidebar,
  collapsed
) {
  assertSidebar(sidebar);

  const isCollapsed = Boolean(collapsed);

  sidebar.dataset.collapsed =
    String(isCollapsed);

  const toggle = sidebar.querySelector(
    '[data-sidebar-toggle]'
  );

  if (!toggle) {
    return;
  }

  const label = isCollapsed
    ? 'Expandir barra lateral'
    : 'Reducir barra lateral';

  toggle.setAttribute('aria-label', label);

  toggle.title = label;
}

// --------------------------------------------------
// Mobile navigation state
// --------------------------------------------------

export function setSidebarMobileOpen(
  sidebar,
  open
) {
  assertSidebar(sidebar);

  const isOpen = Boolean(open);

  sidebar.dataset.open = String(isOpen);

  const button = sidebar.querySelector(
    '[data-mobile-sidebar-toggle]'
  );

  const overlay = sidebar.querySelector(
    '[data-sidebar-overlay]'
  );

  if (button) {
    button.setAttribute(
      'aria-expanded',
      String(isOpen)
    );

    button.setAttribute(
      'aria-label',
      isOpen
        ? 'Cerrar menú de navegación'
        : 'Abrir menú de navegación'
    );
  }

  if (overlay) {
    overlay.hidden = !isOpen;
  }
}

// --------------------------------------------------
// Session loading state
// --------------------------------------------------

export function setSidebarBusy(
  sidebar,
  busy
) {
  assertSidebar(sidebar);

  const actions = sidebar.querySelectorAll(
    '[data-session-logout]'
  );

  for (const action of actions) {
    action.disabled = Boolean(busy);

    action.setAttribute(
      'aria-busy',
      String(Boolean(busy))
    );
  }
}