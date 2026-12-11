// Gastos de casa: lógica pura + conversión a/desde filas de Supabase.
import { newId, idMapper, MONTH_RE, DATE_RE, money, isoOrNull } from './common.js';

export const SPEC = [
  { t: 'casa_bills', pk: ['id'] },
  { t: 'casa_bill_amounts', pk: ['bill_id', 'from_month'] },
  { t: 'casa_bill_months', pk: ['bill_id', 'month'] },
  { t: 'casa_extras', pk: ['id'] },
  { t: 'casa_settings', pk: [] },
];
export const EVERY_OK = [1, 2, 3, 6, 12];

export const emptyDb = () => ({ v: 3, bills: [], months: {}, extras: [], lastBackup: null, seeded: false });

/* ---- meses ---- */
const pad = (n) => String(n).padStart(2, '0');
export const ymOf = (y, m) => y + '-' + pad(m + 1);
export const mIdx = (ym) => { const [y, m] = ym.split('-').map(Number); return y * 12 + m - 1; };
export const ymPrev = (ym) => { const i = mIdx(ym) - 1; return ymOf(Math.floor(i / 12), i % 12); };

/* ---- modelo ---- */
export function applies(b, ym) {
  const d = mIdx(ym) - mIdx(b.start);
  if (d < 0) return false;
  if (b.end && ym > b.end) return false;
  return d % (b.every || 1) === 0;
}
export const entry = (db, b, ym) => (db.months[ym] && db.months[ym][b.id]) || {};
export function billAmt(db, b, ym) {
  const e = entry(db, b, ym);
  if (e.amt != null) return e.amt;
  let a = null, f = '';
  for (const x of b.hist) if (x.from <= ym && x.from >= f) { a = x.amt; f = x.from; }
  return a;
}
export function monthItems(db, ym) {
  const out = [];
  for (const b of db.bills) {
    if (!applies(b, ym)) continue;
    const e = entry(db, b, ym);
    if (e.skip) continue;
    out.push({ kind: 'b', b, id: b.id, name: b.name, icon: b.icon, amt: billAmt(db, b, ym), paid: !!e.paid, pdate: e.date || null, day: b.day || 1, variable: b.variable });
  }
  for (const x of db.extras) if (x.date.slice(0, 7) === ym) out.push({ kind: 'x', x, id: x.id, name: x.name, icon: '🔧', amt: x.amt, paid: !!x.paid, pdate: x.paid ? x.date : null, day: +x.date.slice(8), note: x.note });
  return out;
}
export function totals(items) {
  let t = 0, p = 0, f = 0, x = 0;
  for (const i of items) { const a = i.amt || 0; t += a; if (i.paid) p += a; if (i.kind === 'b') f += a; else x += a; }
  return { t, p, f, x, pend: t - p };
}
export function setEntry(db, b, ym, patch) {
  db.months[ym] = db.months[ym] || {};
  db.months[ym][b.id] = Object.assign(db.months[ym][b.id] || {}, patch);
}
export function removeBill(db, id) {
  db.bills = db.bills.filter((v) => v.id !== id);
  for (const k of Object.keys(db.months)) delete db.months[k][id];
}
// Mueve un gasto de la posición `from` a `to` dentro de `ids` (los visibles, en su orden actual).
// Los gastos que no están en `ids` no cambian de sitio.
export function reorderBills(db, ids, from, to) {
  if (from === to || from < 0 || to < 0 || from >= ids.length || to >= ids.length) return false;
  const order = ids.slice(); const [m] = order.splice(from, 1); order.splice(to, 0, m);
  const set = new Set(ids), byId = new Map(db.bills.map((b) => [b.id, b]));
  const pos = []; db.bills.forEach((b, k) => { if (set.has(b.id)) pos.push(k); });
  if (pos.length !== order.length) return false;
  pos.forEach((p, k) => { db.bills[p] = byId.get(order[k]); });
  return true;
}
export function moveBill(db, id, d) {
  const i = db.bills.findIndex((b) => b.id === id), j = i + d;
  if (i < 0 || j < 0 || j >= db.bills.length) return false;
  [db.bills[i], db.bills[j]] = [db.bills[j], db.bills[i]]; return true;
}

export function defaultBills(startYm, gen = newId) {
  const B = [['Hipoteca', '🏠', 1, false], ['Seguro del hogar', '🛡️', 12, false], ['Seguro de vida', '❤️', 12, false], ['Alarma', '🚨', 1, false], ['Gastos de la comunidad', '🏢', 1, false], ['Luz', '💡', 1, true], ['Agua', '💧', 2, true], ['Internet', '🌐', 1, false]];
  return B.map(([n, i, e, v]) => ({ id: gen(), name: n, icon: i, every: e, start: startYm, end: null, day: 5, variable: v, hist: [] }));
}

/* ---- db <-> filas ---- */
export function toRows(db) {
  const ids = new Set(db.bills.map((b) => b.id));
  const R = { casa_bills: [], casa_bill_amounts: [], casa_bill_months: [], casa_extras: [], casa_settings: [] };
  db.bills.forEach((b, i) => {
    R.casa_bills.push({ id: b.id, name: b.name, icon: b.icon || '🧾', every_months: b.every, start_month: b.start, end_month: b.end || null, due_day: b.day, variable: !!b.variable, sort_order: i });
    const byFrom = new Map();
    for (const h of b.hist) byFrom.set(h.from, h.amt); // si hay dos iguales, gana la última (igual que billAmt)
    for (const [from, amt] of byFrom) R.casa_bill_amounts.push({ bill_id: b.id, from_month: from, amount: money(amt) });
  });
  for (const ym in db.months) {
    if (!MONTH_RE.test(ym)) continue;
    for (const id in db.months[ym]) {
      if (!ids.has(id)) continue;
      const e = db.months[ym][id];
      if (e.amt == null && !e.paid && !e.skip && !e.date) continue;
      R.casa_bill_months.push({ bill_id: id, month: ym, amount: e.amt == null ? null : money(e.amt), paid: !!e.paid, paid_date: e.date || null, skipped: !!e.skip });
    }
  }
  for (const x of db.extras) R.casa_extras.push({ id: x.id, name: x.name, amount: money(x.amt), extra_date: x.date, paid: !!x.paid, note: x.note || '' });
  R.casa_settings.push({ last_backup: db.lastBackup ? isoOrNull(db.lastBackup) : null, seeded: !!db.seeded });
  return R;
}

export function fromRows(rows) {
  const g = (t) => rows[t] || [];
  const db = emptyDb();
  const bills = new Map();
  for (const r of g('casa_bills').slice().sort((a, b) => a.sort_order - b.sort_order)) {
    const b = { id: r.id, name: r.name, icon: r.icon, every: r.every_months, start: r.start_month, end: r.end_month || null, day: r.due_day, variable: !!r.variable, hist: [] };
    db.bills.push(b); bills.set(b.id, b);
  }
  for (const r of g('casa_bill_amounts')) { const b = bills.get(r.bill_id); if (b) b.hist.push({ from: r.from_month, amt: Number(r.amount) }); }
  for (const b of db.bills) b.hist.sort((a, c) => (a.from < c.from ? -1 : 1));
  for (const r of g('casa_bill_months')) {
    if (!bills.has(r.bill_id)) continue;
    const e = {};
    if (r.amount != null) e.amt = Number(r.amount);
    if (r.paid) e.paid = true;
    if (r.paid_date) e.date = r.paid_date;
    if (r.skipped) e.skip = true;
    (db.months[r.month] = db.months[r.month] || {})[r.bill_id] = e;
  }
  for (const r of g('casa_extras')) db.extras.push({ id: r.id, name: r.name, amt: Number(r.amount), date: r.extra_date, note: r.note || '', paid: !!r.paid });
  db.extras.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : 1));
  const st = g('casa_settings')[0];
  if (st) { db.lastBackup = st.last_backup || null; db.seeded = !!st.seeded; }
  return db;
}

/* ---- datos antiguos -> db nueva (no borra nada; devuelve avisos) ---- */
export function fromLocal(o, { nowYm = ymOf(new Date().getFullYear(), new Date().getMonth()), gen = newId } = {}) {
  if (!o || !Array.isArray(o.bills)) throw new Error('No parece una copia de Gastos de casa.');
  const warnings = [], map = idMapper(gen), db = emptyDb(), ids = new Set();
  const M = (m) => (typeof m === 'string' && MONTH_RE.test(m) ? m : null);
  for (const b of o.bills) {
    if (!b || typeof b.name !== 'string' || !b.name.trim() || b.id == null) { warnings.push('Se omitió un gasto fijo sin nombre.'); continue; }
    const id = map(b.id); if (ids.has(id)) continue; ids.add(id);
    const day = Math.round(Number(b.day)); const every = Number(b.every);
    const hist = (Array.isArray(b.hist) ? b.hist : []).filter((h) => h && M(h.from) && isFinite(Number(h.amt)) && Number(h.amt) >= 0).map((h) => ({ from: h.from, amt: money(h.amt) }));
    db.bills.push({ id, name: b.name.trim().slice(0, 60), icon: String(b.icon || '🧾').slice(0, 16), every: EVERY_OK.includes(every) ? every : 1, start: M(b.start) || nowYm, end: M(b.end), day: day >= 1 && day <= 31 ? day : 5, variable: !!b.variable, hist });
  }
  for (const ym in o.months || {}) {
    if (!M(ym)) { warnings.push(`Se omitió el mes inválido «${ym}».`); continue; }
    for (const oid in o.months[ym]) {
      const id = map(oid); if (!ids.has(id)) continue;
      const e = o.months[ym][oid] || {}, n = {};
      if (e.amt != null && isFinite(Number(e.amt)) && Number(e.amt) >= 0) n.amt = money(e.amt);
      if (e.paid) n.paid = true;
      if (e.date && DATE_RE.test(e.date)) n.date = e.date;
      if (e.skip) n.skip = true;
      (db.months[ym] = db.months[ym] || {})[id] = n;
    }
  }
  for (const x of Array.isArray(o.extras) ? o.extras : []) {
    if (!x || typeof x.name !== 'string' || !x.name.trim() || !DATE_RE.test(x.date || '') || !(Number(x.amt) > 0)) { warnings.push('Se omitió un imprevisto con datos no válidos.'); continue; }
    db.extras.push({ id: map(x.id ?? gen()), name: x.name.trim().slice(0, 80), amt: money(x.amt), date: x.date, note: String(x.note || '').slice(0, 200), paid: !!x.paid });
  }
  db.lastBackup = isoOrNull(o.lastBackup);
  db.seeded = true;
  return { db, warnings, pin: typeof o.pin === 'string' ? o.pin : null };
}
