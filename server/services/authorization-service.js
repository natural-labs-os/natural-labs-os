/** Natural Labs OS — Server-side authorization. Never trust client profiles. */
import { ROLES } from '../../src/config/roles-config.js';
import { PERMISSIONS, getDefaultRolePermissions, isValidPermission } from '../../src/config/permissions-config.js';
import { validateUserProfile, USER_STATUS } from '../../src/config/user-profile-config.js';
import { getFirebaseAdminServices } from './firebase-admin-service.js';

export class AuthorizationError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}
const deny = () => { throw new AuthorizationError(403, 'FORBIDDEN'); };
const unauthenticated = () => { throw new AuthorizationError(401, 'UNAUTHENTICATED'); };
const validId = id => typeof id === 'string' && id.length > 0 && id.length <= 128 && id.trim() === id && !id.includes('/') && id !== '.' && id !== '..' && !/^__.*__$/.test(id);
const invalidTokenCodes = new Set(['auth/argument-error', 'auth/invalid-id-token', 'auth/id-token-expired', 'auth/id-token-revoked', 'auth/user-disabled', 'auth/user-not-found']);

async function readProfile(firestore, uid) {
  if (!validId(uid)) deny();
  const data = (await firestore.collection('users').doc(uid).get()).data();
  if (!validateUserProfile(data)) deny();
  return { ...data, uid };
}
async function checkOrganization(firestore, profile) {
  if ([ROLES.OWNER, ROLES.EXTERNAL_PROVIDER].includes(profile.role)) return;
  if (!validId(profile.warehouseId) || profile.areaIds.length > 3 || !profile.areaIds.every(validId)) deny();
  const warehouse = (await firestore.collection('warehouses').doc(profile.warehouseId).get()).data();
  if (!warehouse || warehouse.status !== 'active') deny();
  if (profile.role === ROLES.WAREHOUSE_MANAGER && warehouse.managerUid !== profile.uid) deny();
  for (const areaId of profile.areaIds) {
    const area = (await firestore.collection('areas').doc(areaId).get()).data();
    if (!area || area.status !== 'active' || area.warehouseId !== profile.warehouseId) deny();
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
  const actor = await readProfile(services.firestore, token.uid);
  if (actor.status !== USER_STATUS.ACTIVE || actor.security.mustChangePassword !== false || typeof token.email !== 'string' || actor.email !== token.email) deny();
  await checkOrganization(services.firestore, actor);
  return actor;
}

export function requirePermission(actor, permission) {
  if (!isValidPermission(permission) || !validateUserProfile(actor) || actor.status !== USER_STATUS.ACTIVE || actor.security.mustChangePassword !== false) deny();
  const permissions = actor.role === ROLES.OWNER ? getDefaultRolePermissions(ROLES.OWNER) : actor.role === ROLES.WAREHOUSE_MANAGER ? (actor.permissions ?? []) : [];
  if (!permissions.includes(permission)) deny();
}

/** Read-only authorization check for password reset; recheck immediately before any future mutation. */
export async function requirePasswordResetAuthorization(req, targetUid, services) {
  const actor = await requireActor(req, services ??= getFirebaseAdminServices());
  requirePermission(actor, PERMISSIONS.SECURITY_RESET_PASSWORD);
  if (!validId(targetUid)) throw new AuthorizationError(400, 'INVALID_REQUEST');
  if (targetUid === actor.uid) deny();
  const target = await readProfile(services.firestore, targetUid);
  const allowed = actor.role === ROLES.OWNER
    ? [ROLES.WAREHOUSE_MANAGER, ROLES.AREA_MANAGER, ROLES.OPERATOR, ROLES.EXTERNAL_PROVIDER].includes(target.role)
    : actor.role === ROLES.WAREHOUSE_MANAGER && [ROLES.AREA_MANAGER, ROLES.OPERATOR].includes(target.role) && actor.warehouseId === target.warehouseId;
  if (!allowed || target.status !== USER_STATUS.ACTIVE) deny();
  await checkOrganization(services.firestore, target);
  let account;
  try { account = await services.auth.getUser(target.uid); }
  catch (error) { if (error?.code === 'auth/user-not-found') deny(); throw error; }
  if (account.disabled || account.email !== target.email) deny();
  return { actor, target };
}
