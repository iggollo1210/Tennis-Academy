// Pantalla de acceso, aviso sin conexión, "Guardando…" y errores. Usa los colores de cada app.
import { isConfigured } from './config.js';
import { getClient } from './supabase-client.js';
import { createBiometric } from './biometric-lock.js';

const bio = createBiometric();
const HIDE_MS = 60000;

const css = `
.sbx{position:fixed;inset:0;z-index:100;display:flex;align-items:center;justify-content:center;padding:20px;background:var(--bg,#fff);color:var(--fg,#111);font:16px/1.4 system-ui,-apple-system,sans-serif}
.sbx[hidden]{display:none}
.sbx .box{width:100%;max-width:360px}
.sbx h1{font-size:22px;margin:0 0 6px}.sbx p{margin:0 0 14px;color:var(--muted,#666)}
.sbx label{display:block;font-size:13px;font-weight:600;margin:10px 0 4px}
.sbx input{width:100%;box-sizing:border-box;min-height:46px;padding:0 12px;font-size:16px;border:1px solid var(--line,#ccc);border-radius:12px;background:var(--surface,#fff);color:inherit}
.sbx button{width:100%;min-height:48px;margin-top:16px;border:0;border-radius:12px;font-weight:700;font-size:16px;background:var(--accent,#0a7);color:var(--on-accent,#fff)}
.sbx button[disabled]{opacity:.6}
.sbx .err{color:var(--danger,#c0392b);min-height:20px;margin-top:10px;font-size:14px}
.sbx.busy{background:rgba(0,0,0,.35);backdrop-filter:blur(1px)}
.sbx.busy .box{width:auto;background:var(--surface,#fff);padding:16px 22px;border-radius:14px;font-weight:600}
.sbbar{position:fixed;left:0;right:0;top:0;z-index:90;background:var(--danger,#c0392b);color:#fff;text-align:center;padding:calc(6px + env(safe-area-inset-top,0px)) 10px 6px;font-size:14px}
.sbbar[hidden]{display:none}
.sbx .link{background:none;color:var(--muted,#666);font-weight:500;margin-top:6px;min-height:40px}
`;
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v === true) e.setAttribute(k, ''); else if (v !== false && v != null) e.setAttribute(k, v); }
  e.append(...kids.filter((x) => x != null)); return e;
};

let styled = false, loginEl, busyEl, barEl, cfgEl;
function init() {
  if (styled) return; styled = true;
  document.head.append(el('style', {}, css));
  barEl = el('div', { class: 'sbbar', hidden: true, role: 'status' }, 'Sin conexión. Puedes mirar, pero no se guardarán cambios hasta que vuelva.');
  busyEl = el('div', { class: 'sbx busy', hidden: true, role: 'status', 'aria-live': 'polite' }, el('div', { class: 'box' }, 'Guardando…'));
  document.body.append(barEl, busyEl);
  const upd = () => { barEl.hidden = navigator.onLine !== false; };
  addEventListener('online', upd); addEventListener('offline', upd); upd();
}

export const isOnline = () => navigator.onLine !== false;
export function showBusy(text = 'Guardando…', full = false) { init(); busyEl.firstChild.textContent = text; busyEl.style.background = full ? 'var(--bg,#fff)' : ''; busyEl.hidden = false; }
export function hideBusy() { if (busyEl) busyEl.hidden = true; }

function showConfigPending(appName) {
  cfgEl = el('div', { class: 'sbx' }, el('div', { class: 'box' },
    el('h1', {}, appName),
    el('p', {}, 'Falta conectar la app con tu base de datos.'),
    el('p', {}, 'Abre el archivo shared/config.js, pega la URL de tu proyecto de Supabase y la clave pública (publishable), y vuelve a subirlo. Los pasos están en el README.')));
  document.body.append(cfgEl);
}

function loginScreen(appName, client) {
  return new Promise((resolve) => {
    const email = el('input', { type: 'email', id: 'sbEmail', autocomplete: 'username', inputmode: 'email', required: true, autocapitalize: 'none' });
    const pass = el('input', { type: 'password', id: 'sbPass', autocomplete: 'current-password', required: true });
    const err = el('div', { class: 'err', role: 'alert' });
    const btn = el('button', { type: 'submit' }, 'Entrar');
    const form = el('form', {}, el('label', { for: 'sbEmail' }, 'Correo'), email, el('label', { for: 'sbPass' }, 'Contraseña'), pass, err, btn);
    loginEl = el('div', { class: 'sbx' }, el('div', { class: 'box' }, el('h1', {}, appName), el('p', {}, 'Entra con tu cuenta para ver tus datos.'), form));
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault(); err.textContent = ''; btn.disabled = true; btn.textContent = 'Entrando…';
      try {
        if (!isOnline()) throw new Error('offline');
        const { error } = await client.auth.signInWithPassword({ email: email.value.trim(), password: pass.value });
        if (error) throw error;
        pass.value = ''; loginEl.remove(); loginEl = null; resolve();
      } catch (e) {
        err.textContent = !isOnline() || /fetch|network|offline/i.test(String(e.message)) ? 'Sin conexión. Inténtalo cuando vuelva internet.' : 'Correo o contraseña incorrectos.';
        btn.disabled = false; btn.textContent = 'Entrar';
      }
    });
    document.body.append(loginEl); setTimeout(() => email.focus(), 50);
  });
}

// Arranca la app: configuración -> sesión -> onReady(client). Si se cierra la sesión, vuelve al login.
export async function startWithAuth({ appName, onReady, onSignedOut }) {
  init();
  const client = getClient();
  if (!isConfigured() || !client) { showConfigPending(appName); return; }
  const { data } = await client.auth.getSession();
  if (!data.session) await loginScreen(appName, client);
  else if (bio.enabled()) await faceLock(appName);
  watchBackground(appName);
  client.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') { if (onSignedOut) onSignedOut(); location.reload(); } });
  await onReady(client);
}

export async function signOut() {
  const client = getClient();
  try { await client.auth.signOut(); } finally { location.reload(); }
}

// Diálogo de confirmación (devuelve true/false).
export function confirmDialog({ title, text, yes = 'Sí', no = 'No' }) {
  init();
  return new Promise((resolve) => {
    const done = (v) => { w.remove(); resolve(v); };
    const w = el('div', { class: 'sbx', role: 'dialog', 'aria-modal': 'true' }, el('div', { class: 'box' },
      el('h1', {}, title), el('p', {}, text),
      el('button', { onclick: () => done(true) }, yes),
      el('button', { class: 'link', onclick: () => done(false) }, no)));
    document.body.append(w);
  });
}

// Pantalla de error a pantalla completa con botón para reintentar.
export function showFatal(message, onRetry) {
  init(); hideBusy();
  const w = el('div', { class: 'sbx', role: 'alert' }, el('div', { class: 'box' },
    el('h1', {}, 'No se pudieron cargar los datos'), el('p', {}, message),
    el('button', { onclick: () => { w.remove(); onRetry(); } }, 'Reintentar')));
  document.body.append(w);
}

export async function currentEmail() {
  const c = getClient(); if (!c) return '';
  const { data } = await c.auth.getSession();
  return (data.session && data.session.user && data.session.user.email) || '';
}

// ---- Face ID ----
let lockEl = null;
function faceLock(appName) {
  if (lockEl) return lockEl.promise;
  init();
  let resolve; const promise = new Promise((r) => (resolve = r));
  const msg = el('div', { class: 'err', role: 'alert' });
  const go = async () => {
    msg.textContent = '';
    if (await bio.unlock()) { lockEl.remove(); lockEl = null; resolve(); } else msg.textContent = 'No se pudo verificar. Inténtalo de nuevo.';
  };
  lockEl = el('div', { class: 'sbx', role: 'dialog', 'aria-modal': 'true' }, el('div', { class: 'box' },
    el('h1', {}, appName), el('p', {}, 'Bloqueado. Usa Face ID para entrar.'),
    el('button', { onclick: go }, 'Desbloquear con Face ID'), msg,
    el('button', { class: 'link', onclick: signOut }, 'Entrar con contraseña (cerrar sesión)')));
  lockEl.promise = promise; document.body.append(lockEl);
  setTimeout(go, 150); // en iOS puede exigir un toque: queda el botón
  return promise;
}
let hiddenAt = 0, watching = false;
function watchBackground(appName) {
  if (watching) return; watching = true;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (bio.enabled() && hiddenAt && Date.now() - hiddenAt > HIDE_MS) faceLock(appName);
  });
}

// Botón para el menú de cada app: activar / desactivar el bloqueo con Face ID.
export function faceIdButton(onDone = () => {}) {
  const b = el('button', { class: 'btn ghost block', hidden: true });
  const paint = () => { b.textContent = bio.enabled() ? 'Desactivar bloqueo con Face ID' : 'Activar bloqueo con Face ID'; };
  paint();
  bio.supported().then((ok) => { b.hidden = !ok && !bio.enabled(); });
  b.addEventListener('click', async () => {
    try {
      if (bio.enabled()) { bio.disable(); onDone('Face ID desactivado'); }
      else if (await bio.enable('Academia')) onDone('Face ID activado en este dispositivo');
    } catch (e) { onDone('No se pudo activar Face ID'); }
    paint();
  });
  return b;
}
