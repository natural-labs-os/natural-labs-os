
/**
 * Natural Labs OS
 * Enterprise Operations System
 *
 * Core — Authentication Guard
 */

import {
  sessionService,
  SESSION_STATES,
} from '../services/session-service.js';

import {
  authorizationService,
} from '../services/authorization-service.js';

// --------------------------------------------------
// Authentication Guard
// --------------------------------------------------

export async function authGuard(context) {

  // ------------------------------------------------
  // Route configuration
  // ------------------------------------------------

  const meta =
    context?.meta ?? {};

  const requiresAuth =
    meta.requiresAuth !== false;

  const guestOnly =
    meta.guestOnly === true;

  // ------------------------------------------------
  // Session validation
  // ------------------------------------------------

  let session;

  try {
    session =
      await sessionService.waitUntilSettled();

  } catch (error) {
    console.error(
      '[Natural Labs OS] Session validation failed:',
      error
    );

    return false;
  }

  // ------------------------------------------------
  // Public routes
  // ------------------------------------------------

  if (!requiresAuth) {

    if (
      guestOnly &&
      session.authorized
    ) {
      return '/home';
    }

    if (
      guestOnly &&
      session.authenticated
    ) {
      return false;
    }

    return true;
  }

  // ------------------------------------------------
  // Unauthenticated session
  // ------------------------------------------------

  if (
    !session.authenticated ||

    session.state ===
      SESSION_STATES.UNAUTHENTICATED
  ) {
    return '/';
  }

  // ------------------------------------------------
  // Initialization and loading
  // ------------------------------------------------

  if (
    session.state ===
      SESSION_STATES.INITIALIZING ||

    session.state ===
      SESSION_STATES.LOADING_PROFILE
  ) {
    return false;
  }

  // ------------------------------------------------
  // Invalid enterprise session
  // ------------------------------------------------

  if (
    session.state === SESSION_STATES.ERROR ||

    !session.profile
  ) {
    return false;
  }

  // ------------------------------------------------
  // Mandatory password change
  // ------------------------------------------------

  if (
    session.state ===
      SESSION_STATES.PASSWORD_CHANGE_REQUIRED ||

    session.requiresPasswordChange
  ) {
    return false;
  }

  // ------------------------------------------------
  // Authorized enterprise session
  // ------------------------------------------------

  if (
    session.state === SESSION_STATES.READY &&

    session.authorized
  ) {

    // ----------------------------------------------
    // Route-specific permission
    // ----------------------------------------------

    if (meta.permission !== undefined) {

      if (
        !authorizationService.hasPermission(
          meta.permission
        )
      ) {
        return '/home';
      }
    }

    return true;
  }

  // ------------------------------------------------
  // Default deny
  // ------------------------------------------------

  return false;
}
