/** Natural Labs OS — restricted-session password change form. */
import { authService } from '../../services/auth-service.js';
import { sessionService } from '../../services/session-service.js';
import { authConfig, validatePassword } from '../../config/auth-config.js';

export function createMandatoryPasswordForm() {
  const form = document.createElement('form');
  form.className = 'form';
  form.hidden = true;
  form.noValidate = true;
  form.innerHTML = `
    <div class="form-field"><label class="form-field__label" for="mandatory-current">Contraseña temporal o actual</label><input class="form-input" id="mandatory-current" type="password" autocomplete="current-password" required maxlength="${authConfig.password.maxLength}"></div>
    <div class="form-field"><label class="form-field__label" for="mandatory-new">Nueva contraseña</label><input class="form-input" id="mandatory-new" type="password" autocomplete="new-password" required maxlength="${authConfig.password.maxLength}"><p class="form-field__hint">Mínimo ${authConfig.password.minLength} caracteres. Debe ser diferente de la actual.</p></div>
    <div class="form-field"><label class="form-field__label" for="mandatory-confirm">Confirmar nueva contraseña</label><input class="form-input" id="mandatory-confirm" type="password" autocomplete="new-password" required maxlength="${authConfig.password.maxLength}"></div>
    <p class="form-field__error" role="alert" hidden></p>
    <button class="btn btn--accent btn--block" type="submit">Guardar contraseña</button>`;
  const inputs = [...form.querySelectorAll('input')];
  const feedback = form.querySelector('[role="alert"]');
  const button = form.querySelector('button');
  let busy = false;
  const clear = () => { inputs.forEach(input => { input.value = ''; }); };
  const show = text => { feedback.textContent = text; feedback.hidden = !text; };
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || form.hidden || !sessionService.requiresPasswordChange()) return;
    const uid = authService.getCurrentUser()?.uid;
    const [currentPassword, newPassword, confirmation] = inputs.map(input => input.value);
    show('');
    try { validatePassword(newPassword); if (!currentPassword || currentPassword === newPassword || newPassword !== confirmation) throw new Error('invalid'); }
    catch { show('Comprueba la contraseña actual, la longitud mínima y que las nuevas contraseñas coincidan y sean diferentes de la actual.'); return; }
    busy = true;
    inputs.forEach(input => { input.disabled = true; }); button.disabled = true; button.textContent = 'Guardando…';
    try {
      const token = await authService.getIdToken(true);
      if (authService.getCurrentUser()?.uid !== uid || !sessionService.requiresPasswordChange()) throw new Error('UNAUTHENTICATED');
      const response = await fetch('/api/security/complete-password-change', { method: 'POST', cache: 'no-store', redirect: 'error', credentials: 'same-origin', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ currentPassword, newPassword }) });
      const result = await response.json();
      if (!response.ok || result.ok !== true) throw new Error(result.code || 'BACKEND_UNAVAILABLE');
      clear();
      // The successful change invalidates this session. A fresh sign-in is required.
      if (authService.getCurrentUser()?.uid === uid) await authService.signOut();
    } catch (error) {
      if (!form.hidden) show(({INVALID_CURRENT_PASSWORD:'La contraseña actual es incorrecta.', CHANGE_NOT_READY:'La recuperación no está lista. Solicita una nueva contraseña temporal a tu administrador.', RESET_RECOVERY_REQUIRED:'No se pudo finalizar el cambio. Solicita una nueva contraseña temporal.', UNAUTHENTICATED:'Tu sesión ya no es válida. Cierra sesión e ingresa nuevamente.', TOO_MANY_ATTEMPTS:'Demasiados intentos. Intenta más tarde.'})[error.message] || 'No se pudo confirmar el cambio. Cierra sesión y verifica tus credenciales antes de solicitar otra recuperación.');
    } finally { clear(); busy = false; inputs.forEach(input => { input.disabled = false; }); button.disabled = false; button.textContent = 'Guardar contraseña'; }
  });
  return { element: form, setVisible(visible) { form.hidden = !visible; form.inert = !visible; if (visible) form.style.removeProperty('display'); else form.style.setProperty('display', 'none', 'important'); if (!visible) { clear(); show(''); } } };
}
