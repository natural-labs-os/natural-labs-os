
/**
 * Natural Labs OS
 * CONFIG — Authentication Configuration
 */

// --------------------------------------------------
// Authentication configuration
// --------------------------------------------------

export const authConfig = Object.freeze({
  internalEmailDomain: 'naturallabs.example',

  password: Object.freeze({
    minLength: 12,
    maxLength: 4096,
    temporaryLength: 16,
  }),
});

// --------------------------------------------------
// Authentication states
// --------------------------------------------------

export const AUTH_STATES = Object.freeze({
  INITIALIZING: 'initializing',
  UNAUTHENTICATED: 'unauthenticated',
  AUTHENTICATED: 'authenticated',
  ERROR: 'error',
});

// --------------------------------------------------
// Identifier types
// --------------------------------------------------

export const IDENTIFIER_TYPES = Object.freeze({
  EMPLOYEE_NUMBER: 'employee-number',
  EMAIL: 'email',
});

// --------------------------------------------------
// Identifier normalization
// --------------------------------------------------

export function normalizeIdentifier(identifier) {
  if (typeof identifier !== 'string') {
    throw new Error('auth/invalid-identifier');
  }

  const value = identifier.trim();

  if (!value) {
    throw new Error('auth/invalid-identifier');
  }

  // Employee number

  if (/^[0-9]+$/.test(value)) {
    return Object.freeze({
      type: IDENTIFIER_TYPES.EMPLOYEE_NUMBER,
      value,

      email:
        `${value}@${authConfig.internalEmailDomain}`,
    });
  }

  // Email address

  const email = value.toLowerCase();

  const emailPattern =
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (emailPattern.test(email)) {
    const internalDomain =
      `@${authConfig.internalEmailDomain}`;

    if (email.endsWith(internalDomain)) {
      throw new Error('auth/invalid-identifier');
    }

    return Object.freeze({
      type: IDENTIFIER_TYPES.EMAIL,
      value,
      email,
    });
  }

  throw new Error('auth/invalid-identifier');
}

// --------------------------------------------------
// Password validation
// --------------------------------------------------

/**
 * Validates a new password against
 * the application password policy.
 */

export function validatePassword(password) {
  if (
    typeof password !== 'string' ||
    password.length === 0
  ) {
    throw new Error('auth/missing-password');
  }

  if (
    password.length <
    authConfig.password.minLength
  ) {
    throw new Error('auth/weak-password');
  }

  if (
    password.length >
    authConfig.password.maxLength
  ) {
    throw new Error('auth/password-too-long');
  }

  return true;
}

// --------------------------------------------------
// Authentication error messages
// --------------------------------------------------

const INVALID_CREDENTIALS_MESSAGE =
  'El usuario o la contraseña son incorrectos.';

const AUTH_ERROR_MESSAGES = Object.freeze({
  'auth/invalid-identifier':
    'Introduce un número de planilla o correo válido.',

  'auth/missing-password':
    'Introduce tu contraseña.',

  'auth/invalid-credential':
    INVALID_CREDENTIALS_MESSAGE,

  'auth/invalid-login-credentials':
    INVALID_CREDENTIALS_MESSAGE,

  'auth/wrong-password':
    INVALID_CREDENTIALS_MESSAGE,

  'auth/user-not-found':
    INVALID_CREDENTIALS_MESSAGE,

  'auth/invalid-email':
    INVALID_CREDENTIALS_MESSAGE,

  'auth/user-disabled':
    INVALID_CREDENTIALS_MESSAGE,

  'auth/too-many-requests':
    'Demasiados intentos. Intenta nuevamente más tarde.',

  'auth/network-request-failed':
    'No se pudo establecer conexión. Verifica tu Internet.',

  'auth/operation-not-allowed':
    'El servicio de autenticación no está disponible.',

  'auth/web-storage-unsupported':
    'El navegador no permite guardar la sesión.',

  'auth/operation-in-progress':
    'Hay una operación en curso.',

  'auth/already-authenticated':
    'Ya existe una sesión activa.',

  'auth/service-not-ready':
    'El servicio de autenticación no está disponible.',

  // Password management

  'auth/weak-password':
    `La contraseña debe contener al menos ${
      authConfig.password.minLength
    } caracteres.`,

  'auth/password-too-long':
    `La contraseña no puede superar los ${
      authConfig.password.maxLength
    } caracteres.`,

  'auth/password-mismatch':
    'Las contraseñas no coinciden.',

  'auth/password-same-as-current':
    'La nueva contraseña debe ser diferente a la actual.',

  'auth/no-current-user':
    'Debes iniciar sesión para realizar esta operación.',

  'auth/requires-recent-login':
    'Debes verificar nuevamente tu identidad.',

  'auth/invalid-current-password':
    'La contraseña actual es incorrecta.',

  'auth/password-does-not-meet-requirements':
    'La contraseña no cumple con los requisitos de seguridad.',

  'auth/admin-recovery-required':
    'Solicita el restablecimiento a tu administrador autorizado.',

  'auth/email-recovery-required':
    'Introduce un correo electrónico válido.',

  'auth/user-token-expired':
    'Tu sesión ha expirado. Inicia sesión nuevamente.',

  'auth/invalid-user-token':
    'Tu sesión ya no es válida. Inicia sesión nuevamente.',

  'auth/user-mismatch':
    'La sesión ha cambiado. Intenta nuevamente.',

  'auth/invalid-action-code':
    'El enlace de recuperación no es válido.',

  'auth/expired-action-code':
    'El enlace de recuperación ha expirado.',
});

// --------------------------------------------------
// Error translation
// --------------------------------------------------

export function getAuthErrorMessage(error) {
  const code = error?.code || error?.message;

  return (
    AUTH_ERROR_MESSAGES[code] ||
    'No se pudo completar la operación. Intenta nuevamente.'
  );
}
