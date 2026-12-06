/** Natural Labs OS — server-only invitation registration. */
import { randomUUID } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { getFirebaseAdminServices } from './firebase-admin-service.js';
import { validatePassword } from '../../src/config/auth-config.js';
import { isValidInvitationToken, validateInvitation, getTimestampMillis } from '../../src/config/invitation-config.js';
import { validateUserProfile } from '../../src/config/user-profile-config.js';
import { ROLES } from '../../src/config/roles-config.js';
import { PERMISSIONS } from '../../src/config/permissions-config.js';

export class RegistrationError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}
const fail = (status, code) => { throw new RegistrationError(status, code); };
const unavailable = () => fail(403, 'permission-denied');
const incomplete = () => fail(503, 'invitation/registration-incomplete');
const validId = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id);
const validEmail = email => typeof email === 'string' && email.length <= 254 && email === email.toLowerCase() && /^[^@/\s]+@[^@/\s]+\.[^@/\s]+$/.test(email);
const own = (obj, keys) => Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj, k));
const fields = ['displayName','employeeNumber','email','role','warehouseId','areaIds','permissions','status','createdAt','createdBy','expiresAt','acceptedAt','acceptedBy','revokedAt','revokedBy'];
const roles = [ROLES.WAREHOUSE_MANAGER, ROLES.AREA_MANAGER, ROLES.OPERATOR, ROLES.EXTERNAL_PROVIDER];

// Read all authorization and reservation documents inside the transaction.
async function readContext(db, tx, token) {
  const inviteRef = db.collection('invitations').doc(token);
  const invite = (await tx.get(inviteRef)).data();
  if (!invite || !own(invite, fields) || !validateInvitation(invite) ||
      invite.status !== 'pending' || getTimestampMillis(invite.expiresAt) <= Date.now() ||
      !validId(invite.createdBy) || !validEmail(invite.email) || !roles.includes(invite.role) ||
      !Array.isArray(invite.permissions) || !Array.isArray(invite.areaIds) ||
      invite.displayName.trim().length < 2 || invite.displayName.length > 150 ||
      invite.areaIds.length > 3 || !invite.areaIds.every(validId) ||
      (invite.role !== ROLES.WAREHOUSE_MANAGER && invite.permissions.length !== 0)) unavailable();
  const issuer = (await tx.get(db.collection('users').doc(invite.createdBy))).data();
  if (!validateUserProfile(issuer) || issuer.status !== 'active' || issuer.security.mustChangePassword !== false) unavailable();
  if (issuer.role !== ROLES.OWNER && !(issuer.role === ROLES.WAREHOUSE_MANAGER &&
      [ROLES.AREA_MANAGER, ROLES.OPERATOR].includes(invite.role) &&
      issuer.warehouseId === invite.warehouseId &&
      issuer.permissions?.includes(PERMISSIONS.COLLABORATORS_CREATE))) unavailable();
  let warehouseRef = null;
  if (invite.role !== ROLES.EXTERNAL_PROVIDER) {
    if (!validId(invite.warehouseId)) unavailable();
    warehouseRef = db.collection('warehouses').doc(invite.warehouseId);
    const warehouse = (await tx.get(warehouseRef)).data();
    if (!warehouse || warehouse.status !== 'active' ||
        (invite.role === ROLES.WAREHOUSE_MANAGER && warehouse.managerUid !== null) ||
        (issuer.role === ROLES.WAREHOUSE_MANAGER && warehouse.managerUid !== invite.createdBy)) unavailable();
    for (const id of invite.areaIds) {
      const area = (await tx.get(db.collection('areas').doc(id))).data();
      if (!area || area.status !== 'active' || area.warehouseId !== invite.warehouseId) unavailable();
    }
  }
  const identityRef = db.collection('collaborator-identities').doc(invite.email);
  const identity = (await tx.get(identityRef)).data();
  if (!identity || !own(identity, ['email','invitationId','status','uid']) || identity.email !== invite.email ||
      identity.invitationId !== token || identity.status !== 'pending' || identity.uid !== null) unavailable();
  const lockRef = db.collection('registration-operations').doc(invite.email);
  const lock = (await tx.get(lockRef)).data();
  return { invite, inviteRef, identityRef, warehouseRef, lockRef, lock };
}

export async function registerCollaborator(token, password, services = getFirebaseAdminServices()) {
  if (!isValidInvitationToken(token)) fail(400, 'invitation/invalid-token');
  try { validatePassword(password); } catch (error) { fail(400, error.message); }
  const { auth, firestore: db } = services;
  const uid = randomUUID();
  const operationId = randomUUID();
  const context = await db.runTransaction(async tx => {
    const current = await readContext(db, tx, token);
    if (current.lock) incomplete();
    const profileRef = db.collection('users').doc(uid);
    if ((await tx.get(profileRef)).exists) incomplete();
    tx.create(current.lockRef, { id: operationId, uid, invitationId: token, email: current.invite.email,
      state: 'pending', startedAt: FieldValue.serverTimestamp() });
    return current;
  });
  const { invite, lockRef } = context;
  const profileRef = db.collection('users').doc(uid);
  const release = async () => db.runTransaction(async tx => {
    const lock = (await tx.get(lockRef)).data();
    if (lock?.id !== operationId || lock.uid !== uid) incomplete();
    tx.delete(lockRef);
  });
  try {
    // Never adopt an existing Auth account. The assigned UID is recorded before the external write.
    await auth.createUser({ uid, email: invite.email, password });
  } catch (error) {
    // Only definitive rejection codes are safe to release. Transport errors remain blocked.
    if (['auth/email-already-exists', 'auth/invalid-email', 'auth/invalid-password'].includes(error?.code)) {
      if (error.code === 'auth/email-already-exists') {
        // A retried creation could report a collision with our own UID. Keep its lock.
        try { if ((await auth.getUserByEmail(invite.email)).uid === uid) incomplete(); }
        catch { incomplete(); }
      }
      try { await release(); } catch { incomplete(); }
      if (error.code === 'auth/email-already-exists') fail(409, 'invitation/identity-unavailable');
      fail(400, error.code === 'auth/invalid-password' ? 'auth/weak-password' : 'invitation/invalid-data');
    }
    incomplete();
  }
  password = '';
  try {
    await db.runTransaction(async tx => {
      const current = await readContext(db, tx, token);
      if (current.lock?.id !== operationId || current.lock.uid !== uid || current.lock.state !== 'pending' ||
          current.invite.email !== invite.email || (await tx.get(profileRef)).exists) incomplete();
      const data = current.invite;
      // Invitation documents are immutable to clients. Revalidate all current authorization before commit.
      tx.create(profileRef, {
        displayName: data.displayName, employeeNumber: data.employeeNumber, email: data.email,
        role: data.role, warehouseId: data.warehouseId, areaIds: data.areaIds, permissions: data.permissions,
        status: 'active', security: { mustChangePassword: false, passwordChangedAt: FieldValue.serverTimestamp(),
          passwordResetAt: null, passwordResetBy: null }, createdAt: FieldValue.serverTimestamp(),
        createdBy: data.createdBy, invitationId: null,
      });
      tx.update(current.identityRef, { status: 'registered', invitationId: null, uid });
      if (data.role === ROLES.WAREHOUSE_MANAGER) tx.update(current.warehouseRef, {
        managerUid: uid, updatedAt: FieldValue.serverTimestamp(), updatedBy: uid,
      });
      tx.delete(current.inviteRef);
      tx.delete(lockRef);
    });
  } catch {
    // A lost commit response is not evidence of rollback. Never delete the Auth account automatically.
    try {
      const [profile, identity, lock] = await Promise.all([profileRef.get(), context.identityRef.get(), lockRef.get()]);
      if (profile.data()?.email !== invite.email || profile.data()?.invitationId !== null ||
          identity.data()?.uid !== uid || identity.data()?.status !== 'registered' || lock.exists) incomplete();
    } catch { incomplete(); }
  }
  return { uid, identifier: invite.employeeNumber ?? invite.email, registered: true };
}
