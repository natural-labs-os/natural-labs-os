
/**
 * Natural Labs OS
 * Enterprise Operations System
 *
 * Backend — Entry Point
 */

import {
  randomBytes,
} from 'node:crypto';

import {
  initializeApp,
} from 'firebase-admin/app';

import {
  getAuth,
} from 'firebase-admin/auth';

import {
  getFirestore,
  FieldValue,
} from 'firebase-admin/firestore';

import {
  setGlobalOptions,
} from 'firebase-functions/v2';

import {
  onCall,
  HttpsError,
} from 'firebase-functions/v2/https';

import {
  logger,
} from 'firebase-functions';

import {
  ROLES,
  PERMISSIONS,
  USER_STATUS,
  COLLECTIONS,
  isValidRole,
  isValidIdentifier,
  validateOrganization,
  validatePermissions,
  validateProfile,
  requireActiveSession,
  requireAdministrator,
  requirePermission,
  requireCollaboratorScope,
  requirePermissionAssignment,
  getEffectivePermissions,
} from './security.js';

// --------------------------------------------------
// Global runtime configuration
// --------------------------------------------------

setGlobalOptions({
  minInstances: 0,

  maxInstances: 3,

  memory: '256MiB',

  timeoutSeconds: 30,
});

// --------------------------------------------------
// Firebase Admin initialization
// --------------------------------------------------

const adminApp = initializeApp();

const adminAuth = getAuth(adminApp);

const adminFirestore = getFirestore(adminApp);

// --------------------------------------------------
// Administrative configuration
// --------------------------------------------------

const INTERNAL_EMAIL_DOMAIN =
  'naturallabs.example';

const COLLABORATOR_LIMITS = Object.freeze({
  DISPLAY_NAME: 150,

  EMPLOYEE_NUMBER: 20,

  EMAIL: 254,

  AREAS: 50,
});

const CREATE_ALLOWED_FIELDS = Object.freeze([
  'displayName',

  'employeeNumber',

  'email',

  'role',

  'warehouseId',

  'areaIds',

  'permissions',
]);

// --------------------------------------------------
// Internal helpers
// --------------------------------------------------

function isRecord(value) {
  return Boolean(
    value &&
    typeof value === 'object' &&
    !Array.isArray(value)
  );
}

function invalidArgument(message) {
  return new HttpsError(
    'invalid-argument',
    message
  );
}

// --------------------------------------------------
// Temporary password generation
// --------------------------------------------------

function generateTemporaryPassword() {
  return (
    randomBytes(18).toString('base64url') +
    'Aa1!'
  );
}

// --------------------------------------------------
// Validate allowed request fields
// --------------------------------------------------

function validateRequestFields(data) {
  if (!isRecord(data)) {
    throw invalidArgument(
      'Los datos del colaborador no son válidos.'
    );
  }

  const fields = Object.keys(data);

  if (
    !fields.every(
      (field) =>
        CREATE_ALLOWED_FIELDS.includes(field)
    )
  ) {
    throw invalidArgument(
      'La solicitud contiene campos no permitidos.'
    );
  }
}

// --------------------------------------------------
// Display name validation
// --------------------------------------------------

function normalizeDisplayName(value) {
  if (typeof value !== 'string') {
    throw invalidArgument(
      'Debes ingresar el nombre del colaborador.'
    );
  }

  const displayName = value
    .trim()
    .replace(/\s+/g, ' ');

  if (
    displayName.length < 2 ||

    displayName.length >
      COLLABORATOR_LIMITS.DISPLAY_NAME
  ) {
    throw invalidArgument(
      'El nombre del colaborador no es válido.'
    );
  }

  return displayName;
}

// --------------------------------------------------
// Employee identity
// --------------------------------------------------

function normalizeEmployeeNumber(value) {
  if (
    typeof value !== 'string' ||

    !/^\d+$/.test(value) ||

    value.length >
      COLLABORATOR_LIMITS.EMPLOYEE_NUMBER
  ) {
    throw invalidArgument(
      'El número de nómina debe contener únicamente números.'
    );
  }

  return value;
}

// --------------------------------------------------
// External provider email
// --------------------------------------------------

function normalizeExternalEmail(value) {
  if (typeof value !== 'string') {
    throw invalidArgument(
      'Debes ingresar un correo electrónico.'
    );
  }

  const email = value
    .trim()
    .toLowerCase();

  if (
    email.length >
      COLLABORATOR_LIMITS.EMAIL ||

    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    throw invalidArgument(
      'El correo electrónico no es válido.'
    );
  }

  if (
    email.endsWith(
      `@${INTERNAL_EMAIL_DOMAIN}`
    )
  ) {
    throw invalidArgument(
      'Los proveedores deben utilizar un correo electrónico real.'
    );
  }

  return email;
}

// --------------------------------------------------
// Normalize collaborator creation request
// --------------------------------------------------

function normalizeCreateRequest(
  data,
  actor
) {
  validateRequestFields(data);

  const displayName =
    normalizeDisplayName(
      data.displayName
    );

  const role = data.role;

  if (
    !isValidRole(role) ||

    role === ROLES.OWNER
  ) {
    throw invalidArgument(
      'El rol seleccionado no está disponible.'
    );
  }

  // ------------------------------------------------
  // Identity
  // ------------------------------------------------

  let employeeNumber = null;

  let email;

  if (role === ROLES.EXTERNAL_PROVIDER) {
    if (
      data.employeeNumber !== undefined &&
      data.employeeNumber !== null
    ) {
      throw invalidArgument(
        'Los proveedores no utilizan número de nómina.'
      );
    }

    email = normalizeExternalEmail(
      data.email
    );

  } else {
    if (data.email !== undefined) {
      throw invalidArgument(
        'El correo interno se genera automáticamente.'
      );
    }

    employeeNumber =
      normalizeEmployeeNumber(
        data.employeeNumber
      );

    email =
      `${employeeNumber}@${INTERNAL_EMAIL_DOMAIN}`;
  }

  // ------------------------------------------------
  // Organizational assignment
  // ------------------------------------------------

  let warehouseId =
    data.warehouseId === undefined
      ? null
      : data.warehouseId;

  const areaIds =
    data.areaIds === undefined
      ? []
      : data.areaIds;

  if (actor.role === ROLES.WAREHOUSE_MANAGER) {
    if (
      warehouseId !== null &&
      warehouseId !== actor.warehouseId
    ) {
      throw new HttpsError(
        'permission-denied',
        'No puedes asignar colaboradores a otra bodega.'
      );
    }

    // Warehouse assignment is server-controlled.

    warehouseId = actor.warehouseId;
  }

  if (
    !Array.isArray(areaIds) ||

    areaIds.length >
      COLLABORATOR_LIMITS.AREAS ||

    !areaIds.every(isValidIdentifier)
  ) {
    throw invalidArgument(
      'Las áreas seleccionadas no son válidas.'
    );
  }

  // ------------------------------------------------
  // Explicit permissions
  // ------------------------------------------------

  const permissions =
    data.permissions === undefined
      ? []
      : data.permissions;

  if (
    !validatePermissions(
      role,
      permissions
    )
  ) {
    throw invalidArgument(
      'Los permisos seleccionados no son compatibles con el rol.'
    );
  }

  const collaborator = {
    displayName,

    employeeNumber,

    email,

    role,

    warehouseId,

    areaIds: [...areaIds],

    permissions: [...permissions],
  };

  if (!validateOrganization(collaborator)) {
    throw invalidArgument(
      'La asignación organizacional no es válida.'
    );
  }

  requireCollaboratorScope(
    actor,
    collaborator
  );

  if (permissions.length > 0) {
    requirePermissionAssignment(
      actor,
      collaborator,
      permissions
    );
  }

  return collaborator;
}

// --------------------------------------------------
// Transactional organization validation
// --------------------------------------------------

async function readOrganization(
  transaction,
  collaborator
) {
  if (
    collaborator.role ===
    ROLES.EXTERNAL_PROVIDER
  ) {
    return {
      warehouseRef: null,
      warehouse: null,
    };
  }

  const warehouseRef = adminFirestore
    .collection(COLLECTIONS.WAREHOUSES)
    .doc(collaborator.warehouseId);

  const warehouseSnapshot =
    await transaction.get(
      warehouseRef
    );

  if (!warehouseSnapshot.exists) {
    throw new HttpsError(
      'not-found',
      'No se encontró la bodega seleccionada.'
    );
  }

  const warehouse =
    warehouseSnapshot.data();

  if (warehouse.status !== 'active') {
    throw new HttpsError(
      'failed-precondition',
      'La bodega seleccionada no está activa.'
    );
  }

  // Each warehouse can have only one
  // principal warehouse manager.

  if (
    collaborator.role ===
      ROLES.WAREHOUSE_MANAGER &&

    warehouse.managerUid !== null
  ) {
    throw new HttpsError(
      'already-exists',
      'La bodega ya tiene un encargado asignado.'
    );
  }

  // Validate every assigned area.

  if (collaborator.areaIds.length > 0) {
    const areaRefs =
      collaborator.areaIds.map(
        (areaId) =>
          adminFirestore
            .collection(COLLECTIONS.AREAS)
            .doc(areaId)
      );

    const areaSnapshots =
      await transaction.getAll(
        ...areaRefs
      );

    for (const areaSnapshot of areaSnapshots) {
      if (!areaSnapshot.exists) {
        throw new HttpsError(
          'not-found',
          'Una de las áreas seleccionadas no existe.'
        );
      }

      const area = areaSnapshot.data();

      if (area.status !== 'active') {
        throw new HttpsError(
          'failed-precondition',
          'Una de las áreas seleccionadas no está activa.'
        );
      }

      if (
        area.warehouseId !==
          collaborator.warehouseId
      ) {
        throw new HttpsError(
          'failed-precondition',
          'Una de las áreas no pertenece a la bodega seleccionada.'
        );
      }
    }
  }

  return {
    warehouseRef,
    warehouse,
  };
}

// --------------------------------------------------
// Revalidate administrative permissions
// inside the Firestore transaction.
// --------------------------------------------------

async function readCurrentAdministrator(
  transaction,
  actor,
  collaborator
) {
  const actorRef = adminFirestore
    .collection(COLLECTIONS.USERS)
    .doc(actor.uid);

  const snapshot =
    await transaction.get(actorRef);

  if (!snapshot.exists) {
    throw new HttpsError(
      'permission-denied',
      'El perfil administrativo ya no está disponible.'
    );
  }

  const currentActor = {
    ...snapshot.data(),
    uid: snapshot.id,
  };

  if (
    !validateProfile(currentActor) ||

    currentActor.email.trim().toLowerCase() !==
      actor.email.trim().toLowerCase()
  ) {
    throw new HttpsError(
      'permission-denied',
      'La identidad administrativa no es válida.'
    );
  }

  requirePermission(
    currentActor,
    PERMISSIONS.COLLABORATORS_CREATE
  );

  requireCollaboratorScope(
    currentActor,
    collaborator
  );

  if (collaborator.permissions.length > 0) {
    requirePermissionAssignment(
      currentActor,
      collaborator,
      collaborator.permissions
    );
  }

  return currentActor;
}

// --------------------------------------------------
// Create Firestore enterprise profile
// --------------------------------------------------

function buildCollaboratorProfile(
  collaborator,
  actorUid
) {
  return {
    ...collaborator,

    // The account is not active until
    // provisioning has completed.

    status: USER_STATUS.INACTIVE,

    security: {
      mustChangePassword: true,

      passwordChangedAt: null,

      passwordResetAt: null,

      passwordResetBy: null,
    },

    createdAt:
      FieldValue.serverTimestamp(),

    createdBy: actorUid,

    updatedAt: null,

    updatedBy: null,
  };
}

// --------------------------------------------------
// Create enterprise profile and organizational
// assignment atomically in Firestore.
// --------------------------------------------------

async function registerCollaborator(
  uid,
  collaborator,
  actor,
  auditRef
) {
  const userRef = adminFirestore
    .collection(COLLECTIONS.USERS)
    .doc(uid);

  await adminFirestore.runTransaction(
    async (transaction) => {

      const currentActor =
        await readCurrentAdministrator(
          transaction,
          actor,
          collaborator
        );

      const organization =
        await readOrganization(
          transaction,
          collaborator
        );

      // Verify the manager assignment again
      // using the transaction's warehouse data.

      if (
        currentActor.role ===
          ROLES.WAREHOUSE_MANAGER &&

        organization.warehouse?.managerUid !==
          currentActor.uid
      ) {
        throw new HttpsError(
          'permission-denied',
          'La asignación administrativa ha cambiado.'
        );
      }

      // Check duplicate employee numbers,
      // including previously imported profiles.

      if (
        collaborator.employeeNumber !== null
      ) {
        const employeeQuery = adminFirestore
          .collection(COLLECTIONS.USERS)
          .where(
            'employeeNumber',
            '==',
            collaborator.employeeNumber
          )
          .limit(1);

        const employeeSnapshot =
          await transaction.get(
            employeeQuery
          );

        if (!employeeSnapshot.empty) {
          throw new HttpsError(
            'already-exists',
            'El número de nómina ya está registrado.'
          );
        }
      }

      // All reads are completed.
      // Firestore writes begin here.

      transaction.create(
        userRef,

        buildCollaboratorProfile(
          collaborator,
          actor.uid
        )
      );

      if (
        collaborator.role ===
          ROLES.WAREHOUSE_MANAGER
      ) {
        transaction.update(
          organization.warehouseRef,
          {
            managerUid: uid,

            updatedAt:
              FieldValue.serverTimestamp(),

            updatedBy: actor.uid,
          }
        );
      }

      transaction.create(
        auditRef,
        {
          action: 'collaborators.create',

          status: 'pending',

          actorUid: actor.uid,

          targetUid: uid,

          targetRole: collaborator.role,

          warehouseId:
            collaborator.warehouseId,

          createdAt:
            FieldValue.serverTimestamp(),
        }
      );
    }
  );

  return userRef;
}

// --------------------------------------------------
// Handle incomplete provisioning safely
// --------------------------------------------------

async function handleProvisioningFailure(
  uid,
  auditRef
) {
  if (!uid) {
    return;
  }

  try {
    // Disable the Authentication account first.

    await adminAuth.updateUser(uid, {
      disabled: true,
    });

    await adminAuth.revokeRefreshTokens(uid);

  } catch (error) {
    logger.error(
      'Could not disable incomplete account.',
      {
        uid,
        code: error?.code ?? 'unknown',
      }
    );
  }

  // Preserve information required for
  // administrative recovery and reconciliation.

  try {
    const userRef = adminFirestore
      .collection(COLLECTIONS.USERS)
      .doc(uid);

    await adminFirestore.runTransaction(
      async (transaction) => {

        const userSnapshot =
          await transaction.get(userRef);

        const auditSnapshot =
          await transaction.get(auditRef);

        let warehouseRef = null;

        let warehouseSnapshot = null;

        if (userSnapshot.exists) {
          const profile =
            userSnapshot.data();

          if (
            profile.role ===
              ROLES.WAREHOUSE_MANAGER &&

            isValidIdentifier(
              profile.warehouseId
            )
          ) {
            warehouseRef = adminFirestore
              .collection(
                COLLECTIONS.WAREHOUSES
              )
              .doc(profile.warehouseId);

            warehouseSnapshot =
              await transaction.get(
                warehouseRef
              );
          }
        }

        // All reads have been completed.

        if (userSnapshot.exists) {
          transaction.update(
            userRef,
            {
              status: USER_STATUS.INACTIVE,

              updatedAt:
                FieldValue.serverTimestamp(),
            }
          );
        }

        if (
          warehouseSnapshot?.exists &&

          warehouseSnapshot.data().managerUid
            === uid
        ) {
          transaction.update(
            warehouseRef,
            {
              managerUid: null,

              updatedAt:
                FieldValue.serverTimestamp(),
            }
          );
        }

        if (auditSnapshot.exists) {
          transaction.update(
            auditRef,
            {
              status: 'failed',

              completedAt:
                FieldValue.serverTimestamp(),
            }
          );

        } else {
          transaction.create(
            auditRef,
            {
              action: 'collaborators.create',

              status: 'failed',

              targetUid: uid,

              createdAt:
                FieldValue.serverTimestamp(),
            }
          );
        }
      }
    );

  } catch (error) {
    logger.error(
      'Incomplete provisioning requires reconciliation.',
      {
        uid,
        code: error?.code ?? 'unknown',
      }
    );
  }
}

// --------------------------------------------------
// Administrative error mapping
// --------------------------------------------------

function mapCreateError(error) {
  if (error instanceof HttpsError) {
    return error;
  }

  switch (error?.code) {
    case 'auth/email-already-exists':
      return new HttpsError(
        'already-exists',
        'Ya existe una cuenta con ese identificador.'
      );

    case 'auth/invalid-email':
      return invalidArgument(
        'El correo electrónico no es válido.'
      );

    default:
      return new HttpsError(
        'internal',
        'No se pudo completar la creación del colaborador.'
      );
  }
}

// --------------------------------------------------
// Verify enterprise session
// --------------------------------------------------

export const verifySession = onCall(
  async (request) => {

    const profile =
      await requireActiveSession(request);

    return {
      authorized: true,

      role: profile.role,

      permissions:
        getEffectivePermissions(profile),
    };
  }
);

// --------------------------------------------------
// Create collaborator
// --------------------------------------------------

export const createCollaborator = onCall(
  async (request) => {

    // ------------------------------------------------
    // Authenticate and authorize administrator
    // ------------------------------------------------

    const actor = await requireAdministrator(
      request,

      PERMISSIONS.COLLABORATORS_CREATE
    );

    const collaborator =
      normalizeCreateRequest(
        request.data,
        actor
      );

    const temporaryPassword =
      generateTemporaryPassword();

    const auditRef = adminFirestore
      .collection(COLLECTIONS.AUDIT_LOGS)
      .doc();

    let createdUid = null;

    try {

      // ----------------------------------------------
      // Create disabled Authentication identity
      // ----------------------------------------------

      const authUser = await adminAuth.createUser({
        displayName:
          collaborator.displayName,

        email:
          collaborator.email,

        password:
          temporaryPassword,

        emailVerified: false,

        disabled: true,
      });

      createdUid = authUser.uid;

      // ----------------------------------------------
      // Register enterprise profile
      // ----------------------------------------------

      const userRef =
        await registerCollaborator(
          createdUid,
          collaborator,
          actor,
          auditRef
        );

      // ----------------------------------------------
      // Enable Authentication identity
      // ----------------------------------------------

      await adminAuth.updateUser(
        createdUid,
        {
          disabled: false,
        }
      );

      // ----------------------------------------------
      // Activate profile and complete audit
      // ----------------------------------------------

      const batch = adminFirestore.batch();

      batch.update(
        userRef,
        {
          status: USER_STATUS.ACTIVE,

          updatedAt:
            FieldValue.serverTimestamp(),

          updatedBy: actor.uid,
        }
      );

      batch.update(
        auditRef,
        {
          status: 'completed',

          completedAt:
            FieldValue.serverTimestamp(),
        }
      );

      await batch.commit();

      // ----------------------------------------------
      // Return initial credentials
      //
      // Never store the temporary password
      // in Firestore or application logs.
      // ----------------------------------------------

      return {
        success: true,

        collaborator: {
          uid: createdUid,

          displayName:
            collaborator.displayName,

          employeeNumber:
            collaborator.employeeNumber,

          role:
            collaborator.role,

          status: USER_STATUS.ACTIVE,

          warehouseId:
            collaborator.warehouseId,

          areaIds:
            collaborator.areaIds,

          permissions:
            collaborator.permissions,
        },

        credentials: {
          identifier:
            collaborator.employeeNumber ??
            collaborator.email,

          temporaryPassword,

          mustChangePassword: true,
        },
      };

    } catch (error) {
      if (createdUid) {
        await handleProvisioningFailure(
          createdUid,
          auditRef
        );
      }

      logger.error(
        'Collaborator creation failed.',
        {
          actorUid: actor.uid,

          targetUid: createdUid,

          code: error?.code ?? 'unknown',
        }
      );

      throw mapCreateError(error);
    }
  }
);
