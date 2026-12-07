/** Natural Labs OS — shared bulk collaborator contract. */
import { ROLES } from './roles-config.js';
import { PERMISSIONS } from './permissions-config.js';
export const BULK_LIMIT = 50;
export const BULK_ACTIONS = Object.freeze({
  activate: PERMISSIONS.COLLABORATORS_ACTIVATE,
  deactivate: PERMISSIONS.COLLABORATORS_DEACTIVATE,
  transfer: PERMISSIONS.COLLABORATORS_UPDATE,
});
export const INTERNAL_ROLES = Object.freeze([ROLES.WAREHOUSE_MANAGER, ROLES.AREA_MANAGER, ROLES.OPERATOR]);
const id = v => typeof v === 'string' && v.length > 0 && v.length <= 128 && v.trim() === v && !/[\/\u0000-\u001f\u007f]/u.test(v) && v !== '.' && v !== '..' && !/^__.*__$/.test(v);
const exact = (v, keys) => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v,k));
const invalid = () => { throw new Error('INVALID_REQUEST'); };
export function collaboratorBulkVersion(profile) {
  return JSON.stringify([profile.displayName, profile.role, profile.status, profile.warehouseId, [...profile.areaIds].sort(), [...(profile.permissions ?? [])].sort()]);
}
export function normalizeBulkRequest(input) {
  if (!input || !Object.hasOwn(BULK_ACTIONS, input.action)) invalid();
  const transfer = input.action === 'transfer';
  if (!exact(input, transfer ? ['action','targets','warehouseId','areaIds'] : ['action','targets']) || !Array.isArray(input.targets) || input.targets.length < 1 || input.targets.length > BULK_LIMIT) invalid();
  const targets = input.targets.map(t => {
    if (!exact(t,['uid','expectedVersion']) || !id(t.uid) || typeof t.expectedVersion !== 'string' || !t.expectedVersion.length || t.expectedVersion.length > 8192) invalid();
    return {uid:t.uid, expectedVersion:t.expectedVersion};
  });
  if (new Set(targets.map(t=>t.uid)).size !== targets.length) invalid();
  if (!transfer) return {action:input.action, targets};
  if (!id(input.warehouseId) || !Array.isArray(input.areaIds) || input.areaIds.length > 3 || !input.areaIds.every(id) || new Set(input.areaIds).size !== input.areaIds.length) invalid();
  return {action:input.action, targets, warehouseId:input.warehouseId, areaIds:[...input.areaIds]};
}
export const BULK_ERRORS = Object.freeze({
  INVALID_REQUEST:'La selección o los datos de la operación no son válidos.',
  UNAUTHENTICATED:'Tu sesión no es válida. Inicia sesión nuevamente.',
  FORBIDDEN:'No tienes autorización para operar sobre todos los colaboradores seleccionados.',
  TARGET_CHANGED:'Uno o más colaboradores cambiaron. Actualiza el directorio y selecciona nuevamente.',
  TARGET_INVALID:'Uno o más perfiles no son válidos. Revisa el directorio.',
  SECURITY_OPERATION_PENDING:'Un colaborador tiene una operación de seguridad pendiente. No se aplicó ningún cambio.',
  INVALID_ASSIGNMENT:'El destino o las asignaciones no son válidos. Comprueba la bodega y las áreas activas.',
  BACKEND_UNAVAILABLE:'No se pudo confirmar el resultado. Actualiza el directorio antes de volver a intentarlo.',
  SESSION_CHANGED:'La sesión cambió. Actualiza el directorio.',
  METHOD_NOT_ALLOWED:'Operación no disponible.',
});
