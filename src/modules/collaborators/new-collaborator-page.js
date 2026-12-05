
/**
 * Natural Labs OS
 * Enterprise Operations System
 *
 * Module — New Collaborator
 */

import {
  collection,
  doc,
  query,
  where,
  getDocFromServer,
  getDocsFromServer,
} from 'firebase/firestore';

import {
  ROLES,
  getRoleLabel,
} from '../../config/roles-config.js';

import {
  PERMISSIONS,
  getPermissionLabel,
  getPermissionDescription,
  getEligibleRolePermissions,
} from '../../config/permissions-config.js';

import {
  getInvitationErrorMessage,
} from '../../config/invitation-config.js';

import {
  firebaseService,
} from '../../services/firebase-service.js';

import {
  authorizationService,
} from '../../services/authorization-service.js';

import {
  invitationService,
} from '../../services/invitation-service.js';

// --------------------------------------------------
// Configuration
// --------------------------------------------------

const MAX_AREAS = 3;

// --------------------------------------------------
// Organization
// --------------------------------------------------

async function loadOrganization(profile) {
  const db = firebaseService.getFirestore();

  let warehouses = [];

  if (profile.role === ROLES.OWNER) {
    const snapshot = await getDocsFromServer(
      query(
        collection(db, 'warehouses'),
        where('status', '==', 'active')
      )
    );

    warehouses = snapshot.docs.map((item) => ({
      ...item.data(),
      id: item.id,
    }));

  } else {
    const snapshot = await getDocFromServer(
      doc(db, 'warehouses', profile.warehouseId)
    );

    if (
      snapshot.exists() &&
      snapshot.data().status === 'active' &&
      snapshot.data().managerUid === profile.uid
    ) {
      warehouses = [{
        ...snapshot.data(),
        id: snapshot.id,
      }];
    }
  }

  return warehouses.sort(
    (first, second) =>
      first.name.localeCompare(second.name, 'es')
  );
}

async function loadAreas(warehouseId) {
  const db = firebaseService.getFirestore();

  const snapshot = await getDocsFromServer(
    query(
      collection(db, 'areas'),

      where('warehouseId', '==', warehouseId),

      where('status', '==', 'active')
    )
  );

  return snapshot.docs
    .map((item) => ({
      ...item.data(),
      id: item.id,
    }))
    .sort(
      (first, second) =>
        first.name.localeCompare(second.name, 'es')
    );
}

// --------------------------------------------------
// DOM helpers
// --------------------------------------------------

function setVisible(element, visible) {
  element.hidden = !visible;

  if (visible) {
    element.style.removeProperty('display');
  } else {
    element.style.display = 'none';
  }
}

function appendOption(
  select,
  value,
  label
) {
  const option = document.createElement('option');

  option.value = value;
  option.textContent = label;

  select.append(option);
}

function createChoice(
  name,
  value,
  label,
  description = ''
) {
  const wrapper = document.createElement('label');

  wrapper.className = 'form-choice';

  const input = document.createElement('input');

  input.type = 'checkbox';
  input.name = name;
  input.value = value;
  input.className = 'form-choice__control';

  const information = document.createElement('span');

  information.className = 'form-choice__label';

  const title = document.createElement('span');

  title.textContent = label;

  information.append(title);

  if (description) {
    const hint = document.createElement('small');

    hint.className = 'form-field__hint';
    hint.style.display = 'block';
    hint.textContent = description;

    information.append(hint);
  }

  wrapper.append(input, information);

  return wrapper;
}

// --------------------------------------------------
// Page rendering
// --------------------------------------------------

export function renderNewCollaboratorPage() {
  const page = document.createElement('section');

  page.className =
    'new-collaborator-page animate-fade-up';

  page.innerHTML = `
    <div class="form">

      <header class="form-field">
        <h1>Nuevo colaborador</h1>

        <p class="form-field__hint">
          Registra e invita a un nuevo miembro
          del equipo de Natural Labs.
        </p>
      </header>

      <form
        class="form"
        data-collaborator-form
        aria-busy="true"
      >

        <section class="card">

          <header class="card__header">

            <div class="card__heading">

              <h2 class="card__title">
                Información personal
              </h2>

              <p class="card__subtitle">
                Identificación del colaborador.
              </p>

            </div>

          </header>

          <div class="card__body form">

            <div class="form-row form-row--two">

              <div class="form-field">

                <label
                  class="form-field__label"
                  for="collaborator-name"
                >
                  Nombre completo
                  <span class="form-field__required">*</span>
                </label>

                <input
                  id="collaborator-name"
                  name="displayName"
                  class="form-input"
                  type="text"
                  autocomplete="off"
                  maxlength="150"
                  minlength="2"
                  placeholder="Nombre y apellidos"
                  required
                >

              </div>

              <div
                class="form-field"
                data-employee-field
              >

                <label
                  class="form-field__label"
                  for="collaborator-number"
                >
                  Número de nómina
                  <span class="form-field__required">*</span>
                </label>

                <input
                  id="collaborator-number"
                  name="employeeNumber"
                  class="form-input"
                  type="text"
                  inputmode="numeric"
                  autocomplete="off"
                  maxlength="20"
                  pattern="[0-9]+"
                  placeholder="Ej. 025"
                  required
                >

                <p class="form-field__hint">
                  Será su identificador de acceso.
                </p>

              </div>

              <div
                class="form-field"
                data-email-field
                hidden
                style="display: none"
              >

                <label
                  class="form-field__label"
                  for="collaborator-email"
                >
                  Correo electrónico
                  <span class="form-field__required">*</span>
                </label>

                <input
                  id="collaborator-email"
                  name="email"
                  class="form-input"
                  type="email"
                  autocomplete="off"
                  maxlength="254"
                  placeholder="correo@empresa.com"
                  disabled
                >

              </div>

            </div>

          </div>

        </section>

        <section class="card">

          <header class="card__header">

            <div class="card__heading">

              <h2 class="card__title">
                Asignación empresarial
              </h2>

              <p class="card__subtitle">
                Define las responsabilidades
                y el alcance del colaborador.
              </p>

            </div>

          </header>

          <div class="card__body form">

            <div class="form-row form-row--two">

              <div class="form-field">

                <label
                  class="form-field__label"
                  for="collaborator-role"
                >
                  Rol empresarial
                  <span class="form-field__required">*</span>
                </label>

                <select
                  id="collaborator-role"
                  name="role"
                  class="form-select"
                  required
                  disabled
                ></select>

              </div>

              <div
                class="form-field"
                data-warehouse-field
              >

                <label
                  class="form-field__label"
                  for="collaborator-warehouse"
                >
                  Bodega
                  <span class="form-field__required">*</span>
                </label>

                <select
                  id="collaborator-warehouse"
                  name="warehouseId"
                  class="form-select"
                  required
                  disabled
                ></select>

              </div>

            </div>

            <div
              class="form-field"
              data-areas-field
              hidden
              style="display: none"
            >

              <fieldset class="form-options">

                <legend class="form-options__legend">
                  Áreas asignadas
                </legend>

                <div
                  class="form-options"
                  data-area-options
                ></div>

              </fieldset>

              <p
                class="form-field__hint"
                data-area-hint
              >
                Selecciona hasta tres áreas.
              </p>

            </div>

          </div>

        </section>

        <section
          class="card"
          data-permissions-field
          hidden
          style="display: none"
        >

          <header class="card__header">

            <div class="card__heading">

              <h2 class="card__title">
                Permisos administrativos
              </h2>

              <p class="card__subtitle">
                Selecciona los privilegios individuales
                que deseas conceder.
              </p>

            </div>

          </header>

          <div class="card__body">

            <fieldset class="form-options">

              <legend class="form-options__legend">
                Permisos disponibles
              </legend>

              <div
                class="form-options"
                data-permission-options
              ></div>

            </fieldset>

          </div>

        </section>

        <p class="form-field__hint">
          El colaborador recibirá un enlace de
          invitación y establecerá su propia contraseña.
        </p>

        <p
          class="form-field__error"
          data-form-error
          role="alert"
          hidden
          style="display: none"
        ></p>

        <p
          class="form-field__hint"
          data-form-status
          role="status"
          aria-live="polite"
        >
          Cargando información empresarial...
        </p>

        <div class="form-actions">

          <button
            type="reset"
            class="btn btn--secondary"
            disabled
          >
            Limpiar
          </button>

          <button
            type="submit"
            class="btn btn--primary"
            disabled
          >
            Generar invitación
          </button>

        </div>

      </form>

      <section
        class="card"
        data-invitation-result
        hidden
        style="display: none"
        aria-live="polite"
        tabindex="-1"
      >

        <header class="card__header">

          <div class="card__heading">

            <h2 class="card__title">
              Invitación creada
            </h2>

            <p class="card__subtitle">
              Comparte el enlace de registro
              de forma privada con el colaborador.
            </p>

          </div>

        </header>

        <div class="card__body form">

          <div class="form-field">

            <span class="form-field__label">
              Colaborador
            </span>

            <p data-result-name></p>

          </div>

          <div class="form-field">

            <span class="form-field__label">
              Identificador
            </span>

            <p data-result-identifier></p>

          </div>

          <div class="form-field">

            <span class="form-field__label">
              Vigencia
            </span>

            <p data-result-expiration></p>

          </div>

          <div class="form-field">

            <label
              class="form-field__label"
              for="invitation-result-url"
            >
              Enlace de registro
            </label>

            <input
              id="invitation-result-url"
              class="form-input"
              type="text"
              readonly
              data-result-url
            >

          </div>

          <p
            class="form-field__hint"
            data-copy-feedback
            role="status"
          ></p>

        </div>

        <footer class="card__footer">

          <button
            type="button"
            class="btn btn--secondary"
            data-copy-invitation
          >
            Copiar invitación
          </button>

          <button
            type="button"
            class="btn btn--primary"
            data-new-invitation
          >
            Crear otra invitación
          </button>

        </footer>

      </section>

    </div>
  `;

  return page;
}

// --------------------------------------------------
// Page lifecycle
// --------------------------------------------------

export function mountNewCollaboratorPage(page) {
  const form = page.querySelector(
    '[data-collaborator-form]'
  );

  const nameInput = form.elements.displayName;
  const employeeInput = form.elements.employeeNumber;
  const emailInput = form.elements.email;
  const roleInput = form.elements.role;
  const warehouseInput = form.elements.warehouseId;

  const employeeField = page.querySelector(
    '[data-employee-field]'
  );

  const emailField = page.querySelector(
    '[data-email-field]'
  );

  const warehouseField = page.querySelector(
    '[data-warehouse-field]'
  );

  const areasField = page.querySelector(
    '[data-areas-field]'
  );

  const areaOptions = page.querySelector(
    '[data-area-options]'
  );

  const areaHint = page.querySelector(
    '[data-area-hint]'
  );

  const permissionsField = page.querySelector(
    '[data-permissions-field]'
  );

  const permissionOptions = page.querySelector(
    '[data-permission-options]'
  );

  const errorOutput = page.querySelector(
    '[data-form-error]'
  );

  const statusOutput = page.querySelector(
    '[data-form-status]'
  );

  const submitButton = form.querySelector(
    '[type="submit"]'
  );

  const resetButton = form.querySelector(
    '[type="reset"]'
  );

  const resultPanel = page.querySelector(
    '[data-invitation-result]'
  );

  const resultUrl = page.querySelector(
    '[data-result-url]'
  );

  const copyButton = page.querySelector(
    '[data-copy-invitation]'
  );

  const newButton = page.querySelector(
    '[data-new-invitation]'
  );

  const copyFeedback = page.querySelector(
    '[data-copy-feedback]'
  );

  const profile =
    authorizationService.getCurrentProfile();

  const controller = new AbortController();

  const listenerOptions = {
    signal: controller.signal,
  };

  let disposed = false;
  let loading = true;
  let submitting = false;
  let areasLoading = false;
  let initialized = false;
  let areaRequest = 0;
  let warehouses = [];

  // ----------------------------------------------
  // Feedback
  // ----------------------------------------------

  function showError(message = '') {
    errorOutput.textContent = message;

    setVisible(
      errorOutput,
      Boolean(message)
    );
  }

  function showStatus(message = '') {
    statusOutput.textContent = message;

    setVisible(
      statusOutput,
      Boolean(message)
    );
  }

  // ----------------------------------------------
  // Form state
  // ----------------------------------------------

  function requiresAreas(role) {
    return [
      ROLES.AREA_MANAGER,
      ROLES.OPERATOR,
    ].includes(role);
  }

  function getSelectedAreas() {
    return Array.from(
      areaOptions.querySelectorAll(
        'input:checked'
      ),
      (input) => input.value
    );
  }

  function getSelectedPermissions() {
    return Array.from(
      permissionOptions.querySelectorAll(
        'input:checked'
      ),
      (input) => input.value
    );
  }

  function synchronizeControls() {
    const locked = loading || submitting;

    const external =
      roleInput.value === ROLES.EXTERNAL_PROVIDER;

    const needsAreas =
      requiresAreas(roleInput.value);

    const hasRole = Boolean(roleInput.value);

    const warehouseRequired =
      hasRole && !external;

    nameInput.disabled = locked;

    employeeInput.disabled =
      locked || external;

    emailInput.disabled =
      locked || !external;

    roleInput.disabled = locked;

    warehouseInput.disabled =
      locked ||
      external ||
      profile?.role === ROLES.WAREHOUSE_MANAGER;

    employeeInput.required = !external;
    emailInput.required = external;
    warehouseInput.required = warehouseRequired;

    const selectedAreas = getSelectedAreas();

    for (
      const input of
      areaOptions.querySelectorAll('input')
    ) {
      input.disabled =
        locked ||
        areasLoading ||
        (
          !input.checked &&
          selectedAreas.length >= MAX_AREAS
        );
    }

    for (
      const input of
      permissionOptions.querySelectorAll('input')
    ) {
      input.disabled = locked;
    }

    submitButton.disabled =
      locked ||
      !initialized ||
      !hasRole ||
      areasLoading ||
      (
        warehouseRequired &&
        !warehouseInput.value
      ) ||
      (
        needsAreas &&
        selectedAreas.length === 0
      );

    resetButton.disabled =
      locked || !initialized;

    form.setAttribute(
      'aria-busy',
      String(locked || areasLoading)
    );
  }

  // ----------------------------------------------
  // Warehouse options
  // ----------------------------------------------

  function renderWarehouses() {
    const previousValue =
      warehouseInput.value;

    warehouseInput.replaceChildren();

    appendOption(
      warehouseInput,
      '',
      'Selecciona una bodega'
    );

    const available = warehouses.filter(
      (warehouse) => {
        if (
          roleInput.value ===
          ROLES.WAREHOUSE_MANAGER
        ) {
          return warehouse.managerUid === null;
        }

        return true;
      }
    );

    for (const warehouse of available) {
      appendOption(
        warehouseInput,
        warehouse.id,
        warehouse.name
      );
    }

    if (
      profile.role === ROLES.WAREHOUSE_MANAGER
    ) {
      warehouseInput.value = profile.warehouseId;

    } else if (
      available.some(
        (item) => item.id === previousValue
      )
    ) {
      warehouseInput.value = previousValue;

    } else if (available.length === 1) {
      warehouseInput.value = available[0].id;
    }
  }

  // ----------------------------------------------
  // Permission options
  // ----------------------------------------------

  function renderPermissions() {
    permissionOptions.replaceChildren();

    const canDelegate =
      authorizationService.hasPermission(
        PERMISSIONS.COLLABORATORS_ASSIGN_PERMISSIONS
      );

    const visible =
      roleInput.value === ROLES.WAREHOUSE_MANAGER &&
      canDelegate;

    setVisible(
      permissionsField,
      visible
    );

    if (!visible) {
      return;
    }

    const permissions =
      getEligibleRolePermissions(
        roleInput.value
      ).filter(
        (permission) =>
          authorizationService.hasPermission(
            permission
          )
      );

    for (const permission of permissions) {
      permissionOptions.append(
        createChoice(
          'permissions',
          permission,
          getPermissionLabel(permission),
          getPermissionDescription(permission)
        )
      );
    }
  }

  // ----------------------------------------------
  // Area options
  // ----------------------------------------------

  async function refreshAreas() {
    const requestId = ++areaRequest;

    areaOptions.replaceChildren();

    const visible =
      requiresAreas(roleInput.value);

    setVisible(areasField, visible);

    if (!visible || !warehouseInput.value) {
      areasLoading = false;

      areaHint.textContent =
        'Selecciona una bodega para consultar sus áreas.';

      synchronizeControls();

      return;
    }

    areasLoading = true;

    areaHint.textContent =
      'Cargando áreas disponibles...';

    synchronizeControls();

    try {
      const areas = await loadAreas(
        warehouseInput.value
      );

      if (
        disposed ||
        requestId !== areaRequest
      ) {
        return;
      }

      for (const area of areas) {
        areaOptions.append(
          createChoice(
            'areaIds',
            area.id,
            area.name
          )
        );
      }

      areaHint.textContent =
        areas.length > 0
          ? 'Selecciona hasta tres áreas.'
          : 'Esta bodega no tiene áreas activas.';

    } catch (error) {
      if (
        !disposed &&
        requestId === areaRequest
      ) {
        areaHint.textContent =
          getInvitationErrorMessage(error);
      }

    } finally {
      if (
        !disposed &&
        requestId === areaRequest
      ) {
        areasLoading = false;
        synchronizeControls();
      }
    }
  }

  // ----------------------------------------------
  // Dynamic role behavior
  // ----------------------------------------------

  async function refreshRole() {
    const role = roleInput.value;

    const external =
      role === ROLES.EXTERNAL_PROVIDER;

    setVisible(employeeField, !external);
    setVisible(emailField, external);

    setVisible(
      warehouseField,
      !external
    );

    renderWarehouses();

    renderPermissions();

    synchronizeControls();

    await refreshAreas();
  }

  // ----------------------------------------------
  // Reset
  // ----------------------------------------------

  function resetForm() {
    form.reset();

    roleInput.value = '';

    warehouseInput.value = '';

    areaOptions.replaceChildren();

    permissionOptions.replaceChildren();

    showError();

    showStatus();

    setVisible(resultPanel, false);
    setVisible(form, true);

    resultUrl.value = '';
    copyFeedback.textContent = '';

    void refreshRole();
  }

  // ----------------------------------------------
  // Create invitation
  // ----------------------------------------------

  async function handleSubmit(event) {
    event.preventDefault();

    if (
      submitting ||
      loading ||
      areasLoading ||
      !initialized
    ) {
      return;
    }

    showError();

    if (!form.reportValidity()) {
      return;
    }

    const role = roleInput.value;

    const external =
      role === ROLES.EXTERNAL_PROVIDER;

    const areaIds = requiresAreas(role)
      ? getSelectedAreas()
      : [];

    if (
      requiresAreas(role) &&
      (
        areaIds.length === 0 ||
        areaIds.length > MAX_AREAS
      )
    ) {
      showError(
        'Selecciona entre una y tres áreas.'
      );

      return;
    }

    const data = {
      displayName: nameInput.value,

      role,

      warehouseId: external
        ? null
        : warehouseInput.value,

      areaIds,

      permissions:
        role === ROLES.WAREHOUSE_MANAGER
          ? getSelectedPermissions()
          : [],
    };

    if (external) {
      data.email = emailInput.value;

    } else {
      data.employeeNumber = employeeInput.value;
    }

    submitting = true;

    synchronizeControls();

    showStatus('Generando invitación...');

    try {
      const result =
        await invitationService.createInvitation(
          data
        );

      if (disposed) {
        return;
      }

      page.querySelector(
        '[data-result-name]'
      ).textContent =
        result.collaborator.displayName;

      page.querySelector(
        '[data-result-identifier]'
      ).textContent =
        result.collaborator.employeeNumber ??
        result.collaborator.email;

      page.querySelector(
        '[data-result-expiration]'
      ).textContent =
        new Intl.DateTimeFormat('es-GT', {
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(
          result.expiresAt.toDate()
        );

      resultUrl.value = result.url;

      showStatus();

      setVisible(form, false);

      setVisible(resultPanel, true);

      resultPanel.focus();

    } catch (error) {
      if (!disposed) {
        showStatus();

        showError(
          getInvitationErrorMessage(error)
        );
      }

    } finally {
      submitting = false;

      if (!disposed) {
        synchronizeControls();
      }
    }
  }

  // ----------------------------------------------
  // Copy invitation
  // ----------------------------------------------

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(
        resultUrl.value
      );

      if (!disposed) {
        copyFeedback.textContent =
          'Enlace copiado correctamente.';
      }

    } catch {
      if (!disposed) {
        resultUrl.focus();
        resultUrl.select();

        copyFeedback.textContent =
          'Copia manualmente el enlace seleccionado.';
      }
    }
  }

  // ----------------------------------------------
  // Initialization
  // ----------------------------------------------

  async function initialize() {
    synchronizeControls();

    try {
      if (
        !profile ||
        !authorizationService.hasPermission(
          PERMISSIONS.COLLABORATORS_CREATE
        )
      ) {
        throw new Error(
          'invitation/unauthorized'
        );
      }

      roleInput.replaceChildren();

      appendOption(
        roleInput,
        '',
        'Selecciona un rol'
      );

      const manageableRoles =
        authorizationService.getManageableRoles();

      for (const role of manageableRoles) {
        appendOption(
          roleInput,
          role,
          getRoleLabel(role)
        );
      }

      warehouses = await loadOrganization(
        profile
      );

      if (disposed) {
        return;
      }

      initialized = true;

      loading = false;

      showStatus();

      await refreshRole();

    } catch (error) {
      if (!disposed) {
        showStatus();

        showError(
          getInvitationErrorMessage(error)
        );
      }

    } finally {
      loading = false;

      if (!disposed) {
        synchronizeControls();
      }
    }
  }

  // ----------------------------------------------
  // Events
  // ----------------------------------------------

  roleInput.addEventListener(
    'change',
    () => {
      showError();
      void refreshRole();
    },
    listenerOptions
  );

  warehouseInput.addEventListener(
    'change',
    () => {
      showError();
      void refreshAreas();
    },
    listenerOptions
  );

  areaOptions.addEventListener(
    'change',
    synchronizeControls,
    listenerOptions
  );

  form.addEventListener(
    'submit',
    handleSubmit,
    listenerOptions
  );

  form.addEventListener(
    'reset',
    (event) => {
      event.preventDefault();

      // Restore fields without triggering
      // another native reset event.

      nameInput.value = '';
      employeeInput.value = '';
      emailInput.value = '';
      roleInput.value = '';
      warehouseInput.value = '';

      showError();
      showStatus();

      void refreshRole();
    },
    listenerOptions
  );

  copyButton.addEventListener(
    'click',
    handleCopy,
    listenerOptions
  );

  newButton.addEventListener(
    'click',
    resetForm,
    listenerOptions
  );

  void initialize();

  // ----------------------------------------------
  // Cleanup
  // ----------------------------------------------

  return () => {
    disposed = true;
    areaRequest += 1;

    controller.abort();

    resultUrl.value = '';
  };
}
