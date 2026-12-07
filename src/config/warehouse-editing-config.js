/** Natural Labs OS — Shared warehouse update contract and optimistic concurrency. */
import { isValidOrganizationIdentifier } from './organization-config.js';
import {
  normalizeWarehouseEditableFields,
  WAREHOUSE_CREATION_ERROR_MESSAGES,
} from './warehouse-creation-config.js';

const UPDATE_FIELDS = Object.freeze(['id', 'expectedVersion', 'name', 'address', 'description']);
const MAX_VERSION_LENGTH = 32768;

function timestampParts(value) {
  // Legacy documents may lack audit timestamps. Other unexpected types fail closed.
  if (value == null) return null;
  if (!Number.isSafeInteger(value.seconds) || value.seconds < -62135596800 ||
      value.seconds > 253402300799 || !Number.isInteger(value.nanoseconds) ||
      value.nanoseconds < 0 || value.nanoseconds >= 1000000000) {
    throw new Error('WAREHOUSE_VERSION_UNAVAILABLE');
  }
  return [value.seconds, value.nanoseconds];
}

/** A deterministic comparison value, not a security credential. Both SDKs expose
 * seconds/nanoseconds; avoid toMillis() because it loses sub-millisecond precision.
 * Include the business fields as well as timestamps for legacy/manual edits. */
export function getWarehouseEditVersion(warehouse) {
  const version = JSON.stringify([
    warehouse.id, warehouse.code, warehouse.status, warehouse.name,
    warehouse.address, warehouse.description,
    timestampParts(warehouse.createdAt), timestampParts(warehouse.updatedAt),
  ]);
  if (version.length > MAX_VERSION_LENGTH) throw new Error('WAREHOUSE_VERSION_UNAVAILABLE');
  return version;
}

export function normalizeWarehouseUpdate(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).length !== UPDATE_FIELDS.length ||
      !UPDATE_FIELDS.every(field => Object.hasOwn(input, field) && typeof input[field] === 'string')) {
    throw new Error('INVALID_REQUEST');
  }
  if (!isValidOrganizationIdentifier(input.id) || /^__.*__$/.test(input.id) ||
      new TextEncoder().encode(input.id).length > 1500 || /[\u0000-\u001F\u007F]/u.test(input.id) ||
      !input.expectedVersion || input.expectedVersion.length > MAX_VERSION_LENGTH) {
    throw new Error('INVALID_REQUEST');
  }
  const fields = normalizeWarehouseEditableFields({
    name: input.name, address: input.address, description: input.description,
  });
  return Object.freeze({ id: input.id, expectedVersion: input.expectedVersion, ...fields });
}

export const WAREHOUSE_UPDATE_ERROR_MESSAGES = Object.freeze({
  ...WAREHOUSE_CREATION_ERROR_MESSAGES,
  WAREHOUSE_CHANGED: 'Esta bodega cambió desde que abriste el formulario. Cierra y actualiza el listado antes de editarla nuevamente.',
  WAREHOUSE_NOT_FOUND: 'La bodega ya no existe. Cierra y actualiza el listado.',
  WAREHOUSE_INVALID: 'La información actual de la bodega no permite editarla. Revisa el registro.',
  WAREHOUSE_VERSION_UNAVAILABLE: 'No se pudo verificar la versión de la bodega. Revisa el registro antes de editarlo.',
  BACKEND_UNAVAILABLE: 'No se pudo confirmar la actualización. Cierra y actualiza el listado antes de volver a editar.',
});

export function getWarehouseUpdateErrorMessage(error) {
  const code = error?.code ?? error?.message ?? error;
  return Object.hasOwn(WAREHOUSE_UPDATE_ERROR_MESSAGES, code)
    ? WAREHOUSE_UPDATE_ERROR_MESSAGES[code]
    : WAREHOUSE_UPDATE_ERROR_MESSAGES.BACKEND_UNAVAILABLE;
}
