// IG Tennis (cobros): lógica de datos pura + conversión a/desde las filas de Supabase.
import { newId, idMapper, MONTH_RE, money, isoOrNull } from './common.js';

export const SPEC = [
  { t: 'cobros_students', pk: ['id'] },
  { t: 'cobros_student_sports', pk: ['student_id', 'sport'] },
  { t: 'cobros_fees', pk: ['student_id', 'month'] },
  { t: 'cobros_members', pk: ['student_id', 'month'] },
  { t: 'cobros_payments', pk: ['student_id', 'month'] },
  { t: 'cobros_settings', pk: [] },
];

export const emptyDb = () => ({ v: 3, students: [], fees: {}, paid: {}, members: {}, lastBackup: null });

/* ---- meses ---- */
export const mkey = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
export function shift(k, n) { const [y, m] = k.split('-').map(Number); return mkey(new Date(y, m - 1 + n, 1)); }

/* ---- consultas ---- */
export const inMonth = (db, id, m) => !!(db.members[m] && db.members[m][id]);
export const isPaid = (db, id, m) => !!(db.paid[m] && db.paid[m][id]);
export function feeFor(db, id, m) {
  let best = null;
  for (const k in db.fees) if (k <= m && db.fees[k][id] !== undefined && (best === null || k > best)) best = k;
  return best === null ? 0 : db.fees[best][id];
}
export function setFee(db, id, m, fee, forward) {
  const old = feeFor(db, id, shift(m, 1));
  (db.fees[m] = db.fees[m] || {})[id] = fee;
  if (forward) { for (const k in db.fees) if (k > m && db.fees[k][id] !== undefined) delete db.fees[k][id]; }
  else if (feeFor(db, id, shift(m, 1)) !== old) { const n = shift(m, 1); (db.fees[n] = db.fees[n] || {})[id] = old; }
}
export function addToMonth(db, id, m, paid) {
  (db.members[m] = db.members[m] || {})[id] = 1;
  if (paid) (db.paid[m] = db.paid[m] || {})[id] = 1;
}
export function togglePaid(db, id, m) {
  const p = (db.paid[m] = db.paid[m] || {});
  if (p[id]) delete p[id]; else p[id] = 1;
}
export function removeStudent(db, id) {
  db.students = db.students.filter((x) => x.id !== id);
  for (const k in db.fees) delete db.fees[k][id];
  for (const k in db.paid) delete db.paid[k][id];
  for (const k in db.members) delete db.members[k][id];
}
export function removeFromMonth(db, id, m) {
  if (db.members[m]) delete db.members[m][id];
  if (db.paid[m]) delete db.paid[m][id];
}
export function totals(db, m, studentsInMonth) {
  let total = 0, paid = 0, n = 0, np = 0;
  for (const s of studentsInMonth) { const f = feeFor(db, s.id, m); total += f; n++; if (isPaid(db, s.id, m)) { paid += f; np++; } }
  return { total, paid, pend: total - paid, n, np };
}

/* ---- filas de Supabase <-> db ---- */
export function toRows(db) {
  const ids = new Set(db.students.map((s) => s.id));
  const rows = { cobros_students: [], cobros_student_sports: [], cobros_fees: [], cobros_members: [], cobros_payments: [], cobros_settings: [] };
  for (const s of db.students) {
    rows.cobros_students.push({ id: s.id, name: s.name, phone: s.phone || '', start_month: s.start || null, end_month: s.end || null });
    for (const sp of [...new Set(s.sports || [])].sort()) rows.cobros_student_sports.push({ student_id: s.id, sport: sp });
  }
  for (const m in db.fees) for (const id in db.fees[m]) if (ids.has(id)) rows.cobros_fees.push({ student_id: id, month: m, amount: money(db.fees[m][id]) });
  for (const m in db.members) for (const id in db.members[m]) if (ids.has(id) && db.members[m][id]) rows.cobros_members.push({ student_id: id, month: m });
  for (const m in db.paid) for (const id in db.paid[m]) if (db.paid[m][id] && db.members[m] && db.members[m][id] && ids.has(id)) rows.cobros_payments.push({ student_id: id, month: m });
  rows.cobros_settings.push({ last_backup: db.lastBackup ? isoOrNull(db.lastBackup) : null });
  return rows;
}

export function fromRows(rows) {
  const g = (t) => rows[t] || [];
  const db = emptyDb();
  const byId = new Map();
  for (const r of g('cobros_students')) {
    const s = { id: r.id, name: r.name, phone: r.phone || '', sports: [], start: r.start_month || null, end: r.end_month || null };
    db.students.push(s); byId.set(s.id, s);
  }
  for (const r of g('cobros_student_sports')) { const s = byId.get(r.student_id); if (s && !s.sports.includes(r.sport)) s.sports.push(r.sport); }
  for (const s of db.students) s.sports.sort();
  for (const r of g('cobros_fees')) ((db.fees[r.month] = db.fees[r.month] || {}))[r.student_id] = Number(r.amount);
  for (const r of g('cobros_members')) ((db.members[r.month] = db.members[r.month] || {}))[r.student_id] = 1;
  for (const r of g('cobros_payments')) ((db.paid[r.month] = db.paid[r.month] || {}))[r.student_id] = 1;
  const st = g('cobros_settings')[0];
  db.lastBackup = st && st.last_backup ? st.last_backup : null;
  return db;
}

/* ---- datos antiguos (localStorage o copia .json) -> db nueva ---- */
// Nunca borra nada: devuelve la db limpia y una lista de avisos de lo que no pudo conservar.
export function fromLocal(o, { now = new Date(), gen = newId } = {}) {
  const warnings = [];
  if (!o || !Array.isArray(o.students)) throw new Error('No parece una copia de IG Tennis.');
  const mapId = idMapper(gen);
  const db = emptyDb();
  const seen = new Set();
  for (const s of o.students) {
    if (!s || typeof s.name !== 'string' || !s.name.trim() || s.id == null) { warnings.push('Se omitió un alumno sin nombre.'); continue; }
    const id = mapId(s.id); if (seen.has(id)) continue; seen.add(id);
    const ok = (m) => (typeof m === 'string' && MONTH_RE.test(m) ? m : null);
    db.students.push({
      id, name: s.name.trim().slice(0, 120), phone: String(s.phone || '').slice(0, 40),
      sports: Array.isArray(s.sports) ? [...new Set(s.sports.filter((x) => x === 'tenis' || x === 'padel'))] : [],
      start: ok(s.start), end: ok(s.end),
    });
  }
  const cleanMonths = (src, f) => {
    for (const m in src || {}) {
      if (!MONTH_RE.test(m)) { warnings.push(`Se omitió el mes inválido «${m}».`); continue; }
      for (const oid in src[m]) { const id = mapId(oid); if (seen.has(id)) f(m, id, src[m][oid]); }
    }
  };
  cleanMonths(o.fees, (m, id, v) => { const n = Number(v); if (isFinite(n) && n >= 0) (db.fees[m] = db.fees[m] || {})[id] = money(n); });
  if (o.members && typeof o.members === 'object') cleanMonths(o.members, (m, id, v) => { if (v) (db.members[m] = db.members[m] || {})[id] = 1; });
  else { // copias muy antiguas: los miembros se deducen de las fechas de alta/baja
    const cur = mkey(now);
    for (const s of db.students) { let m = s.start || cur; while (m <= cur && (!s.end || m < s.end)) { (db.members[m] = db.members[m] || {})[s.id] = 1; m = shift(m, 1); } }
  }
  let orphan = 0;
  cleanMonths(o.paid, (m, id, v) => { if (!v) return; if (db.members[m] && db.members[m][id]) (db.paid[m] = db.paid[m] || {})[id] = 1; else orphan++; });
  if (orphan) warnings.push(`${orphan} pago(s) de alumnos que no estaban en ese mes no se han importado.`);
  db.lastBackup = isoOrNull(o.lastBackup);
  return { db, warnings };
}
