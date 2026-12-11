// Capa de persistencia común (sin nada de pantalla).
//  - diffTables: calcula qué filas hay que crear/cambiar/borrar.
//  - loadAll:    descarga todas las tablas de una app (con paginación).
//  - createStore: carga, guarda con confirmación y permite volver atrás.
// Supabase es la fuente de verdad: la app solo muestra algo como guardado
// cuando commit() ha terminado sin error.

const PAGE = 1000;
const norm = (r) => JSON.stringify(Object.keys(r).sort().map((k) => [k, r[k] ?? null]));
const keyOf = (r, pk) => pk.map((k) => String(r[k])).join('|');

export function diffTables(prev, next, spec) {
  const out = [];
  for (const { t, pk } of spec) {
    const a = prev[t] || [], b = next[t] || [];
    const am = new Map(a.map((r) => [keyOf(r, pk), r]));
    const bm = new Map(b.map((r) => [keyOf(r, pk), r]));
    const upsert = [], del = [];
    for (const [k, r] of bm) { const o = am.get(k); if (!o || norm(o) !== norm(r)) upsert.push(r); }
    for (const [k, r] of am) if (!bm.has(k)) del.push(Object.fromEntries(pk.map((c) => [c, r[c]])));
    if (upsert.length || del.length) out.push({ t, upsert, delete: del });
  }
  return out;
}

export const stripMeta = ({ user_id, created_at, ...rest }) => rest; // eslint-disable-line

export async function loadAll(client, spec) {
  const out = {};
  for (const { t, pk } of spec) {
    const order = pk.length ? pk : ['user_id'];
    const rows = [];
    for (let from = 0; ; from += PAGE) {
      let q = client.from(t).select('*');
      for (const c of order) q = q.order(c, { ascending: true });
      const { data, error } = await q.range(from, from + PAGE - 1);
      if (error) throw error;
      rows.push(...data);
      if (data.length < PAGE) break;
    }
    out[t] = rows.map(stripMeta);
  }
  return out;
}

export class SaveError extends Error {
  constructor(message, offline) { super(message); this.offline = !!offline; }
}

export function friendlyError(e) {
  if (e instanceof SaveError) return e.message;
  const m = String((e && e.message) || e || '');
  if (/failed to fetch|network|load failed|fetch/i.test(m)) return 'No hay conexión con el servidor.';
  if (/jwt|not authenticated|no autenticado|expired/i.test(m)) return 'La sesión ha caducado. Vuelve a entrar.';
  return 'El servidor no ha aceptado los cambios.';
}

export function createStore({ client, spec, fromRows, toRows, isOnline = () => (typeof navigator === 'undefined' || navigator.onLine !== false) }) {
  let remote = null;
  const normalize = (rows) => toRows(fromRows(rows));
  return {
    async load() {
      if (!isOnline()) throw new SaveError('Sin conexión. No se pueden cargar los datos.', true);
      const rows = await loadAll(client, spec);
      remote = normalize(rows);
      return fromRows(remote);
    },
    // Devuelve true si guardó. Lanza SaveError/Error si no; en ese caso NO cambia el estado remoto.
    async commit(db) {
      if (!remote) throw new SaveError('Los datos aún no se han cargado.');
      if (!isOnline()) throw new SaveError('Sin conexión. No se ha guardado nada.', true);
      const next = toRows(db);
      const payload = diffTables(remote, next, spec);
      if (!payload.length) return false;
      const { error } = await client.rpc('apply_changes', { p: payload });
      if (error) throw error;
      remote = next;
      return true;
    },
    // Estado confirmado por el servidor (para deshacer una edición fallida).
    revert() { return fromRows(remote); },
    get loaded() { return !!remote; },
  };
}
