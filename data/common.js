// Utilidades comunes de datos (sin pantalla): ids, validación, fechas.
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d/;

export function newId() {
  if (globalThis.crypto && crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const x = [...b].map((v) => v.toString(16).padStart(2, '0')).join('');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

// Convierte ids antiguos (texto libre) en uuid, manteniendo los que ya lo son.
export function idMapper(gen = newId) {
  const m = new Map();
  return (old) => {
    if (typeof old === 'string' && UUID_RE.test(old)) return old.toLowerCase();
    const k = String(old);
    if (!m.has(k)) m.set(k, gen());
    return m.get(k);
  };
}

export const money = (n) => Math.round(Number(n) * 100) / 100;
export const hhmm = (t) => (t == null ? null : String(t).slice(0, 5));
export const isoOrNull = (s) => { const d = s ? new Date(s) : null; return d && !isNaN(d) ? d.toISOString() : null; };
