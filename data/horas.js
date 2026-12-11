// Horas IG: lógica pura (turnos, series, tarifas con histórico) + conversión a/desde filas de Supabase.
import { newId, idMapper, DATE_RE, hhmm, money, isoOrNull } from './common.js';

export const SPEC = [
  { t: 'horas_coaches', pk: ['id'] },
  { t: 'horas_coach_rates', pk: ['coach_id', 'effective_from'] },
  { t: 'horas_shifts', pk: ['id'] },
  { t: 'horas_rules', pk: ['id'] },
  { t: 'horas_rule_days', pk: ['rule_id', 'dow'] },
  { t: 'horas_rule_exceptions', pk: ['rule_id', 'exc_date'] },
  { t: 'horas_settings', pk: [] },
];

export const emptyDb = () => ({ v: 2, coaches: [], shifts: [], rules: [], last: { start: '17:00', end: '19:00' }, lastBackup: null });

/* ---- fechas (texto YYYY-MM-DD, sin husos horarios) ---- */
export const pad = (n) => String(n).padStart(2, '0');
export const ds = (y, m, d) => y + '-' + pad(m + 1) + '-' + pad(d);
export const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const fromDate = (d) => ds(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return fromDate(d); };
export const dowOf = (s) => parse(s).getDay();
export const mins = (t) => { const [a, b] = t.split(':').map(Number); return a * 60 + b; };
export const monthDays = (y, m) => new Date(y, m + 1, 0).getDate();

/* ---- tarifas con histórico ---- */
// Tarifa vigente en una fecha: la última cuyo "desde" sea <= fecha.
// Si la fecha es anterior a la primera tarifa registrada, se usa la primera (no se inventan tarifas históricas).
export function rateAt(coach, date) {
  const rs = coach && coach.rates;
  if (!rs || !rs.length) return 0;
  let best = rs[0];
  for (const r of rs) if (r.from <= date) best = r;
  return best.rate;
}
export const hasPrice = (coach) => !!(coach && coach.rates && coach.rates.some((r) => r.rate > 0));
export const currentRate = (coach, today) => rateAt(coach, today);

// Cambia la tarifa a partir de una fecha SIN tocar lo anterior. Misma fecha = sustituye.
export function setRate(coach, from, rate) {
  coach.rates = (coach.rates || []).filter((r) => r.from !== from);
  const before = rateAt(coach, from);
  const had = coach.rates.length > 0;
  if (had && before === rate && !coach.rates.some((r) => r.from > from)) { /* sin cambio real */ return false; }
  coach.rates.push({ from, rate: money(rate) });
  coach.rates.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  return true;
}

/* ---- turnos del día (series + sueltos) ---- */
export function occ(db, date) {
  const out = [], dw = dowOf(date);
  for (const r of db.rules) {
    if (r.from <= date && (!r.until || date <= r.until) && r.days.includes(dw)) {
      const ex = r.ex && r.ex[date];
      if (ex && ex.cancel) out.push({ kind: 'rule', r, date, coachId: r.coachId, start: r.start, end: r.end, cancelled: true });
      else out.push({ kind: 'rule', r, date, coachId: ex ? ex.coachId : r.coachId, start: ex ? ex.start : r.start, end: ex ? ex.end : r.end, cancelled: false, mod: !!ex });
    }
  }
  for (const s of db.shifts) if (s.date === date) out.push({ kind: 'one', s, date, coachId: s.coachId, start: s.start, end: s.end, cancelled: false });
  const ids = new Set(db.coaches.map((c) => c.id));
  return out.filter((o) => ids.has(o.coachId)).sort((a, b) => a.start.localeCompare(b.start));
}

// Totales por entrenador de un mes (y=año, m=0..11). lim = hasta qué día contar.
// El importe de CADA turno usa la tarifa vigente en la fecha de ese turno.
export function monthTotals(db, y, m, lim) {
  const t = {};
  const by = new Map(db.coaches.map((c) => [c.id, c]));
  for (const c of db.coaches) t[c.id] = { min: 0, n: 0, pay: 0 };
  for (let d = 1; d <= (lim || monthDays(y, m)); d++) {
    const date = ds(y, m, d);
    for (const o of occ(db, date)) {
      if (o.cancelled) continue;
      const min = mins(o.end) - mins(o.start), x = t[o.coachId];
      x.min += min; x.n++; x.pay += (min / 60) * rateAt(by.get(o.coachId), date);
    }
  }
  for (const id in t) t[id].pay = Math.round(t[id].pay * 100) / 100;
  return t;
}

/* ---- db <-> filas ---- */
export function toRows(db) {
  const ids = new Set(db.coaches.map((c) => c.id));
  const R = { horas_coaches: [], horas_coach_rates: [], horas_shifts: [], horas_rules: [], horas_rule_days: [], horas_rule_exceptions: [], horas_settings: [] };
  for (const c of db.coaches) {
    R.horas_coaches.push({ id: c.id, name: c.name, hue: Math.round(c.hue) % 361 });
    for (const r of c.rates || []) R.horas_coach_rates.push({ coach_id: c.id, effective_from: r.from, rate: money(r.rate) });
  }
  for (const s of db.shifts) if (ids.has(s.coachId)) R.horas_shifts.push({ id: s.id, coach_id: s.coachId, shift_date: s.date, start_time: s.start, end_time: s.end });
  for (const r of db.rules) {
    if (!ids.has(r.coachId)) continue;
    R.horas_rules.push({ id: r.id, coach_id: r.coachId, start_time: r.start, end_time: r.end, from_date: r.from, until_date: r.until || null });
    for (const d of new Set(r.days)) R.horas_rule_days.push({ rule_id: r.id, dow: d });
    for (const date in r.ex || {}) {
      const e = r.ex[date];
      if (e.cancel) R.horas_rule_exceptions.push({ rule_id: r.id, exc_date: date, cancelled: true, coach_id: null, start_time: null, end_time: null });
      else if (ids.has(e.coachId)) R.horas_rule_exceptions.push({ rule_id: r.id, exc_date: date, cancelled: false, coach_id: e.coachId, start_time: e.start, end_time: e.end });
    }
  }
  R.horas_settings.push({ last_start: db.last.start, last_end: db.last.end, last_backup: db.lastBackup ? isoOrNull(db.lastBackup) : null });
  return R;
}

export function fromRows(rows) {
  const g = (t) => rows[t] || [];
  const db = emptyDb();
  const coaches = new Map();
  for (const r of g('horas_coaches')) { const c = { id: r.id, name: r.name, hue: r.hue, rates: [] }; db.coaches.push(c); coaches.set(c.id, c); }
  for (const r of g('horas_coach_rates')) { const c = coaches.get(r.coach_id); if (c) c.rates.push({ from: r.effective_from, rate: Number(r.rate) }); }
  for (const c of db.coaches) c.rates.sort((a, b) => (a.from < b.from ? -1 : 1));
  for (const r of g('horas_shifts')) db.shifts.push({ id: r.id, coachId: r.coach_id, date: r.shift_date, start: hhmm(r.start_time), end: hhmm(r.end_time) });
  const rules = new Map();
  for (const r of g('horas_rules')) { const x = { id: r.id, coachId: r.coach_id, start: hhmm(r.start_time), end: hhmm(r.end_time), days: [], from: r.from_date, until: r.until_date || null, ex: {} }; db.rules.push(x); rules.set(x.id, x); }
  for (const r of g('horas_rule_days')) { const x = rules.get(r.rule_id); if (x) x.days.push(r.dow); }
  for (const x of db.rules) x.days.sort((a, b) => a - b);
  for (const r of g('horas_rule_exceptions')) { const x = rules.get(r.rule_id); if (!x) continue; x.ex[r.exc_date] = r.cancelled ? { cancel: true } : { coachId: r.coach_id, start: hhmm(r.start_time), end: hhmm(r.end_time) }; }
  const st = g('horas_settings')[0];
  if (st) { db.last = { start: hhmm(st.last_start), end: hhmm(st.last_end) }; db.lastBackup = st.last_backup || null; }
  return db;
}

/* ---- datos antiguos -> db nueva ---- */
// Los entrenadores antiguos solo tenían UNA tarifa. Se usa como tarifa inicial (no se inventa historial)
// y se avisa en `rateNotice` con los nombres afectados.
export function fromLocal(o, { today = fromDate(new Date()), gen = newId } = {}) {
  if (!o || !Array.isArray(o.coaches)) throw new Error('No parece una copia de Horas IG.');
  const warnings = [], rateNotice = [];
  const map = idMapper(gen), db = emptyDb();
  const T = (t) => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d/.test(t) ? t.slice(0, 5) : null;
  const D = (d) => (typeof d === 'string' && DATE_RE.test(d) ? d : null);
  const valid = new Set();
  const shifts = Array.isArray(o.shifts) ? o.shifts : [], rules = Array.isArray(o.rules) ? o.rules : [];
  for (const c of o.coaches) {
    if (!c || typeof c.name !== 'string' || !c.name.trim() || c.id == null) { warnings.push('Se omitió un entrenador sin nombre.'); continue; }
    const id = map(c.id); if (valid.has(id)) continue; valid.add(id);
    let rates = [];
    if (Array.isArray(c.rates)) rates = c.rates.filter((r) => r && D(r.from) && isFinite(Number(r.rate)) && Number(r.rate) >= 0).map((r) => ({ from: r.from, rate: money(r.rate) }));
    else if (Number(c.rate) > 0) {
      const dates = [...shifts.filter((s) => s && map(s.coachId) === id).map((s) => s.date), ...rules.filter((r) => r && map(r.coachId) === id).map((r) => r.from)].filter(D).sort();
      rates = [{ from: dates[0] || today, rate: money(c.rate) }];
      rateNotice.push(c.name.trim());
    }
    const seen = new Set(); rates = rates.filter((r) => !seen.has(r.from) && seen.add(r.from)).sort((a, b) => (a.from < b.from ? -1 : 1));
    db.coaches.push({ id, name: c.name.trim().slice(0, 80), hue: Number.isFinite(Number(c.hue)) ? Math.min(360, Math.max(0, Math.round(Number(c.hue)))) : 150, rates });
  }
  for (const s of shifts) {
    if (!s || s.coachId == null || !valid.has(map(s.coachId)) || !D(s.date) || !T(s.start) || !T(s.end) || mins(T(s.end)) <= mins(T(s.start))) { warnings.push('Se omitió un turno con datos no válidos.'); continue; }
    db.shifts.push({ id: map(s.id ?? gen()), coachId: map(s.coachId), date: s.date, start: T(s.start), end: T(s.end) });
  }
  for (const r of rules) {
    if (!r || r.coachId == null || !valid.has(map(r.coachId)) || !D(r.from) || !T(r.start) || !T(r.end) || mins(T(r.end)) <= mins(T(r.start)) || (r.until && (!D(r.until) || r.until < r.from))) { warnings.push('Se omitió una serie con datos no válidos.'); continue; }
    const ex = {};
    for (const d in r.ex || {}) {
      const e = r.ex[d]; if (!D(d) || !e) continue;
      if (e.cancel) ex[d] = { cancel: true };
      else if (e.coachId != null && valid.has(map(e.coachId)) && T(e.start) && T(e.end) && mins(T(e.end)) > mins(T(e.start))) ex[d] = { coachId: map(e.coachId), start: T(e.start), end: T(e.end) };
    }
    db.rules.push({ id: map(r.id ?? gen()), coachId: map(r.coachId), start: T(r.start), end: T(r.end), days: [...new Set((r.days || []).filter((x) => Number.isInteger(x) && x >= 0 && x <= 6))], from: r.from, until: r.until || null, ex });
  }
  if (o.last && T(o.last.start) && T(o.last.end)) db.last = { start: T(o.last.start), end: T(o.last.end) };
  db.lastBackup = isoOrNull(o.lastBackup);
  return { db, warnings, rateNotice };
}
