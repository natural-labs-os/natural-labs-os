/**
 * Natural Labs OS — Collaborators directory
 */
import { collaboratorService } from '../../services/collaborator-service.js';
import { invitationService } from '../../services/invitation-service.js';
import { authorizationService } from '../../services/authorization-service.js';
import { PERMISSIONS } from '../../config/permissions-config.js';
import { getRoleLabel } from '../../config/roles-config.js';
import { getInvitationStatusLabel, getEffectiveInvitationStatus, getTimestampMillis } from '../../config/invitation-config.js';

const STATUS = { active: 'Activo', inactive: 'Inactivo', suspended: 'Suspendido' };

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function options(select, items, placeholder) {
  const previous = select.value;
  select.replaceChildren(new Option(placeholder, ''));
  for (const [value, label] of items) select.add(new Option(label, value));
  if ([...select.options].some(option => option.value === previous)) select.value = previous;
}

function fold(value) {
  return String(value ?? '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase().trim();
}

function formatDate(value) {
  const millis = getTimestampMillis(value);
  return millis == null ? '—' : new Intl.DateTimeFormat('es-GT', {
    dateStyle: 'medium', timeStyle: 'short',
  }).format(new Date(millis));
}

export function renderCollaboratorsPage() {
  const page = el('section', 'collaborators-page animate-fade-up');
  page.innerHTML = `
    <div class="form">
      <header class="form-field">
        <h1>Colaboradores</h1>
        <p class="form-field__hint">Consulta el personal y las invitaciones de tu organización.</p>
        <div class="form-actions">
          <button type="button" class="btn btn--secondary" data-refresh>Actualizar</button>
          <a class="btn btn--primary" href="/collaborators/new" data-link data-new hidden>Nuevo colaborador</a>
        </div>
      </header>
      <div class="card-grid card-grid--three" data-summary></div>
      <section class="card">
        <div class="card__body form">
          <fieldset class="form-options">
            <legend class="form-options__legend">Consultar</legend>
            <div class="form-actions" style="justify-content:flex-start">
              <label class="form-choice"><input class="form-choice__control" type="radio" name="directory-view" value="people" checked>Colaboradores</label>
              <label class="form-choice"><input class="form-choice__control" type="radio" name="directory-view" value="invites">Invitaciones</label>
            </div>
          </fieldset>
          <div class="form-field">
            <label class="form-field__label" for="directory-search">Buscar</label>
            <input id="directory-search" class="form-input" type="search" placeholder="Nombre, número de nómina o correo">
          </div>
          <div class="form-row form-row--two">
            <div class="form-field"><label class="form-field__label" for="directory-role">Rol</label><select class="form-select" id="directory-role"></select></div>
            <div class="form-field"><label class="form-field__label" for="directory-status">Estado</label><select class="form-select" id="directory-status"></select></div>
            <div class="form-field"><label class="form-field__label" for="directory-warehouse">Bodega</label><select class="form-select" id="directory-warehouse"></select></div>
            <div class="form-field"><label class="form-field__label" for="directory-area">Área</label><select class="form-select" id="directory-area"></select></div>
          </div>
          <button type="button" class="btn btn--ghost" data-clear>Limpiar filtros</button>
        </div>
      </section>
      <p class="form-field__hint" data-status role="status" aria-live="polite"></p>
      <p class="form-field__error" data-error role="alert"></p>
      <div class="form" data-results></div>
    </div>`;
  return page;
}

export function mountCollaboratorsPage(page) {
  const $ = selector => page.querySelector(selector);
  const search = $('#directory-search');
  const role = $('#directory-role');
  const status = $('#directory-status');
  const warehouse = $('#directory-warehouse');
  const area = $('#directory-area');
  const summary = $('[data-summary]');
  const results = $('[data-results]');
  const feedback = $('[data-status]');
  const error = $('[data-error]');
  const refresh = $('[data-refresh]');
  const controller = new AbortController();
  const on = (node, event, callback) => node.addEventListener(event, callback, { signal: controller.signal });
  const actor = authorizationService.getCurrentProfile();
  let disposed = false, loading = false, failed = false;
  let people = [], invites = [], org = { warehouses: [], areas: [] };
  let view = 'people';
  const newLink = $('[data-new]');
  newLink.hidden = !authorizationService.hasPermission(PERMISSIONS.COLLABORATORS_CREATE);
  if (newLink.hidden) newLink.style.display = 'none';

  function warehouseName(id) {
    return id ? org.warehouses.find(item => item.id === id)?.name ?? 'Bodega no disponible' : 'Sin bodega';
  }

  function areaName(id) {
    return org.areas.find(item => item.id === id)?.name ?? 'Área no disponible';
  }

  function populateAreas() {
    options(area, org.areas.filter(item => !warehouse.value || item.warehouseId === warehouse.value)
      .map(item => [item.id, item.name]), 'Todas las áreas');
  }

  function populateStatuses() {
    status.value = '';
    const items = view === 'people' ? Object.entries(STATUS) :
      ['pending', 'accepted', 'revoked', 'expired'].map(value => [value, getInvitationStatusLabel(value)]);
    options(status, items, 'Todos los estados');
  }

  function renderSummary() {
    summary.replaceChildren();
    if (loading || failed) return;
    const counts = [
      ['Colaboradores', people.length],
      ['Activos', people.filter(item => item.status === 'active').length],
      ['Invitaciones pendientes', invites.filter(item => getEffectiveInvitationStatus(item) === 'pending').length],
    ];
    for (const [label, count] of counts) {
      const card = el('section', 'card card--stat');
      const body = el('div', 'card__body');
      body.append(el('span', 'card__label', label), el('strong', 'card__value', String(count)));
      card.append(body);
      summary.append(card);
    }
  }

  function render() {
    results.replaceChildren();
    renderSummary();
    if (loading || failed) return;
    const rows = view === 'people' ? people : invites;
    const visible = rows.filter(item =>
      (!role.value || item.role === role.value) &&
      (!status.value || (view === 'people' ? item.status : getEffectiveInvitationStatus(item)) === status.value) &&
      (!warehouse.value || item.warehouseId === warehouse.value) &&
      (!area.value || item.areaIds.includes(area.value)) &&
      (!search.value.trim() || fold([item.displayName, item.employeeNumber, item.email].join(' ')).includes(fold(search.value)))
    );
    feedback.textContent = `${visible.length} de ${rows.length} ${view === 'people' ? 'colaboradores' : 'invitaciones'}`;
    if (!visible.length) {
      const card = el('div', 'card');
      card.append(el('p', 'card__body', rows.length ? 'No hay resultados con estos filtros.' : 'No hay registros disponibles.'));
      results.append(card);
      return;
    }
    const grid = el('div', 'card-grid card-grid--two');
    for (const item of visible) {
      const card = el('article', 'card');
      const header = el('header', 'card__header');
      const heading = el('div', 'card__heading');
      heading.append(el('h2', 'card__title', item.displayName),
        el('p', 'card__subtitle', `${item.employeeNumber ?? item.email} · ${getRoleLabel(item.role)}`));
      header.append(heading);
      const body = el('div', 'card__body form-field');
      const state = view === 'people' ? STATUS[item.status] ?? item.status : getInvitationStatusLabel(getEffectiveInvitationStatus(item));
      body.append(el('p', 'form-field__label', state),
        el('p', 'form-field__hint', `Bodega: ${warehouseName(item.warehouseId)}`),
        el('p', 'form-field__hint', `Áreas: ${item.areaIds.map(areaName).join(', ') || 'Sin áreas'}`));
      if (view === 'invites') body.append(el('p', 'form-field__hint', `Creada: ${formatDate(item.createdAt)}`),
        el('p', 'form-field__hint', `Vence: ${formatDate(item.expiresAt)}`));
      card.append(header, body);
      grid.append(card);
    }
    results.append(grid);
  }

  async function load() {
    if (loading || disposed) return;
    loading = true; failed = false;
    refresh.disabled = true;
    page.setAttribute('aria-busy', 'true');
    error.textContent = '';
    feedback.textContent = 'Cargando información empresarial...';
    people = []; invites = [];
    render();
    try {
      const [p, i, o] = await Promise.all([
        collaboratorService.listCollaborators(),
        invitationService.listInvitations(),
        collaboratorService.listOrganization(),
      ]);
      if (disposed) return;
      collaboratorService.assertActor(actor);
      people = p; invites = i; org = o;
      options(warehouse, org.warehouses.map(item => [item.id, item.name]), 'Todas las bodegas');
      populateAreas();
    } catch (err) {
      if (disposed) return;
      failed = true;
      feedback.textContent = '';
      error.textContent = err?.code === 'permission-denied' ? 'No tienes autorización para consultar esta información.' :
        err?.code === 'failed-precondition' ? 'La consulta requiere un índice de Firestore. Comunícate con el administrador.' :
        'No se pudo cargar el directorio. Intenta actualizar.';
      // Do not log records or invitation tokens.
      console.warn('[Natural Labs OS] Directory load:', err?.code ?? err?.message);
    } finally {
      loading = false;
      if (!disposed) {
        refresh.disabled = false;
        page.setAttribute('aria-busy', 'false');
        render();
      }
    }
  }

  options(role, authorizationService.getManageableRoles().map(value => [value, getRoleLabel(value)]), 'Todos los roles');
  options(warehouse, [], 'Todas las bodegas');
  populateAreas();
  populateStatuses();
  on(search, 'input', render);
  on(role, 'change', render);
  on(status, 'change', render);
  on(area, 'change', render);
  on(warehouse, 'change', () => { populateAreas(); render(); });
  for (const radio of page.querySelectorAll('[name="directory-view"]')) on(radio, 'change', () => {
    if (radio.checked) { view = radio.value; populateStatuses(); render(); }
  });
  on($('[data-clear]'), 'click', () => {
    search.value = role.value = status.value = warehouse.value = area.value = '';
    populateAreas(); render();
  });
  on(refresh, 'click', load);
  void load();
  return () => {
    disposed = true;
    controller.abort();
    people = []; invites = []; org = { warehouses: [], areas: [] };
    results.replaceChildren();
    summary.replaceChildren();
  };
}
