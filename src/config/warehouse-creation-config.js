/** Natural Labs OS — Shared warehouse creation contract. */
import {
  isValidOrganizationCode,
  ORGANIZATION_STATUS,
  validateWarehouse,
} from './organization-config.js';

export const WAREHOUSE_CREATION_LIMITS = Object.freeze({
  name: 120,
  code: 30,
  address: 250,
  description: 500,
});

const FIELDS = Object.freeze(['name', 'code', 'address', 'description']);
const CONTROL_CHARACTERS = /[\u0000-\u001F\u007F]/u;
const EDITABLE_FIELDS = Object.freeze(['name', 'address', 'description']);

function validateName(data) {
  if (!data.name || data.name.length > WAREHOUSE_CREATION_LIMITS.name || CONTROL_CHARACTERS.test(data.name)) {
    throw new Error('INVALID_WAREHOUSE_NAME');
  }
}

function validateAddressAndDescription(data) {
  if (data.address.length > WAREHOUSE_CREATION_LIMITS.address || CONTROL_CHARACTERS.test(data.address)) {
    throw new Error('INVALID_WAREHOUSE_ADDRESS');
  }
  // Description may contain ordinary line breaks and tabs, but not other controls.
  if (data.description.length > WAREHOUSE_CREATION_LIMITS.description ||
      /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(data.description)) {
    throw new Error('INVALID_WAREHOUSE_DESCRIPTION');
  }
}

/** Shared validation for the three fields that may be edited after creation. */
export function normalizeWarehouseEditableFields(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).length !== EDITABLE_FIELDS.length ||
      !EDITABLE_FIELDS.every(field => Object.hasOwn(input, field) && typeof input[field] === 'string')) {
    throw new Error('INVALID_REQUEST');
  }
  const data = { name: input.name.trim(), address: input.address.trim(), description: input.description.trim() };
  validateName(data);
  validateAddressAndDescription(data);
  return Object.freeze(data);
}

/** Accept only the four editable fields; audit fields and status are server-owned. */
export function normalizeWarehouseCreation(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).length !== FIELDS.length ||
      !FIELDS.every(field => Object.hasOwn(input, field) && typeof input[field] === 'string')) {
    throw new Error('INVALID_REQUEST');
  }
  const data = {
    name: input.name.trim(),
    code: input.code.trim().toUpperCase(),
    address: input.address.trim(),
    description: input.description.trim(),
    status: ORGANIZATION_STATUS.ACTIVE,
  };
  validateName(data);
  if (!isValidOrganizationCode(data.code) || data.code.length > WAREHOUSE_CREATION_LIMITS.code) {
    throw new Error('INVALID_WAREHOUSE_CODE');
  }
  validateAddressAndDescription(data);
  if (!validateWarehouse(data)) throw new Error('INVALID_REQUEST');
  return Object.freeze(data);
}

export const WAREHOUSE_CREATION_ERROR_MESSAGES = Object.freeze({
  INVALID_REQUEST: 'La información de la bodega no es válida.',
  INVALID_WAREHOUSE_NAME: 'Introduce un nombre de bodega de hasta 120 caracteres.',
  INVALID_WAREHOUSE_CODE: 'Usa un código de 2 a 30 caracteres: letras A-Z, números y guiones. Debe comenzar con una letra o número.',
  INVALID_WAREHOUSE_ADDRESS: 'Introduce una dirección de hasta 250 caracteres en una sola línea.',
  INVALID_WAREHOUSE_DESCRIPTION: 'Introduce una descripción de hasta 500 caracteres.',
  WAREHOUSE_CODE_EXISTS: 'Ya existe una bodega con ese código o identificador. Actualiza el listado y utiliza otro código si corresponde.',
  UNAUTHENTICATED: 'Tu sesión no es válida. Inicia sesión nuevamente.',
  FORBIDDEN: 'Solo un propietario autorizado puede administrar bodegas.',
  SESSION_CHANGED: 'La sesión cambió. Vuelve a abrir el panel.',
  BACKEND_UNAVAILABLE: 'No se pudo confirmar la creación. Actualiza el listado antes de volver a intentarlo.',
  METHOD_NOT_ALLOWED: 'El servicio no admite esta operación.',
  LIST_UNAVAILABLE: 'No se pudo consultar el listado. Intenta actualizarlo.',
  'permission-denied': 'No tienes autorización para consultar las bodegas.',
  'unauthenticated': 'Tu sesión no es válida. Inicia sesión nuevamente.',
});

export function getWarehouseCreationErrorMessage(error) {
  const code = error?.code ?? error?.message ?? error;
  return Object.hasOwn(WAREHOUSE_CREATION_ERROR_MESSAGES, code)
    ? WAREHOUSE_CREATION_ERROR_MESSAGES[code]
    : WAREHOUSE_CREATION_ERROR_MESSAGES.BACKEND_UNAVAILABLE;
}
