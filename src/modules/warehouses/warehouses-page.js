/** Natural Labs OS — Warehouse management: create and read. */
import { icon } from '@fortawesome/fontawesome-svg-core';
import { faWarehouse, faPlus, faRotateRight, faXmark, faCheckCircle, faPauseCircle } from '@fortawesome/free-solid-svg-icons';
import {
  ORGANIZATION_STATUS,
  getOrganizationStatusLabel,
} from '../../config/organization-config.js';
import {
  WAREHOUSE_CREATION_LIMITS as LIMITS,
  getWarehouseCreationErrorMessage,
  normalizeWarehouseCreation,
} from '../../config/warehouse-creation-config.js';
import { createWarehouse, listWarehouses } from '../../services/warehouse-service.js';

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
            <table class="warehouse-table"><thead><tr><th scope="col">Bodega</th><th scope="col">Ubicación</th><th scope="col">Descripción</th><th scope="col">Estado</th></tr></thead><tbody data-warehouse-list aria-busy="true"></tbody></table>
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
              <p class="form-field__label">Estado inicial</p>
              <div><span class="badge badge--success">Activo</span></div>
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
  row.append(identity, element('td', '', warehouse.address || 'Sin dirección'),
    element('td', '', warehouse.description || 'Sin descripción'), status);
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
  const metrics = Object.fromEntries(Array.from(page.querySelectorAll('[data-metric]'), node => [node.dataset.metric, node]));
  let warehouses = [];
  let available = false;
  const fields = Array.from(form.querySelectorAll('input, textarea'));
  const nameInput = form.elements.namedItem('name');
  const codeInput = form.elements.namedItem('code');
  const addressInput = form.elements.namedItem('address');
  const descriptionInput = form.elements.namedItem('description');

  let disposed = false;
  let saving = false;
  let loading = false;
  let loadSequence = 0;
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
    saveButton.disabled = saving;
    saveButton.textContent = saving ? 'Creando bodega...' : 'Crear bodega';
    for (const field of fields) field.disabled = saving;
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
      newButton.focus();
    }
  }

  function clearForm() {
    form.reset();
    clearFieldErrors();
  }

  function emptyRow(message) {
    const row = element('tr');
    const cell = element('td', 'warehouse-empty', message);
    cell.colSpan = 4;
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
    }
    setFormOpen(true);
  }

  function onCancel() {
    if (!isCurrent() || saving) return;
    clearForm();
    setFormOpen(false);
  }

  function onNativeCancel(event) {
    event.preventDefault();
    onCancel();
  }

  function onCodeInput() {
    codeInput.value = codeInput.value.toUpperCase();
  }

  function onFieldInput(event) {
    event.target.removeAttribute('aria-invalid');
    setMessage(error);
  }

  function showFormError(err) {
    const code = err?.code ?? err?.message;
    setMessage(error, getWarehouseCreationErrorMessage(err));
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
    if (!isCurrent() || saving || !createPanel.open) return;
    clearFieldErrors();
    setMessage(success);
    const input = {
      name: nameInput.value,
      code: codeInput.value,
      address: addressInput.value,
      description: descriptionInput.value,
    };
    try {
      // Reject invalid input before sending an authenticated request.
      normalizeWarehouseCreation(input);
    } catch (err) {
      showFormError(err);
      return;
    }
    saving = true;
    syncButtons();
    let created = null;
    let failure = null;
    try {
      created = await createWarehouse(input, isCurrent);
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
    clearForm();
    setFormOpen(false);
    search.value = '';
    statusFilter.value = '';
    setMessage(success, `Bodega ${created.code} creada correctamente.`);
    await refresh();
  }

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
