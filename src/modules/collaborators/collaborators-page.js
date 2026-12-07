/**
 * Natural Labs OS — Collaborators directory
 */
import { canResetTarget, isResetCredentialError, resetCollaboratorPassword } from '../../services/password-reset-service.js';
import { collaboratorService } from '../../services/collaborator-service.js';
import { bulkManageCollaborators, canBulkManage } from '../../services/collaborator-bulk-service.js';
import { BULK_LIMIT, BULK_ERRORS, collaboratorBulkVersion } from '../../config/collaborator-bulk-config.js';
import { invitationService } from '../../services/invitation-service.js';
import { authorizationService } from '../../services/authorization-service.js';
import { PERMISSIONS, getEligibleRolePermissions, getPermissionLabel, getPermissionDescription } from '../../config/permissions-config.js';
import { getRoleLabel } from '../../config/roles-config.js';
import { getInvitationStatusLabel, getEffectiveInvitationStatus, getTimestampMillis, getInvitationErrorMessage } from '../../config/invitation-config.js';

import { createModal, MODAL_VARIANTS } from '../../components/modal.js';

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
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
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
  let modal = null, acting = false;
  let bulkAction = '';
  const selected = new Set();
  const bulkLabels = {activate:'Activar',deactivate:'Desactivar',transfer:'Trasladar / reasignar'};
  const bulkPermissions = {activate:PERMISSIONS.COLLABORATORS_ACTIVATE,deactivate:PERMISSIONS.COLLABORATORS_DEACTIVATE,transfer:PERMISSIONS.COLLABORATORS_UPDATE};
  const bulkAllowed = action => authorizationService.hasPermission(PERMISSIONS.COLLABORATORS_READ) && authorizationService.hasPermission(bulkPermissions[action]) && (action !== 'transfer' || ['owner','warehouse-manager'].includes(actor?.role));
  const bulkActions = Object.keys(bulkLabels).filter(bulkAllowed);
  const eligible = item => Boolean(bulkAction && bulkAllowed(bulkAction) && canBulkManage(item,bulkAction));
  const canManageInvites = () => authorizationService.hasPermission(PERMISSIONS.COLLABORATORS_CREATE);
  const inviteRadio = page.querySelector('[value="invites"]');
  if (!canManageInvites()) {
    inviteRadio.closest('label').hidden = true;
    inviteRadio.closest('label').style.display = 'none';
  }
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
    const visible = view === 'people';
    status.closest('.form-field').hidden = !visible;
    status.closest('.form-field').style.display = visible ? '' : 'none';
    options(status, Object.entries(STATUS), 'Todos los estados');
  }

  function renderSummary() {
    summary.replaceChildren();
    if (loading || failed) return;
    const counts = [
      ['Colaboradores', people.length],
      ['Activos', people.filter(item => item.status === 'active').length],
      ...(canManageInvites() ? [['Invitaciones pendientes', invites.filter(item => getEffectiveInvitationStatus(item) === 'pending').length]] : []),
    ];
    for (const [label, count] of counts) {
      const card = el('section', 'card card--stat');
      const body = el('div', 'card__body');
      body.append(el('span', 'card__label', label), el('strong', 'card__value', String(count)));
      card.append(body);
      summary.append(card);
    }
  }

  async function openAction(item, action) {
    if (disposed || acting || loading || !canManageInvites()) return;
    acting = true;
    error.textContent = '';
    try {
      collaboratorService.assertActor(actor);
      const current = await invitationService.getInvitation(item.token);
      if (disposed) return;
      if (!canManageInvites() || !authorizationService.canManageRole(current.role) ||
          (actor.role !== 'owner' && current.warehouseId !== actor.warehouseId)) {
        throw new Error('invitation/unauthorized');
      }
      if (getEffectiveInvitationStatus(current) !== 'pending') {
        await load();
        throw new Error('invitation/invalid-data');
      }
      if (action === 'copy') {
        const content = el('div', 'form');
        const label = el('label', 'form-field__label', 'Enlace privado de registro');
        label.htmlFor = 'directory-invite-url';
        const input = el('input', 'form-input');
        input.id = label.htmlFor; input.readOnly = true;
        input.value = invitationService.getInvitationUrl(current.token);
        const copy = el('button', 'btn btn--secondary', 'Copiar enlace');
        copy.type = 'button';
        const feedback = el('p', 'form-field__hint');
        feedback.setAttribute('role', 'status');
        copy.addEventListener('click', async () => {
          try {
            collaboratorService.assertActor(actor);
            if (!canManageInvites() || getEffectiveInvitationStatus(current) !== 'pending') throw new Error();
            await navigator.clipboard.writeText(input.value);
            feedback.textContent = 'Enlace copiado.';
          } catch {
            if (!disposed && canManageInvites() && getEffectiveInvitationStatus(current) === 'pending') {
              input.focus(); input.select();
              feedback.textContent = 'Copia manualmente el enlace seleccionado.';
            } else { input.value = ''; feedback.textContent = 'Enlace no disponible.'; }
          }
        });
        content.append(label, input, copy, feedback);
        modal = createModal({ title: 'Compartir invitación', description: 'Comparte este enlace únicamente con el colaborador asignado. Su disponibilidad se valida al abrirlo.', content, confirmLabel: 'Cerrar' });
        await modal.open();
        input.value = '';
      } else {
        modal = createModal({ title: 'Cancelar invitación', description: `¿Cancelar la invitación de ${current.displayName}? El enlace dejará de funcionar. La invitación se eliminará definitivamente y su reserva pendiente quedará libre si todavía le pertenece.`, variant: MODAL_VARIANTS.DANGER, confirmLabel: 'Cancelar invitación', cancelLabel: 'Volver' });
        const answer = await modal.open();
        if (answer !== 'confirmed' || disposed) return;
        collaboratorService.assertActor(actor);
        await invitationService.revokeInvitation(current.token);
        if (!disposed) { await load(); if (!failed) feedback.textContent = 'Invitación eliminada correctamente.'; }
      }
    } catch (err) {
      if (!disposed) error.textContent = getInvitationErrorMessage(err);
    } finally {
      modal?.destroy(); modal = null; acting = false;
    }
  }

  async function editPerson(item) {
    if (disposed || acting || loading || !authorizationService.canUpdateCollaborator(item)) return;
    acting = true;
    error.textContent = '';
    try {
      collaboratorService.assertActor(actor);
      const content = el('div', 'form');
      const name = el('input', 'form-input');
      name.value = item.displayName; name.maxLength = 150;
      const field = (label, control) => {
        const wrap = el('label', 'form-field');
        wrap.append(el('span', 'form-field__label', label), control);
        content.append(wrap);
      };
      field('Nombre completo', name);
      const assignable = item.status === 'active' && ['operator', 'area-manager', 'warehouse-manager'].includes(item.role);
      const change = el('input'); change.type = 'checkbox'; change.className = 'form-choice__control';
      const assignment = el('div', 'form');
      const destination = el('select', 'form-select');
      const nextRole = el('select', 'form-select');
      const choices = el('fieldset', 'form-options');
      if (assignable) {
        const toggle = el('label', 'form-choice');
        toggle.append(change, el('span', 'form-choice__label', 'Modificar rol, bodega o áreas'));
        content.append(toggle, assignment);
        const roles = authorizationService.getManageableRoles().filter(r => ['operator', 'area-manager', 'warehouse-manager'].includes(r));
        options(nextRole, roles.map(r => [r, getRoleLabel(r)]), 'Selecciona un rol');
        nextRole.value = item.role;
        const roleLabel = el('label', 'form-field'); roleLabel.append(el('span', 'form-field__label', 'Rol empresarial'), nextRole);
        const label = el('label', 'form-field'); label.append(el('span', 'form-field__label', 'Bodega'), destination);
        const hint = el('p', 'form-field__hint');
        assignment.append(roleLabel, label, choices, hint);
        const renderChoices = () => {
          choices.replaceChildren(el('legend', 'form-options__legend', 'Áreas (1 a 3)'));
          const manager = nextRole.value === 'warehouse-manager';
          choices.style.display = manager ? 'none' : '';
          if (manager) return;
          for (const a of org.areas.filter(a => a.status === 'active' && a.warehouseId === destination.value)) {
            const input = el('input', 'form-choice__control'); input.type = 'checkbox'; input.value = a.id;
            input.checked = destination.value === item.warehouseId && item.areaIds.includes(a.id);
            const label = el('label', 'form-choice'); label.append(input, el('span', 'form-choice__label', a.name)); choices.append(label);
          }
        };
        const renderDestinations = () => {
          const prior = destination.value || item.warehouseId;
          const allowed = org.warehouses.filter(w => w.status === 'active' && (actor.role === 'owner' || w.id === actor.warehouseId));
          options(destination, allowed.map(w => [w.id, w.name]), 'Selecciona una bodega');
          destination.value = allowed.some(w => w.id === prior) ? prior : '';
          destination.disabled = actor.role !== 'owner';
          hint.textContent = nextRole.value !== item.role ? 'Al cambiar de rol se retiran los permisos administrativos anteriores. El Owner podrá asignarlos posteriormente.' : 'El traslado conserva las credenciales y permisos actuales. No traslada al resto del personal.';
          renderChoices();
        };
        nextRole.addEventListener('change', renderDestinations);
        destination.addEventListener('change', renderChoices);
        change.addEventListener('change', () => { assignment.style.display = change.checked ? '' : 'none'; });
        assignment.style.display = 'none'; renderDestinations();
      }
      modal = createModal({title: 'Editar colaborador', description: `${item.employeeNumber ?? item.email} · ${getRoleLabel(item.role)}`, content, confirmLabel: 'Guardar cambios', cancelLabel: 'Volver'});
      const answer = await modal.open();
      if (answer !== 'confirmed' || disposed) return;
      const changes = {displayName: name.value, expectedVersion: collaboratorBulkVersion(item)};
      if (assignable && change.checked) {
        changes.role = nextRole.value;
        changes.warehouseId = destination.value;
        changes.areaIds = nextRole.value === 'warehouse-manager' ? [] : [...choices.querySelectorAll('input:checked')].map(input => input.value);
      }
      await collaboratorService.updateCollaborator(item.uid, changes);
      if (!disposed) { await load(); if (!failed) feedback.textContent = 'Colaborador actualizado correctamente.'; }
    } catch (err) {
      if (!disposed) error.textContent = ({'collaborator/invalid-name':'Introduce un nombre de 2 a 150 caracteres.', 'collaborator/invalid-assignment':'Selecciona una bodega válida y entre una y tres áreas.', 'collaborator/stale':'La asignación cambió. Actualiza el directorio antes de continuar.', 'collaborator/warehouse-unavailable':'La bodega no está disponible o está inactiva.', 'collaborator/area-unavailable':'Una o más áreas están inactivas, no existen o no pertenecen a la bodega.', 'collaborator/unauthorized':'No tienes autorización para editar este colaborador.', 'collaborator/session-changed':'La sesión cambió. Inicia sesión nuevamente.', 'collaborator/invalid-profile':'El perfil contiene datos no válidos.', 'collaborator/security-pending':'El colaborador tiene una operación de seguridad pendiente.', 'collaborator/backend-unavailable':'No se pudo confirmar la actualización. Actualiza el directorio antes de reintentar.', 'permission-denied':'Cambio no autorizado o asignación no disponible.'})[err?.code ?? err?.message] ?? 'No se pudo actualizar el colaborador.';
    } finally { modal?.destroy(); modal = null; acting = false; }
  }

  function canManagePermissions(item) {
    return authorizationService.getCurrentProfile()?.role === 'owner' &&
      item.role === 'warehouse-manager' &&
      authorizationService.canAssignPermissions(item, []);
  }

  async function editPermissions(item) {
    if (disposed || acting || loading || !canManagePermissions(item)) return;
    acting = true;
    error.textContent = '';
    try {
      collaboratorService.assertActor(actor);
      const content = el('div', 'form');
      const eligible = getEligibleRolePermissions(item.role);
      const choices = el('fieldset', 'form-options');
      choices.append(el('legend', 'form-options__legend', 'Permisos administrativos'));
      const count = el('p', 'form-field__hint');
      count.setAttribute('role', 'status');
      const toggle = el('button', 'btn btn--ghost', 'Seleccionar todos');
      toggle.type = 'button';
      const controls = eligible.map(permission => {
        const input = el('input', 'form-choice__control');
        input.type = 'checkbox';
        input.value = permission;
        input.checked = item.permissions.includes(permission);
        const label = el('label', 'form-choice');
        const text = el('span', 'form-choice__label');
        const detail = el('small', 'form-field__hint', getPermissionDescription(permission));
        detail.style.display = 'block';
        text.append(el('span', '', getPermissionLabel(permission)), detail);
        label.append(input, text);
        choices.append(label);
        return input;
      });
      const sync = () => {
        const selected = controls.filter(input => input.checked).length;
        count.textContent = `${selected} de ${controls.length} permisos concedidos.`;
        toggle.textContent = selected === controls.length ? 'Retirar todos' : 'Seleccionar todos';
      };
      choices.addEventListener('change', sync);
      toggle.addEventListener('click', () => {
        const checked = !controls.every(input => input.checked);
        controls.forEach(input => { input.checked = checked; });
        sync();
      });
      content.append(count, toggle, choices,
        el('p', 'form-field__hint', 'El permiso de restablecimiento permite gestionar contraseñas dentro del alcance autorizado. Los cambios de permisos no modifican las credenciales.'));
      sync();
      modal = createModal({
        title: 'Administrar permisos',
        description: `${item.displayName} · ${item.employeeNumber ?? item.email}`,
        content, confirmLabel: 'Guardar permisos', cancelLabel: 'Cancelar',
      });
      const answer = await modal.open();
      if (answer !== 'confirmed' || disposed) return;
      collaboratorService.assertActor(actor);
      const selected = controls.filter(input => input.checked).map(input => input.value);
      await collaboratorService.updatePermissions(item.uid, selected, [...item.permissions], item.warehouseId);
      if (!disposed) {
        await load();
        if (!failed) feedback.textContent = 'Permisos actualizados correctamente.';
      }
    } catch (err) {
      if (!disposed) error.textContent = ({
        'collaborator/stale': 'El perfil o sus permisos cambiaron. Actualiza el directorio.',
        'collaborator/invalid-permissions': 'La selección contiene permisos no válidos.',
        'collaborator/unauthorized': 'No tienes autorización para modificar estos permisos.',
        'permission-denied': 'No tienes autorización para modificar estos permisos.',
      })[err?.code ?? err?.message] ?? 'No se pudieron actualizar los permisos.';
    } finally {
      modal?.destroy(); modal = null; acting = false;
    }
  }

  async function changeStatus(item) {
    const activate = item.status === 'inactive';
    const allowed = activate ? authorizationService.canActivateCollaborator(item) :
      authorizationService.canDeactivateCollaborator(item);
    if (disposed || acting || loading || !allowed) return;
    acting = true;
    error.textContent = '';
    try {
      collaboratorService.assertActor(actor);
      const action = activate ? 'Activar' : 'Desactivar';
      const manager = item.role === 'warehouse-manager';
      modal = createModal({
        title: `${action} colaborador`,
        description: `${item.displayName} · ${item.employeeNumber ?? item.email}. ` +
          (activate ? 'Recuperará el acceso empresarial según sus permisos.' :
            'Perderá el acceso empresarial. Su identidad y asignaciones se conservarán.') +
          (manager ? (activate ? ' Su bodega debe estar activa y disponible.' :
            ' Se liberará la responsabilidad de su bodega.') : ''),
        variant: activate ? MODAL_VARIANTS.CONFIRMATION : MODAL_VARIANTS.DANGER,
        confirmLabel: action, cancelLabel: 'Cancelar',
      });
      if (await modal.open() !== 'confirmed' || disposed) return;
      await collaboratorService.updateStatus(item.uid, item.status, item.role, item.warehouseId);
      if (!disposed) {
        await load();
        if (!failed) feedback.textContent = activate ? 'Colaborador activado.' : 'Colaborador desactivado.';
      }
    } catch (err) {
      if (!disposed) error.textContent = ({
        'collaborator/stale': 'La información cambió. Actualiza el directorio.',
        'collaborator/warehouse-unavailable': 'La bodega no está disponible o está inactiva. No se puede reactivar al encargado.',
        'collaborator/unauthorized': 'No tienes autorización para cambiar este estado.',
        'permission-denied': 'No se autorizó el cambio. Comprueba permisos y asignaciones vigentes.',
      })[err?.code ?? err?.message] ?? 'No se pudo cambiar el estado del colaborador.';
    } finally {
      modal?.destroy(); modal = null; acting = false;
    }
  }

  async function resetPersonPassword(item) {
    if (disposed || acting || loading || !canResetTarget(item)) return;
    acting = true;
    error.textContent = '';
    let passwordInput = null, secretInput = null, temporaryPassword = '';
    try {
      collaboratorService.assertActor(actor);
      modal = createModal({
        title: 'Restablecer contraseña',
        description: `${item.displayName} · ${item.employeeNumber ?? item.email}. ` +
          'La contraseña anterior se invalidará y el colaborador deberá establecer una nueva antes de acceder al sistema.',
        variant: MODAL_VARIANTS.DANGER, confirmLabel: 'Continuar', cancelLabel: 'Cancelar',
      });
      if (await modal.open() !== 'confirmed' || disposed) return;
      modal.destroy(); modal = null;
      let retryMessage = '';
      while (!disposed) {
        collaboratorService.assertActor(actor);
        if (!canResetTarget(item)) throw new Error('FORBIDDEN');

        const content = el('div', 'form');
        const account = el('p', 'form-field__hint',
          `Confirma la cuenta ${actor.displayName} · ${actor.employeeNumber ?? actor.email}.`);
        const field = el('div', 'form-field');
        const label = el('label', 'form-field__label', 'Tu contraseña administrativa');
        label.htmlFor = 'reset-admin-password';
        passwordInput = el('input', 'form-input');
        passwordInput.id = label.htmlFor;
        passwordInput.type = 'password';
        passwordInput.autocomplete = 'current-password';
        passwordInput.required = true;
        const toggle = el('button', 'btn btn--ghost', 'Mostrar contraseña');
        toggle.type = 'button';
        toggle.setAttribute('aria-pressed', 'false');
        toggle.addEventListener('click', () => {
          const show = passwordInput.type === 'password';
          passwordInput.type = show ? 'text' : 'password';
          toggle.textContent = show ? 'Ocultar contraseña' : 'Mostrar contraseña';
          toggle.setAttribute('aria-pressed', String(show));
        });
        field.append(label, passwordInput, toggle);
        content.append(account, field, el('p', 'form-field__hint',
          'Introduce tu propia contraseña, no la del colaborador. Tu contraseña no se envía a la API administrativa.'));
        if (retryMessage) {
          const message = el('p', 'form-field__error', retryMessage);
          message.setAttribute('role', 'alert');
          content.append(message);
        }
        modal = createModal({ title: 'Confirma tu identidad', content,
          confirmLabel: 'Restablecer', cancelLabel: 'Cancelar', variant: MODAL_VARIANTS.CONFIRMATION });
        const decision = await modal.open();
        if (decision !== 'confirmed' || disposed) return;
        collaboratorService.assertActor(actor);
        if (!passwordInput.value) {
          retryMessage = 'Introduce tu contraseña administrativa.';
          modal.destroy(); modal = null;
          continue;
        }
        // Capture the value before cleaning the form. Do not trim passwords.
        let enteredPassword = passwordInput.value;
        passwordInput.value = '';
        modal.destroy(); modal = null;
        feedback.textContent = 'Confirmando identidad y restableciendo contraseña…';
        try {
          const pending = resetCollaboratorPassword(item, enteredPassword, actor.uid, () => !disposed);
          enteredPassword = '';
          temporaryPassword = await pending;
          break;
        } catch (err) {
          if (disposed) return;
          if (!isResetCredentialError(err)) throw err;
          // Retry only after a confirmed credential rejection, before the API call.
          retryMessage = 'Firebase no pudo confirmar tu contraseña. Verifica la cuenta y vuelve a introducirla.';
          feedback.textContent = '';
        } finally {
          enteredPassword = '';
        }
      }
      if (disposed) return;
      const result = el('div', 'form-field');
      const secretLabel = el('label', 'form-field__label', 'Contraseña temporal');
      secretLabel.htmlFor = 'reset-temporary-password';
      secretInput = el('input', 'form-input');
      secretInput.id = secretLabel.htmlFor;
      secretInput.type = 'text';
      secretInput.readOnly = true;
      secretInput.autocomplete = 'off';
      secretInput.spellcheck = false;
      secretInput.value = temporaryPassword;
      temporaryPassword = '';
      const copy = el('button', 'btn btn--secondary', 'Copiar contraseña');
      copy.type = 'button';
      const copyStatus = el('p', 'form-field__hint', 'Guárdala de forma segura antes de cerrar. No podrás recuperarla desde el sistema.');
      copyStatus.setAttribute('role', 'status');
      copy.addEventListener('click', async () => {
        if (disposed || !secretInput.value) return;
        try {
          await navigator.clipboard.writeText(secretInput.value);
          copyStatus.textContent = 'Contraseña copiada. Elimina el contenido del portapapeles después de entregarla.';
        } catch {
          secretInput.select();
          copyStatus.textContent = 'No se pudo copiar automáticamente. Copia el texto seleccionado manualmente.';
        }
      });
      result.append(secretLabel, secretInput, copy, copyStatus);
      modal = createModal({ title: 'Contraseña restablecida', content: result,
        variant: MODAL_VARIANTS.SUCCESS, confirmLabel: 'Finalizar', dismissible: false });
      await modal.open();
      secretInput.value = '';
      modal.destroy(); modal = null;
      if (!disposed) {
        await load();
        if (!failed) feedback.textContent = 'Contraseña restablecida. Cambio obligatorio pendiente.';
      }
    } catch (err) {
      if (!disposed) {
        error.textContent = ({
          'auth/missing-password': 'Introduce tu contraseña administrativa.',
          'reset/invalid-admin-password': 'Firebase no pudo confirmar tu contraseña administrativa.',
          'auth/network-request-failed': 'No se pudo conectar con Firebase. Comprueba tu conexión.',
          'auth/user-disabled': 'Tu cuenta de autenticación está deshabilitada.',
          'auth/user-mismatch': 'La cuenta autenticada no coincide con la cuenta administrativa.',
          'auth/invalid-credential': 'No se pudo confirmar tu contraseña.',
          'auth/wrong-password': 'No se pudo confirmar tu contraseña.',
          'auth/invalid-login-credentials': 'No se pudo confirmar tu contraseña.',
          'auth/too-many-requests': 'Demasiados intentos. Intenta más tarde.',
          'RECENT_LOGIN_REQUIRED': 'Confirma nuevamente tu identidad.',
          'UNAUTHENTICATED': 'Tu sesión no es válida. Inicia sesión nuevamente.',
          'FORBIDDEN': 'No tienes autorización para este restablecimiento.',
          'NOT_FOUND': 'El servicio de restablecimiento no está disponible.',
          'RESET_ALREADY_PENDING': 'Hay una operación de seguridad en ejecución.',
          'RESET_RECOVERY_REQUIRED': 'Operación incompleta. Actualiza el directorio y verifica el estado antes de solicitar otra contraseña.',
          'BACKEND_UNAVAILABLE': 'No se pudo confirmar el estado de la operación. Revisa el perfil antes de reintentar.',
          'reset/uncertain': 'No se pudo confirmar el resultado. Revisa el perfil antes de reintentar.',
          'reset/result-unavailable': 'La sesión cambió después de la solicitud. Revisa el estado del colaborador.',
          'reset/session-changed': 'La sesión cambió. Actualiza el directorio.',
          'reset/busy': 'Ya existe una operación en curso.',
        })[err?.code ?? err?.message] ?? 'No se pudo completar el restablecimiento. Revisa el estado del colaborador antes de repetirlo.';
        feedback.textContent = '';
      }
    } finally {
      if (passwordInput) passwordInput.value = '';
      if (secretInput) secretInput.value = '';
      temporaryPassword = '';
      modal?.destroy(); modal = null; acting = false;
    }
  }

  async function openBulk() {
    if (disposed || acting || loading || failed || !bulkAction || !bulkAllowed(bulkAction)) return;
    const action = bulkAction;
    const targets = people.filter(item => selected.has(item.uid));
    if (!targets.length || targets.length > BULK_LIMIT || targets.length !== selected.size || !targets.every(eligible)) return;
    acting = true;
    syncBulkControls();
    error.textContent = '';
    const input = {action,targets:targets.map(item => ({uid:item.uid,expectedVersion:collaboratorBulkVersion(item)}))};
    try {
      collaboratorService.assertActor(actor);
      const content = el('div','form');
      const names = el('div','form-field');
      names.append(el('p','form-field__label',`${targets.length} colaboradores seleccionados`));
      const roster = el('ul','form-field__hint');
      for (const item of targets) roster.append(el('li','',`${item.displayName} · ${item.employeeNumber ?? item.email} · ${warehouseName(item.warehouseId)}`));
      names.append(roster); content.append(names);
      if (action === 'transfer') {
        const destinations = org.warehouses.filter(w => w.status === 'active' && (actor.role === 'owner' || w.id === actor.warehouseId) && targets.every(t => t.role !== 'warehouse-manager' || t.warehouseId !== w.id));
        if (!destinations.length) throw new Error('INVALID_ASSIGNMENT');
        const requiresAreas = targets.some(t => t.role !== 'warehouse-manager');
        const destination = el('select','form-select'); destination.id='bulk-destination';
        const label = el('label','form-field__label','Bodega de destino');label.htmlFor=destination.id;
        options(destination,destinations.map(w=>[w.id,w.name]),'Selecciona una bodega');
        const areasBox = el('fieldset','form-options');
        const hint = el('p','form-field__hint','Selecciona de 1 a 3 áreas comunes para los encargados de área y operativos. Los encargados de bodega no reciben áreas. Para destinos de área distintos, realiza operaciones separadas.');
        const validation = el('p','form-field__error'); validation.setAttribute('role','alert');
        const renderAreas = () => {
          areasBox.replaceChildren(el('legend','form-options__legend','Áreas de destino'));
          if (!requiresAreas) return;
          const choices = org.areas.filter(a=>a.status === 'active' && a.warehouseId === destination.value);
          if (!choices.length) areasBox.append(el('p','form-field__hint','No hay áreas activas disponibles.'));
          for (const item of choices) {
            const choice = el('label','form-choice'); const check = el('input','form-choice__control'); check.type='checkbox';check.value=item.id;
            choice.append(check,document.createTextNode(item.name));areasBox.append(choice);
          }
        };
        destination.addEventListener('change',renderAreas);renderAreas();
        content.append(label,destination);
        if (requiresAreas) content.append(hint,areasBox);
        content.append(validation);
        while (!disposed) {
          modal = createModal({title:'Configurar traslado masivo',content,confirmLabel:'Revisar traslado',cancelLabel:'Cancelar'});
          const answer = await modal.open();modal.destroy();modal=null;
          if (answer !== 'confirmed' || disposed) return;
          const areaIds = requiresAreas ? [...areasBox.querySelectorAll('input:checked')].map(c=>c.value) : [];
          if (!destinations.some(w=>w.id === destination.value) || (requiresAreas && (areaIds.length < 1 || areaIds.length > 3))) {
            validation.textContent='Selecciona una bodega y, cuando corresponda, entre una y tres áreas activas.';continue;
          }
          input.warehouseId=destination.value;input.areaIds=areaIds;break;
        }
        if (disposed) return;
      }
      const review = el('div','form');
      review.append(names);
      if (action === 'transfer') review.append(el('p','form-field__hint',`Destino: ${warehouseName(input.warehouseId)}. Áreas comunes: ${input.areaIds.map(areaName).join(', ') || 'Sin áreas'}. Se conservarán roles y permisos.`));
      else review.append(el('p','form-field__hint',action === 'deactivate' ? 'Se bloqueará el acceso empresarial. Se conservarán identidad, historial y asignaciones.' : 'Se restablecerá el acceso empresarial si todas las asignaciones siguen siendo válidas.'));
      review.append(el('p','form-field__hint','La operación se aplicará a todos los seleccionados o a ninguno.'));
      modal = createModal({title:`${bulkLabels[action]} colaboradores`,content:review,variant:action === 'deactivate'?MODAL_VARIANTS.DANGER:MODAL_VARIANTS.CONFIRMATION,confirmLabel:bulkLabels[action],cancelLabel:'Cancelar'});
      if (await modal.open() !== 'confirmed' || disposed) return;
      modal.destroy();modal=null;
      collaboratorService.assertActor(actor);
      feedback.textContent='Procesando operación masiva…';
      const result = await bulkManageCollaborators(input,actor.uid,()=>!disposed && page.isConnected);
      if (!disposed) { selected.clear(); await load();if (!failed) feedback.textContent=`Operación completada: ${result.count} colaboradores actualizados.`; }
    } catch (err) {
      if (!disposed) {
        selected.clear();
        // A lost response can mean a committed operation. Never retry automatically.
        await load();
        if (!disposed) error.textContent=BULK_ERRORS[err?.code ?? err?.message] ?? BULK_ERRORS.BACKEND_UNAVAILABLE;
      }
    } finally {
      modal?.destroy();modal=null;acting=false;
      if (!disposed) syncBulkControls();
    }
  }

  function syncBulkControls() {
    for (const node of results.querySelectorAll('[data-bulk-control]')) node.disabled=acting || loading || (node.dataset.bulkControl === 'execute' && !selected.size) || (node.dataset.bulkControl === 'check' && !node.checked && selected.size>=BULK_LIMIT);
  }

  function renderBulkToolbar(visible) {
    if (!bulkActions.length || view !== 'people') return;
    const available = visible.filter(eligible);
    const validIds = new Set(available.map(p=>p.uid));
    for (const uid of selected) if (!validIds.has(uid)) selected.delete(uid);
    const card=el('section','card');const body=el('div','card__body form');
    const controls=el('div','form-actions');
    const label=el('label','form-field__label','Gestión masiva');label.htmlFor='bulk-action';
    const action=el('select','form-select');action.id='bulk-action';action.dataset.bulkControl='action';
    options(action,bulkActions.map(a=>[a,bulkLabels[a]]),'Selecciona una operación');action.value=bulkAction;
    action.addEventListener('change',()=>{if(acting)return;bulkAction=action.value;selected.clear();render();});
    body.append(label,action);
    if (bulkAction) {
      const selectAll=el('button','btn btn--secondary',available.length>BULK_LIMIT?`Seleccionar primeros ${BULK_LIMIT}`:'Seleccionar todos los elegibles');selectAll.type='button';selectAll.dataset.bulkControl='select';
      selectAll.addEventListener('click',()=>{if(acting)return;selected.clear();for(const item of available.slice(0,BULK_LIMIT)) selected.add(item.uid);render();});
      const clear=el('button','btn btn--ghost','Limpiar selección');clear.type='button';clear.dataset.bulkControl='clear';clear.addEventListener('click',()=>{if(acting)return;selected.clear();render();});
      const execute=el('button',bulkAction==='deactivate'?'btn btn--danger':'btn btn--primary',bulkLabels[bulkAction]+' seleccionados');execute.type='button';execute.dataset.bulkControl='execute';execute.addEventListener('click',()=>void openBulk());
      controls.append(selectAll,clear,execute);
      body.append(el('p','form-field__hint',`${selected.size} seleccionados · ${available.length} elegibles visibles · máximo ${BULK_LIMIT} por operación`),controls);
    }
    card.append(body);results.append(card);
  }

  function render() {
    results.replaceChildren();
    renderSummary();
    if (loading || failed) return;
    const rows = view === 'people' ? people : invites.filter(item => getEffectiveInvitationStatus(item) === 'pending');
    const visible = rows.filter(item =>
      (!role.value || item.role === role.value) &&
      (!status.value || (view === 'people' ? item.status : getEffectiveInvitationStatus(item)) === status.value) &&
      (!warehouse.value || item.warehouseId === warehouse.value) &&
      (!area.value || item.areaIds.includes(area.value)) &&
      (!search.value.trim() || fold([item.displayName, item.employeeNumber, item.email].join(' ')).includes(fold(search.value)))
    );
    feedback.textContent = `${visible.length} de ${rows.length} ${view === 'people' ? 'colaboradores' : 'invitaciones'}`;
    renderBulkToolbar(visible);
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
      if (view === 'people' && eligible(item)) {
        const choice=el('label','form-choice');const check=el('input','form-choice__control');check.type='checkbox';check.checked=selected.has(item.uid);check.dataset.bulkControl='check';
        check.setAttribute('aria-label',`Seleccionar ${item.displayName}`);
        check.disabled=acting || (!check.checked && selected.size>=BULK_LIMIT);
        check.addEventListener('change',()=>{if(acting)return;if(check.checked && selected.size<BULK_LIMIT)selected.add(item.uid);else selected.delete(item.uid);render();});
        choice.append(check,document.createTextNode('Seleccionar'));header.append(choice);
      }
      const body = el('div', 'card__body form-field');
      const state = view === 'people' ? STATUS[item.status] ?? item.status : getInvitationStatusLabel(getEffectiveInvitationStatus(item));
      body.append(el('p', 'form-field__label', state),
        el('p', 'form-field__hint', `Bodega: ${warehouseName(item.warehouseId)}`),
        el('p', 'form-field__hint', `Áreas: ${item.areaIds.map(areaName).join(', ') || 'Sin áreas'}`));
      if (view === 'invites') body.append(el('p', 'form-field__hint', `Creada: ${formatDate(item.createdAt)}`),
        el('p', 'form-field__hint', `Vence: ${formatDate(item.expiresAt)}`));
      card.append(header, body);
      if (view === 'people') {
        const footer = el('footer', 'card__footer');
        if (authorizationService.canUpdateCollaborator(item)) {
          const button = el('button', 'btn btn--secondary', 'Editar colaborador');
          button.type = 'button'; button.addEventListener('click', () => void editPerson(item));
          footer.append(button);
        }
        if (canManagePermissions(item)) {
          const button = el('button', 'btn btn--secondary', 'Administrar permisos');
          button.type = 'button'; button.addEventListener('click', () => void editPermissions(item));
          footer.append(button);
        }
        if (canResetTarget(item)) {
          const button = el('button', 'btn btn--secondary', 'Restablecer contraseña');
          button.type = 'button'; button.addEventListener('click', () => void resetPersonPassword(item));
          footer.append(button);
        }
        if (item.security?.mustChangePassword === true) {
          body.append(el('p', 'form-field__hint', 'Cambio obligatorio de contraseña pendiente.'));
        }
        if (authorizationService.canActivateCollaborator(item) || authorizationService.canDeactivateCollaborator(item)) {
          const activate = item.status === 'inactive';
          const button = el('button', activate ? 'btn btn--secondary' : 'btn btn--danger',
            activate ? 'Activar colaborador' : 'Desactivar colaborador');
          button.type = 'button'; button.addEventListener('click', () => void changeStatus(item));
          footer.append(button);
        }
        if (footer.childElementCount) card.append(footer);
      }
      if (view === 'invites' && canManageInvites() && getEffectiveInvitationStatus(item) === 'pending') {
        const footer = el('footer', 'card__footer');
        for (const [action, label, style] of [['copy', 'Copiar enlace', 'secondary'], ['revoke', 'Cancelar invitación', 'danger']]) {
          const button = el('button', `btn btn--${style}`, label);
          button.type = 'button';
          button.addEventListener('click', () => void openAction(item, action));
          footer.append(button);
        }
        card.append(footer);
      }
      grid.append(card);
    }
    results.append(grid);
    syncBulkControls();
  }

  async function load() {
    if (loading || disposed) return;
    loading = true; failed = false;
    refresh.disabled = true;
    page.setAttribute('aria-busy', 'true');
    error.textContent = '';
    feedback.textContent = 'Cargando información empresarial...';
    people = []; invites = []; selected.clear();
    render();
    try {
      const [p, i, o] = await Promise.all([
        collaboratorService.listCollaborators(),
        canManageInvites() ? invitationService.listInvitations() : Promise.resolve([]),
        collaboratorService.listOrganization(),
      ]);
      if (disposed) return;
      collaboratorService.assertActor(actor);
      people = p; org = o;
      let available = i;
      if (view === 'invites' && canManageInvites()) {
        const cleanup = await invitationService.purgeClosedInvitations(i);
        if (disposed) return;
        collaboratorService.assertActor(actor);
        if (cleanup.removed || cleanup.failed) available = await invitationService.listInvitations();
        if (disposed) return;
        collaboratorService.assertActor(actor);
        if (cleanup.failed) error.textContent = 'Algunas invitaciones antiguas no pudieron depurarse. Intenta actualizar.';
      }
      invites = available.filter(item => getEffectiveInvitationStatus(item) === 'pending');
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
    if (radio.checked && (radio.value !== 'invites' || canManageInvites())) { view = radio.value; selected.clear(); bulkAction = ''; populateStatuses(); render(); if (view === 'invites') void load(); }
  });
  on($('[data-clear]'), 'click', () => {
    search.value = role.value = status.value = warehouse.value = area.value = '';
    populateAreas(); render();
  });
  on(refresh, 'click', () => { if (!acting) void load(); });
  void load();
  return () => {
    disposed = true;
    controller.abort();
    modal?.destroy(); modal = null;
    people = []; invites = []; org = { warehouses: [], areas: [] };
    results.replaceChildren();
    summary.replaceChildren();
  };
}
