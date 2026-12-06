/** Natural Labs OS — Server-side authorization. Never trust client profiles. */
import { ROLES } from '../../src/config/roles-config.js';
import { PERMISSIONS, getDefaultRolePermissions, isValidPermission } from '../../src/config/permissions-config.js';
import { validateUserProfile, USER_STATUS } from '../../src/config/user-profile-config.js';
import { getFirebaseAdminServices } from './firebase-admin-service.js';

export class AuthorizationError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}
const deny = (reason) => {
  const error = new AuthorizationError(403, 'FORBIDDEN');
  error.diagnosticReason = reason;
  throw error;
};
const unauthenticated = () => { throw new AuthorizationError(401, 'UNAUTHENTICATED'); };
const validId = id => typeof id === 'string' && id.length > 0 && id.length <= 128 && id.trim() === id && !id.includes('/') && id !== '.' && id !== '..' && !/^__.*__$/.test(id);
const invalidTokenCodes = new Set(['auth/argument-error', 'auth/invalid-id-token', 'auth/id-token-expired', 'auth/id-token-revoked', 'auth/user-disabled', 'auth/user-not-found']);

function readDocument(firestore, collection, id, transaction) {
  const ref = firestore.collection(collection).doc(id);
  return transaction ? transaction.get(ref) : ref.get();
}

async function readProfile(firestore, uid, subject, transaction) {
  if (!validId(uid)) deny(`${subject}_UID_INVALID`);
  const data = (await readDocument(firestore, 'users', uid, transaction)).data();
  if (!data) deny(`${subject}_PROFILE_NOT_FOUND`);
  if (!validateUserProfile(data)) deny(`${subject}_PROFILE_INVALID`);
  return { ...data, uid };
}
async function checkOrganization(firestore, profile, subject, transaction) {
  if ([ROLES.OWNER, ROLES.EXTERNAL_PROVIDER].includes(profile.role)) return;
  if (!validId(profile.warehouseId) || profile.areaIds.length > 3 || !profile.areaIds.every(validId)) deny(`${subject}_ASSIGNMENTS_INVALID`);
  const warehouse = (await readDocument(firestore, 'warehouses', profile.warehouseId, transaction)).data();
  if (!warehouse) deny(`${subject}_WAREHOUSE_NOT_FOUND`);
  if (warehouse.status !== 'active') deny(`${subject}_WAREHOUSE_INACTIVE`);
  if (profile.role === ROLES.WAREHOUSE_MANAGER && warehouse.managerUid !== profile.uid) deny(`${subject}_MANAGER_MISMATCH`);
  for (const areaId of profile.areaIds) {
    const area = (await readDocument(firestore, 'areas', areaId, transaction)).data();
    if (!area) deny(`${subject}_AREA_NOT_FOUND`);
    if (area.status !== 'active') deny(`${subject}_AREA_INACTIVE`);
    if (area.warehouseId !== profile.warehouseId) deny(`${subject}_AREA_WAREHOUSE_MISMATCH`);
  }
}

export async function requireActor(req, services) {
  const header = req.headers.authorization;
  const match = typeof header === 'string' && /^Bearer ([^\s]+)$/i.exec(header);
  if (!match || match[1].length > 16384) unauthenticated();
  services ??= getFirebaseAdminServices();
  let token;
  try { token = await services.auth.verifyIdToken(match[1], true); }
  catch (error) { if (invalidTokenCodes.has(error?.code)) unauthenticated(); throw error; }
  if (services.requireRecentAuth && (!Number.isInteger(token.auth_time) || token.auth_time > Date.now() / 1000 + 30 || Date.now() / 1000 - token.auth_time > 300)) {
    throw new AuthorizationError(401, 'RECENT_LOGIN_REQUIRED');
  }
  const actor = await readProfile(services.firestore, token.uid, 'ACTOR', services.transaction);
  if (actor.status !== USER_STATUS.ACTIVE) deny('ACTOR_INACTIVE');
  if (actor.security.mustChangePassword !== false) deny('ACTOR_PASSWORD_CHANGE_REQUIRED');
  if (token.auth_time <= (actor.security.authTimeCutoff ?? 0)) unauthenticated();
  if (typeof token.email !== 'string' || actor.email !== token.email) deny('ACTOR_EMAIL_MISMATCH');
  await checkOrganization(services.firestore, actor, 'ACTOR', services.transaction);
  return actor;
}

export function requirePermission(actor, permission) {
  if (!isValidPermission(permission) || !validateUserProfile(actor) || actor.status !== USER_STATUS.ACTIVE || actor.security.mustChangePassword !== false) deny('ACTOR_PERMISSION_CONTEXT_INVALID');
  const permissions = actor.role === ROLES.OWNER ? getDefaultRolePermissions(ROLES.OWNER) : actor.role === ROLES.WAREHOUSE_MANAGER ? (actor.permissions ?? []) : [];
  if (!permissions.includes(permission)) deny('ACTOR_PERMISSION_MISSING');
}

/** Read-only authorization check for password reset; recheck immediately before any future mutation. */
export async function requirePasswordResetAuthorization(req, targetUid, services) {
  const actor = await requireActor(req, services ??= getFirebaseAdminServices());
  requirePermission(actor, PERMISSIONS.SECURITY_RESET_PASSWORD);
  if (!validId(targetUid)) throw new AuthorizationError(400, 'INVALID_REQUEST');
  if (targetUid === actor.uid) deny('TARGET_SELF');
  const target = await readProfile(services.firestore, targetUid, 'TARGET', services.transaction);
  const allowed = actor.role === ROLES.OWNER
    ? [ROLES.WAREHOUSE_MANAGER, ROLES.AREA_MANAGER, ROLES.OPERATOR, ROLES.EXTERNAL_PROVIDER].includes(target.role)
    : actor.role === ROLES.WAREHOUSE_MANAGER && [ROLES.AREA_MANAGER, ROLES.OPERATOR].includes(target.role) && actor.warehouseId === target.warehouseId;
  if (!allowed) deny('TARGET_SCOPE_DENIED');
  if (target.status !== USER_STATUS.ACTIVE) deny('TARGET_INACTIVE');
  await checkOrganization(services.firestore, target, 'TARGET', services.transaction);
  let account;
  try { account = await services.auth.getUser(target.uid); }
  catch (error) { if (error?.code === 'auth/user-not-found') deny('TARGET_AUTH_NOT_FOUND'); throw error; }
  if (account.disabled) deny('TARGET_AUTH_DISABLED');
  if (account.email !== target.email) deny('TARGET_EMAIL_MISMATCH');
  return { actor, target };
}
