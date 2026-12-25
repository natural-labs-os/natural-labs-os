import { confirmOrganizationStatus, organizationStatusError } from '../../components/organization-status-dialog.js';
/** Natural Labs OS — Warehouse management: create, read and update. */
import { icon } from '@fortawesome/fontawesome-svg-core';
import { faWarehouse, faPlus, faRotateRight, faXmark, faCheckCircle, faPauseCircle, faPenToSquare } from '@fortawesome/free-solid-svg-icons';
import {
  ORGANIZATION_STATUS,
  getOrganizationStatusLabel,
} from '../../config/organization-config.js';
import {
  WAREHOUSE_CREATION_LIMITS as LIMITS,
  getWarehouseCreationErrorMessage,
  normalizeWarehouseCreation,
} from '../../config/warehouse-creation-config.js';
import { getWarehouseEditVersion, getWarehouseUpdateErrorMessage, normalizeWarehouseUpdate } from '../../config/warehouse-editing-config.js';
import { createWarehouse, listWarehouses, updateWarehouse } from '../../services/warehouse-service.js';

const glyph = definition => icon(definition).html.join('');

export function renderWarehousesPage() {
  const page = document.createElement('section');
  page.className = 'warehouses-page animate-fade-up';
  // This template contains only trusted, static content and local icon markup.
  // Warehouse data is inserted with textContent below, never interpolated as HTML.
  page.innerHTML = `
    <div class="form">
      <header class="warehouse-toolbar">
        <div class="form-field"><h1>Bodegas</h1><p>Gestión y control de instalaciones.</p></div>
        <button type="button" class="btn btn--primary" data-new-warehouse aria-haspopup="dialog" aria-controls="warehouse-create-panel">
          <span class="btn__icon" aria-hidden="true">${glyph(faPlus)}</span> Nueva bodega
        </button>
      </header>
      <p class="form-field__success" data-create-success role="status" hidden></p>
      <section class="warehouse-metrics" aria-label="Resumen de bodegas">
        ${[['Total bodegas', 'total', faWarehouse], ['Activas', 'active', faCheckCircle], ['Inactivas', 'inactive', faPauseCircle]].map(([label, key, definition]) => `
          <article class="card warehouse-metric"><span class="card__icon" aria-hidden="true">${glyph(definition)}</span><div><p class="card__subtitle">${label}</p><strong data-metric="${key}">—</strong></div></article>`).join('')}
      </section>
      <section class="card" aria-labelledby="warehouse-list-title">
        <header class="card__header"><div class="card__heading"><h2 class="card__title" id="warehouse-list-title">Directorio de bodegas</h2></div></header>
        <div class="card__body form">
          <div class="warehouse-filters">
            <div class="form-field"><label class="form-field__label" for="warehouse-search">Buscar</label><input class="form-input" id="warehouse-search" type="search" placeholder="Nombre, código o ubicación"></div>
            <div class="form-field"><label class="form-field__label" for="warehouse-status">Estado</label><select class="form-select" id="warehouse-status"><option value="">Todos</option><option value="active">Activas</option><option value="inactive">Inactivas</option></select></div>
            <button type="button" class="btn btn--secondary" data-refresh-warehouses><span class="btn__icon" aria-hidden="true">${glyph(faRotateRight)}</span> Actualizar</button>
          </div>
          <p class="form-field__error" data-list-error role="alert" hidden></p>
          <div class="warehouse-table-wrap" role="region" aria-label="Directorio de bodegas" tabindex="0">
            <table class="warehouse-table"><thead><tr><th scope="col">Bodega</th><th scope="col">Ubicación</th><th scope="col">Descripción</th><th scope="col">Estado</th><th scope="col">Acciones</th></tr></thead><tbody data-warehouse-list aria-busy="true"></tbody></table>
          </div>
          <p class="form-field__hint" data-warehouse-count role="status"></p>
        </div>
      </section>
      <dialog class="modal warehouse-modal" id="warehouse-create-panel" aria-labelledby="warehouse-create-title" aria-describedby="warehouse-create-description">
        <div class="modal__panel">
          <header class="modal__header">
            <span class="modal__icon" aria-hidden="true">${glyph(faWarehouse)}</span>
            <div class="modal__heading warehouse-modal-heading"><h2 class="modal__title" id="warehouse-create-title">Nueva bodega</h2><p class="modal__description" id="warehouse-create-description">Registra una instalación de la empresa.</p></div>
            <button type="button" class="btn btn--ghost btn--icon modal__close" data-close-warehouse aria-label="Cerrar ventana">${glyph(faXmark)}</button>
          </header>
          <div class="modal__body">
          <form class="form" data-warehouse-form novalidate>
            <div class="form-row form-row--two">
              <div class="form-field">
                <label for="warehouse-name" class="form-field__label">Nombre <span class="form-field__required">*</span></label>
                <input id="warehouse-name" name="name" class="form-input" type="text" maxlength="${LIMITS.name}"
                  placeholder="Ej. Bodega Central" autocomplete="off" required>
              </div>
              <div class="form-field">
                <label for="warehouse-code" class="form-field__label">Código <span class="form-field__required">*</span></label>
                <input id="warehouse-code" name="code" class="form-input" type="text" maxlength="${LIMITS.code}"
                  placeholder="Ej. BOD-001" autocomplete="off" autocapitalize="characters" spellcheck="false"
                  aria-describedby="warehouse-code-hint" required>
                <p class="form-field__hint" id="warehouse-code-hint">Único. De 2 a 30 caracteres: letras A-Z, números y guiones.</p>
              </div>
            </div>
            <div class="form-field">
              <label for="warehouse-address" class="form-field__label">Dirección</label>
              <input id="warehouse-address" name="address" class="form-input" type="text" maxlength="${LIMITS.address}"
                placeholder="Ubicación física de la bodega">
            </div>
            <div class="form-field">
              <label for="warehouse-description" class="form-field__label">Descripción</label>
              <textarea id="warehouse-description" name="description" class="form-textarea" maxlength="${LIMITS.description}"
                rows="3" placeholder="Información adicional de la instalación"></textarea>
            </div>
            <div class="form-field">
              <p class="form-field__label" data-warehouse-status-label>Estado inicial</p>
              <div><span class="badge badge--success" data-warehouse-form-status>Activo</span></div>
            </div>
            <p class="form-field__error" data-warehouse-error role="alert" hidden></p>
            <div class="form-actions">
              <button type="button" class="btn btn--secondary" data-cancel-warehouse>Cancelar</button>
              <button type="submit" class="btn btn--primary" data-save-warehouse>Crear bodega</button>
            </div>
          </form>
          </div>
        </div>
      </dialog>
    </div>
  `;
  return page;
}

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

function renderWarehouseRow(warehouse) {
  const row = element('tr');
  const identity = element('td');
  const label = element('div', 'warehouse-identity');
  const symbol = element('span', 'card__icon');
  symbol.setAttribute('aria-hidden', 'true');
  symbol.innerHTML = glyph(faWarehouse);
  const heading = element('div');
  heading.append(element('strong', '', warehouse.name), element('p', 'card__subtitle', warehouse.code));
  label.append(symbol, heading);
  identity.append(label);
  const status = element('td');
  status.append(element('span', warehouse.status === ORGANIZATION_STATUS.ACTIVE
    ? 'badge badge--success' : 'badge badge--neutral', getOrganizationStatusLabel(warehouse.status)));
  const actions = element('td', 'warehouse-actions');
  const editButton = element('button', 'btn btn--secondary');
  editButton.type = 'button';
  editButton.dataset.editWarehouse = warehouse.id;
  editButton.setAttribute('aria-haspopup', 'dialog');
  editButton.setAttribute('aria-controls', 'warehouse-create-panel');
  editButton.setAttribute('aria-label', `Editar bodega ${warehouse.name}`);
  const editIcon = element('span', 'btn__icon');
  editIcon.setAttribute('aria-hidden', 'true');
  editIcon.innerHTML = glyph(faPenToSquare);
  editButton.append(editIcon, element('span', '', 'Editar'));
  const statusButton = element('button','btn btn--secondary',warehouse.status === 'active' ? 'Desactivar' : 'Activar');
  statusButton.type = 'button'; statusButton.dataset.statusWarehouse = warehouse.id;
  actions.append(editButton,statusButton);
  if (warehouse.status === 'active') {
    const foodLink = element('a', 'btn btn--secondary', 'Alimentación');
    foodLink.href = `/food?warehouse=${encodeURIComponent(warehouse.id)}`;
    foodLink.dataset.link = '';
    actions.append(foodLink);
  }
  row.append(identity, element('td', '', warehouse.address || 'Sin dirección'),
    element('td', '', warehouse.description || 'Sin descripción'), status, actions);
  return row;
}

const searchable = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es');

export function mountWarehousesPage(page) {
  const createPanel = page.querySelector('#warehouse-create-panel');
  const newButton = page.querySelector('[data-new-warehouse]');
  const refreshButton = page.querySelector('[data-refresh-warehouses]');
  const form = page.querySelector('[data-warehouse-form]');
  const cancelButton = page.querySelector('[data-cancel-warehouse]');
  const saveButton = page.querySelector('[data-save-warehouse]');
  const error = page.querySelector('[data-warehouse-error]');
  const success = page.querySelector('[data-create-success]');
  const listError = page.querySelector('[data-list-error]');
  const count = page.querySelector('[data-warehouse-count]');
  const list = page.querySelector('[data-warehouse-list]');
  const closeButton = page.querySelector('[data-close-warehouse]');
  const search = page.querySelector('#warehouse-search');
  const statusFilter = page.querySelector('#warehouse-status');
  const modalTitle = page.querySelector('#warehouse-create-title');
  const modalDescription = page.querySelector('#warehouse-create-description');
  const codeHint = page.querySelector('#warehouse-code-hint');
  const statusLabel = page.querySelector('[data-warehouse-status-label]');
  const formStatus = page.querySelector('[data-warehouse-form-status]');
  const metrics = Object.fromEntries(Array.from(page.querySelectorAll('[data-metric]'), node => [node.dataset.metric, node]));
  let warehouses = [];
  let available = false;
  const fields = Array.from(form.querySelectorAll('input, textarea'));
  const nameInput = form.elements.namedItem('name');
  const codeInput = form.elements.namedItem('code');
  const addressInput = form.elements.namedItem('address');
  const descriptionInput = form.elements.namedItem('description');

  let disposed = false;
  let statusModal = null;
  let saving = false;
  let loading = false;
  let loadSequence = 0;
  let editing = null;
  let needsRefresh = false;
  let opener = null;
  const isCurrent = () => !disposed && page.isConnected;

  function setMessage(node, message = '') {
    node.textContent = message;
    node.hidden = !message;
  }

  function syncButtons() {
    refreshButton.disabled = saving || loading;
    newButton.disabled = saving;
    cancelButton.disabled = saving;
    closeButton.disabled = saving;
    saveButton.disabled = saving || needsRefresh;
    saveButton.textContent = editing
      ? (saving ? 'Guardando cambios...' : 'Guardar cambios')
      : (saving ? 'Creando bodega...' : 'Crear bodega');
    cancelButton.textContent = needsRefresh ? 'Cerrar y actualizar' : 'Cancelar';
    for (const field of fields) field.disabled = saving;
    codeInput.readOnly = Boolean(editing);
    for (const b of list.querySelectorAll("button")) b.disabled = saving || loading;
  }

  function clearFieldErrors() {
    for (const field of fields) field.removeAttribute('aria-invalid');
    setMessage(error);
  }

  function setFormOpen(open) {
    if (open && !createPanel.open) {
      createPanel.showModal();
      nameInput.focus();
    } else if (!open && createPanel.open) {
      createPanel.close();
      (opener?.isConnected ? opener : newButton).focus();
      opener = null;
    }
  }

  function syncMode() {
    modalTitle.textContent = editing ? 'Editar bodega' : 'Nueva bodega';
    modalDescription.textContent = editing
      ? 'Actualiza la información de la instalación.' : 'Registra una instalación de la empresa.';
    codeHint.textContent = editing ? 'El código no se puede modificar.'
      : 'Único. De 2 a 30 caracteres: letras A-Z, números y guiones.';
    statusLabel.textContent = editing ? 'Estado actual' : 'Estado inicial';
    const status = editing?.status ?? ORGANIZATION_STATUS.ACTIVE;
    formStatus.className = status === ORGANIZATION_STATUS.ACTIVE
      ? 'badge badge--success' : 'badge badge--neutral';
    formStatus.textContent = getOrganizationStatusLabel(status);
    syncButtons();
  }

  function clearForm() {
    editing = null;
    needsRefresh = false;
    form.reset();
    clearFieldErrors();
    syncMode();
  }

  function emptyRow(message) {
    const row = element('tr');
    const cell = element('td', 'warehouse-empty', message);
    cell.colSpan = 5;
    row.append(cell);
    list.replaceChildren(row);
  }

  function renderDirectory() {
    if (!available || loading) return;
    const query = searchable(search.value.trim());
    const filtered = warehouses.filter(item => (!statusFilter.value || item.status === statusFilter.value)
      && searchable([item.name, item.code, item.address, item.description].join(' ')).includes(query));
    list.replaceChildren(...filtered.map(renderWarehouseRow));
    if (!filtered.length) emptyRow(warehouses.length ? 'No hay bodegas que coincidan con los filtros.' : 'No hay bodegas válidas registradas.');
    count.textContent = `Mostrando ${filtered.length} de ${warehouses.length} bodegas`;
  }

  async function refresh() {
    if (!isCurrent()) return;
    const sequence = ++loadSequence;
    loading = true;
    syncButtons();
    list.setAttribute('aria-busy', 'true');
    setMessage(listError);
    count.textContent = 'Consultando bodegas...';
    available = false;
    for (const metric of Object.values(metrics)) metric.textContent = '—';
    emptyRow('Consultando bodegas...');
    try {
      const result = await listWarehouses(() => isCurrent() && sequence === loadSequence);
      if (!isCurrent() || sequence !== loadSequence) return;
      warehouses = result.warehouses;
      const { invalidCount } = result;
      const active = warehouses.filter(item => item.status === ORGANIZATION_STATUS.ACTIVE).length;
      metrics.total.textContent = warehouses.length;
      metrics.active.textContent = active;
      metrics.inactive.textContent = warehouses.length - active;
      available = true;
      if (invalidCount) setMessage(listError, `${invalidCount} registros no se pudieron mostrar por información no válida. Revísalos antes de modificarlos.`);
    } catch (err) {
      if (!isCurrent() || sequence !== loadSequence) return;
      count.textContent = 'Listado no disponible.';
      emptyRow('No se pudo consultar el directorio.');
      setMessage(listError, getWarehouseCreationErrorMessage(
        ['permission-denied', 'unauthenticated', 'FORBIDDEN', 'SESSION_CHANGED', 'UNAUTHENTICATED'].includes(err?.code ?? err?.message)
          ? err : 'LIST_UNAVAILABLE'
      ));
    } finally {
      if (isCurrent() && sequence === loadSequence) {
        loading = false;
        list.setAttribute('aria-busy', 'false');
        syncButtons();
        renderDirectory();
      }
    }
  }

  function onNew() {
    if (!isCurrent() || saving) return;
    if (!createPanel.open) {
      clearForm();
      setMessage(success);
      opener = newButton;
    }
    setFormOpen(true);
  }

  async function onStatus(event) {
    const button=event.target.closest?.('[data-status-warehouse]');
    if(!button||!list.contains(button)||!isCurrent()||saving||loading||!available||createPanel.open)return;
    const warehouse=warehouses.find(w=>w.id===button.dataset.statusWarehouse);if(!warehouse)return;
    saving=true;syncButtons();setMessage(listError);setMessage(success);
    try {
      if(await confirmOrganizationStatus('warehouse',warehouse,getWarehouseEditVersion(warehouse),isCurrent,m=>statusModal=m)) {
        if(isCurrent()){setMessage(success,'Estado de la bodega actualizado.');await refresh();}
      }
    } catch(e){if(isCurrent())setMessage(listError,organizationStatusError(e));}
    finally {saving=false;if(isCurrent())syncButtons();}
  }
  function onEdit(event) {
    const button = event.target.closest?.('[data-edit-warehouse]');
    if (!button || !list.contains(button) || !isCurrent() || saving || loading || !available || createPanel.open) return;
    const warehouse = warehouses.find(item => item.id === button.dataset.editWarehouse);
    if (!warehouse) return;
    let expectedVersion;
    try {
      expectedVersion = getWarehouseEditVersion(warehouse);
    } catch (err) {
      setMessage(listError, getWarehouseUpdateErrorMessage(err));
      return;
    }
    clearForm();
    setMessage(success);
    editing = { id: warehouse.id, code: warehouse.code, status: warehouse.status, expectedVersion };
    nameInput.value = warehouse.name;
    codeInput.value = warehouse.code;
    addressInput.value = warehouse.address;
    descriptionInput.value = warehouse.description;
    opener = button;
    syncMode();
    setFormOpen(true);
  }

  function onCancel() {
    if (!isCurrent() || saving) return;
    const refreshRequired = needsRefresh;
    setFormOpen(false);
    clearForm();
    if (refreshRequired) {
      newButton.focus();
      void refresh();
    }
  }

  function onNativeCancel(event) {
    event.preventDefault();
    onCancel();
  }

  function onCodeInput() {
    if (!editing) codeInput.value = codeInput.value.toUpperCase();
  }

  function onFieldInput(event) {
    event.target.removeAttribute('aria-invalid');
    if (!needsRefresh) setMessage(error);
  }

  function showFormError(err) {
    const code = err?.code ?? err?.message;
    setMessage(error, editing ? getWarehouseUpdateErrorMessage(err) : getWarehouseCreationErrorMessage(err));
    if (editing && ['WAREHOUSE_CHANGED', 'WAREHOUSE_NOT_FOUND', 'WAREHOUSE_INVALID',
      'WAREHOUSE_VERSION_UNAVAILABLE', 'BACKEND_UNAVAILABLE', 'SESSION_CHANGED',
      'UNAUTHENTICATED', 'FORBIDDEN'].includes(code)) {
      needsRefresh = true;
      syncButtons();
    }
    const field = new Map([
      ['INVALID_WAREHOUSE_NAME', nameInput],
      ['INVALID_WAREHOUSE_CODE', codeInput],
      ['INVALID_WAREHOUSE_ADDRESS', addressInput],
      ['INVALID_WAREHOUSE_DESCRIPTION', descriptionInput],
      ['WAREHOUSE_CODE_EXISTS', codeInput],
    ]).get(code);
    if (field) {
      field.setAttribute('aria-invalid', 'true');
      field.focus();
    }
  }

  async function onSubmit(event) {
    event.preventDefault();
    if (!isCurrent() || saving || needsRefresh || !createPanel.open) return;
    clearFieldErrors();
    setMessage(success);
    const editable = {
      name: nameInput.value,
      address: addressInput.value,
      description: descriptionInput.value,
    };
    const target = editing;
    const input = target
      ? { id: target.id, expectedVersion: target.expectedVersion, ...editable }
      : { ...editable, code: codeInput.value };
    try {
      // Reject invalid input before sending an authenticated request.
      if (target) normalizeWarehouseUpdate(input);
      else normalizeWarehouseCreation(input);
    } catch (err) {
      showFormError(err);
      return;
    }
    saving = true;
    syncButtons();
    let saved = null;
    let failure = null;
    try {
      saved = target ? await updateWarehouse(input, isCurrent) : await createWarehouse(input, isCurrent);
      if (target && saved.code !== target.code) throw new Error('BACKEND_UNAVAILABLE');
    } catch (err) {
      failure = err;
    } finally {
      if (isCurrent()) {
        saving = false;
        syncButtons();
      }
    }
    if (!isCurrent()) return;
    if (failure) {
      showFormError(failure);
      return;
    }
    setFormOpen(false);
    clearForm();
    // Refresh rebuilds the table, so focus a stable control rather than a removed row.
    newButton.focus();
    search.value = '';
    statusFilter.value = '';
    setMessage(success, `Bodega ${saved.code} ${target ? 'actualizada' : 'creada'} correctamente.`);
    await refresh();
  }

  list.addEventListener('click', onEdit);
  list.addEventListener('click', onStatus);
  closeButton.addEventListener('click', onCancel);
  createPanel.addEventListener('cancel', onNativeCancel);
  search.addEventListener('input', renderDirectory);
  statusFilter.addEventListener('change', renderDirectory);
  newButton.addEventListener('click', onNew);
  cancelButton.addEventListener('click', onCancel);
  refreshButton.addEventListener('click', refresh);
  codeInput.addEventListener('input', onCodeInput);
  form.addEventListener('input', onFieldInput);
  form.addEventListener('submit', onSubmit);
  void refresh();

  return () => {
    disposed = true;
    if (createPanel.open) createPanel.close();
    list.removeEventListener('click', onEdit);
    list.removeEventListener('click', onStatus);
    statusModal?.destroy();
    closeButton.removeEventListener('click', onCancel);
    createPanel.removeEventListener('cancel', onNativeCancel);
    search.removeEventListener('input', renderDirectory);
    statusFilter.removeEventListener('change', renderDirectory);
    loadSequence += 1;
    newButton.removeEventListener('click', onNew);
    cancelButton.removeEventListener('click', onCancel);
    refreshButton.removeEventListener('click', refresh);
    codeInput.removeEventListener('input', onCodeInput);
    form.removeEventListener('input', onFieldInput);
    form.removeEventListener('submit', onSubmit);
    form.reset();
    list.replaceChildren();
  };
}
