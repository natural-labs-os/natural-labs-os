
/**
 * Natural Labs OS
 * Enterprise Operations System
 *
 * Configuration — Organization
 */

// --------------------------------------------------
// Firestore collections
// --------------------------------------------------

export const ORGANIZATION_COLLECTIONS = Object.freeze({
  WAREHOUSES: 'warehouses',

  AREAS: 'areas',
});

// --------------------------------------------------
// Organization status
// --------------------------------------------------

export const ORGANIZATION_STATUS = Object.freeze({
  ACTIVE: 'active',

  INACTIVE: 'inactive',
});

// --------------------------------------------------
// Status definitions
// --------------------------------------------------

export const ORGANIZATION_STATUS_DEFINITIONS =
  Object.freeze({

    [ORGANIZATION_STATUS.ACTIVE]: Object.freeze({
      value: ORGANIZATION_STATUS.ACTIVE,

      label: 'Activo',
    }),

    [ORGANIZATION_STATUS.INACTIVE]: Object.freeze({
      value: ORGANIZATION_STATUS.INACTIVE,

      label: 'Inactivo',
    }),

  });

// --------------------------------------------------
// Internal validation helpers
// --------------------------------------------------

function isNonEmptyString(value) {
  return (
    typeof value === 'string' &&
    value.trim().length > 0
  );
}

export function isValidOrganizationIdentifier(value) {
  return (
    isNonEmptyString(value) &&
    value === value.trim() &&
    !value.includes('/') &&
    value !== '.' &&
    value !== '..'
  );
}

function isValidRecord(value) {
  return Boolean(
    value &&
    typeof value === 'object' &&
    !Array.isArray(value)
  );
}

// --------------------------------------------------
// Organization code validation
// --------------------------------------------------

export function isValidOrganizationCode(code) {
  return (
    typeof code === 'string' &&
    /^[A-Z0-9][A-Z0-9-]{1,29}$/.test(code)
  );
}

// --------------------------------------------------
// Status validation
// --------------------------------------------------

export function isValidOrganizationStatus(status) {
  return Object.values(
    ORGANIZATION_STATUS
  ).includes(status);
}

// --------------------------------------------------
// Status label
// --------------------------------------------------

export function getOrganizationStatusLabel(status) {
  if (!isValidOrganizationStatus(status)) {
    return 'Estado desconocido';
  }

  return ORGANIZATION_STATUS_DEFINITIONS[
    status
  ].label;
}

// --------------------------------------------------
// Shared organization validation
// --------------------------------------------------

function validateOrganizationFields(data) {
  if (!isValidRecord(data)) {
    return false;
  }

  if (!isNonEmptyString(data.name)) {
    return false;
  }

  if (!isValidOrganizationCode(data.code)) {
    return false;
  }

  if (typeof data.description !== 'string') {
    return false;
  }

  if (!isValidOrganizationStatus(data.status)) {
    return false;
  }

  return true;
}

// --------------------------------------------------
// Warehouse validation
// --------------------------------------------------

export function validateWarehouse(data) {
  if (!validateOrganizationFields(data)) {
    return false;
  }

  if (typeof data.address !== 'string') {
    return false;
  }

  if (
    data.managerUid !== null &&
    !isValidOrganizationIdentifier(
      data.managerUid
    )
  ) {
    return false;
  }

  return true;
}

// --------------------------------------------------
// Area validation
// --------------------------------------------------

export function validateArea(data) {
  if (!validateOrganizationFields(data)) {
    return false;
  }

  if (
    !isValidOrganizationIdentifier(
      data.warehouseId
    )
  ) {
    return false;
  }

  return true;
}

// --------------------------------------------------
// Warehouse normalization
// --------------------------------------------------

export function normalizeWarehouse(id, data) {
  if (
    !isValidOrganizationIdentifier(id)
  ) {
    throw new Error(
      'organization/invalid-warehouse-id'
    );
  }

  if (!validateWarehouse(data)) {
    throw new Error(
      'organization/invalid-warehouse-data'
    );
  }

  return Object.freeze({
    id,

    name: data.name.trim(),

    code: data.code,

    description: data.description.trim(),

    address: data.address.trim(),

    status: data.status,

    managerUid: data.managerUid,

    createdAt: data.createdAt ?? null,

    createdBy: data.createdBy ?? null,

    updatedAt: data.updatedAt ?? null,

    updatedBy: data.updatedBy ?? null,
  });
}

// --------------------------------------------------
// Area normalization
// --------------------------------------------------

export function normalizeArea(id, data) {
  if (
    !isValidOrganizationIdentifier(id)
  ) {
    throw new Error(
      'organization/invalid-area-id'
    );
  }

  if (!validateArea(data)) {
    throw new Error(
      'organization/invalid-area-data'
    );
  }

  return Object.freeze({
    id,

    name: data.name.trim(),

    code: data.code,

    description: data.description.trim(),

    warehouseId: data.warehouseId,

    status: data.status,

    createdAt: data.createdAt ?? null,

    createdBy: data.createdBy ?? null,

    updatedAt: data.updatedAt ?? null,

    updatedBy: data.updatedBy ?? null,
  });
}

// --------------------------------------------------
// Active warehouse validation
// --------------------------------------------------

export function isActiveWarehouse(warehouse) {
  return (
    validateWarehouse(warehouse) &&
    warehouse.status === ORGANIZATION_STATUS.ACTIVE
  );
}

// --------------------------------------------------
// Active area validation
// --------------------------------------------------

export function isActiveArea(area) {
  return (
    validateArea(area) &&
    area.status === ORGANIZATION_STATUS.ACTIVE
  );
}

// --------------------------------------------------
// Area and warehouse relationship
// --------------------------------------------------

export function areaBelongsToWarehouse(
  area,
  warehouseId
) {
  return (
    validateArea(area) &&

    isValidOrganizationIdentifier(
      warehouseId
    ) &&

    area.warehouseId === warehouseId
  );
}

// --------------------------------------------------
// Area assignment validation
// --------------------------------------------------

export function canAssignAreaToWarehouse(
  area,
  warehouse
) {
  return Boolean(
    warehouse &&

    isValidOrganizationIdentifier(
      warehouse.id
    ) &&

    isActiveWarehouse(warehouse) &&

    isActiveArea(area) &&

    areaBelongsToWarehouse(
      area,
      warehouse.id
    )
  );
}

// --------------------------------------------------
// Organization error messages
// --------------------------------------------------

export function getOrganizationErrorMessage(error) {
  const code =
    error?.code ||
    error?.message ||
    error;

  switch (code) {

    case 'organization/invalid-warehouse-id':

    case 'organization/invalid-warehouse-data':

      return 'La información de la bodega no es válida.';

    case 'organization/invalid-area-id':

    case 'organization/invalid-area-data':

      return 'La información del área no es válida.';

    case 'organization/warehouse-not-found':

      return 'No se encontró la bodega seleccionada.';

    case 'organization/area-not-found':

      return 'No se encontró el área seleccionada.';

    case 'organization/warehouse-inactive':

      return 'La bodega seleccionada no está activa.';

    case 'organization/area-inactive':

      return 'El área seleccionada no está activa.';

    case 'organization/area-warehouse-mismatch':

      return 'El área no pertenece a la bodega seleccionada.';

    case 'permission-denied':

      return 'No tienes autorización para consultar esta información.';

    default:

      return 'No se pudo procesar la información organizacional.';
  }
}