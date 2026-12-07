/** Natural Labs OS — Shared area input and optimistic concurrency contract. */
import { isValidOrganizationIdentifier, isValidOrganizationCode } from './organization-config.js';
const MAX_VERSION_LENGTH = 32768;
const validId = v => isValidOrganizationIdentifier(v) && v.length <= 128 && !/^__.*__$/.test(v) && !/[\u0000-\u001F\u007F]/u.test(v);
export function normalizeAreaInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('INVALID_REQUEST');
  const { name, code, description = '', warehouseId, id, expectedVersion, status = 'active' } = input;
  const allowed = ['name','code','description','warehouseId','status', ...(id === undefined ? [] : ['id','expectedVersion'])];
  if (Object.keys(input).some(key => !allowed.includes(key))) throw new Error('INVALID_REQUEST');
  if (!validId(warehouseId)) throw new Error('INVALID_WAREHOUSE');
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 120) throw new Error('INVALID_AREA_NAME');
  if (typeof code !== 'string' || !isValidOrganizationCode(code.trim().toUpperCase())) throw new Error('INVALID_AREA_CODE');
  if (typeof description !== 'string' || description.length > 1000) throw new Error('INVALID_AREA_DESCRIPTION');
  if (!['active', 'inactive'].includes(status) || (id === undefined && status !== 'active')) throw new Error('INVALID_AREA_STATUS');
  if (id !== undefined && (!validId(id) || typeof expectedVersion !== 'string' || !expectedVersion || expectedVersion.length > MAX_VERSION_LENGTH)) throw new Error('INVALID_AREA_VERSION');
  return { warehouseId, name: name.trim(), code: code.trim().toUpperCase(), description: description.trim(), status, ...(id === undefined ? {} : { id, expectedVersion }) };
}
function timestampParts(timestamp) {
  if (timestamp == null) return null;
  if (!Number.isSafeInteger(timestamp.seconds) || timestamp.seconds < -62135596800 || timestamp.seconds > 253402300799 || !Number.isInteger(timestamp.nanoseconds) || timestamp.nanoseconds < 0 || timestamp.nanoseconds >= 1000000000) throw new Error('AREA_VERSION_UNAVAILABLE');
  return [timestamp.seconds,timestamp.nanoseconds];
}
// Include business fields, preserving support for legacy records without audit timestamps.
export function areaVersion(area) {
  const version = JSON.stringify([area.id,area.warehouseId,area.code,area.name,area.description,area.status,timestampParts(area.createdAt),timestampParts(area.updatedAt)]);
  if (version.length > MAX_VERSION_LENGTH) throw new Error('AREA_VERSION_UNAVAILABLE');
  return version;
}
