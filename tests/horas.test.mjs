import test from 'node:test';
import assert from 'node:assert/strict';
import * as H from '../data/horas.js';
import { UUID_RE } from '../data/common.js';

const seq = () => { let n = 0; return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`; };
const mk = () => {
  const db = H.emptyDb();
  db.coaches.push({ id: 'c1', name: 'Ana', hue: 100, rates: [{ from: '2026-01-01', rate: 15 }] });
  return db;
};
// 20 turnos de 2 h = 40 h en un mes
const fill = (db, y, m) => { for (let d = 1; d <= 20; d++) db.shifts.push({ id: 's' + y + m + d, coachId: 'c1', date: H.ds(y, m, d), start: '17:00', end: '19:00' }); };

test('ejemplo del enunciado: 40 h en enero a 15 € y febrero a 20 € → enero sigue en 600 €', () => {
  const db = mk(); fill(db, 2026, 0); fill(db, 2026, 1);
  const antes = H.monthTotals(db, 2026, 0).c1;
  assert.equal(antes.min, 2400); assert.equal(antes.pay, 600);
  H.setRate(db.coaches[0], '2026-02-01', 20);
  const ene = H.monthTotals(db, 2026, 0).c1, feb = H.monthTotals(db, 2026, 1).c1;
  assert.equal(ene.pay, 600, 'enero no cambia');
  assert.equal(feb.pay, 800);
});
test('cambio de tarifa a mitad de mes: cada turno usa la tarifa de su fecha', () => {
  const db = mk(); fill(db, 2026, 2); // 20 turnos, 2 h
  H.setRate(db.coaches[0], '2026-03-11', 30);
  // 10 turnos (días 1-10) a 15 + 10 turnos (11-20) a 30 = 2*(150+300)=900
  assert.equal(H.monthTotals(db, 2026, 2).c1.pay, 900);
});
test('rateAt: antes de la primera tarifa usa la primera; después de un cambio, la vigente', () => {
  const c = { rates: [{ from: '2026-02-01', rate: 10 }, { from: '2026-06-01', rate: 12 }] };
  assert.equal(H.rateAt(c, '2025-01-01'), 10);
  assert.equal(H.rateAt(c, '2026-05-31'), 10);
  assert.equal(H.rateAt(c, '2026-06-01'), 12);
  assert.equal(H.rateAt({ rates: [] }, '2026-01-01'), 0);
});
test('setRate: misma fecha sustituye, mismo precio vigente no añade ruido', () => {
  const c = { rates: [{ from: '2026-01-01', rate: 15 }] };
  H.setRate(c, '2026-01-01', 16); assert.deepEqual(c.rates, [{ from: '2026-01-01', rate: 16 }]);
  H.setRate(c, '2026-03-01', 16); assert.equal(c.rates.length, 1);
  H.setRate(c, '2026-03-01', 18); assert.equal(c.rates.length, 2);
});
test('series semanales: días, fin, excepciones (no vino y cambio de entrenador) y pago', () => {
  const db = mk();
  db.coaches.push({ id: 'c2', name: 'Bea', hue: 20, rates: [{ from: '2026-01-01', rate: 20 }] });
  // lunes y miércoles 18-19 desde el 5 de enero hasta el 31
  db.rules.push({ id: 'r1', coachId: 'c1', start: '18:00', end: '19:00', days: [1, 3], from: '2026-01-05', until: '2026-01-31', ex: {} });
  let t = H.monthTotals(db, 2026, 0).c1;
  assert.equal(t.n, 8); // lun 5,12,19,26 + mié 7,14,21,28
  assert.equal(t.pay, 120);
  db.rules[0].ex['2026-01-12'] = { cancel: true };
  db.rules[0].ex['2026-01-14'] = { coachId: 'c2', start: '18:00', end: '20:00' };
  t = H.monthTotals(db, 2026, 0);
  assert.equal(t.c1.n, 6);
  assert.equal(t.c2.min, 120); assert.equal(t.c2.pay, 40);
  assert.equal(H.occ(db, '2026-02-02').length, 0, 'fuera del rango no hay turnos');
  assert.equal(H.occ(db, '2026-01-12')[0].cancelled, true);
});
test('toRows/fromRows conserva todo (incluidas excepciones y tarifas)', () => {
  const db = mk(); fill(db, 2026, 0);
  H.setRate(db.coaches[0], '2026-02-01', 20);
  db.rules.push({ id: 'r1', coachId: 'c1', start: '18:00', end: '19:00', days: [1, 3], from: '2026-01-05', until: null, ex: { '2026-01-12': { cancel: true }, '2026-01-14': { coachId: 'c1', start: '18:00', end: '20:00' } } });
  const rows = H.toRows(db);
  const back = H.fromRows(JSON.parse(JSON.stringify(rows).replaceAll('"17:00"', '"17:00:00"').replaceAll('"18:00"', '"18:00:00"').replaceAll('"19:00"', '"19:00:00"').replaceAll('"20:00"', '"20:00:00"')));
  assert.deepEqual(H.toRows(back), rows);
  assert.deepEqual(H.monthTotals(back, 2026, 0), H.monthTotals(db, 2026, 0));
  assert.equal(H.monthTotals(back, 2026, 1).c1.pay, 0 + H.monthTotals(db, 2026, 1).c1.pay);
});
test('migración de datos antiguos: tarifa única → tarifa inicial, aviso, ids nuevos, datos inválidos descartados', () => {
  const old = {
    coaches: [{ id: 'k1', name: 'Ana', hue: 100, rate: 18 }, { id: 'k2', name: 'Sin precio', hue: 20, rate: 0 }, { id: 'k3', name: '  ', hue: 1 }],
    shifts: [{ id: 'a', coachId: 'k1', date: '2026-01-10', start: '17:00', end: '19:00' }, { id: 'b', coachId: 'k1', date: '2026-01-05', start: '19:00', end: '18:00' }, { id: 'c', coachId: 'nada', date: '2026-01-05', start: '10:00', end: '11:00' }],
    rules: [{ id: 'r', coachId: 'k1', start: '18:00', end: '19:00', days: [1], from: '2025-12-01', until: null, ex: { '2025-12-08': { cancel: true } } }],
    last: { start: '16:00', end: '17:00' },
  };
  const before = JSON.stringify(old);
  const r = H.fromLocal(old, { today: '2026-03-01', gen: seq() });
  assert.equal(JSON.stringify(old), before, 'no modifica el original');
  assert.deepEqual(r.rateNotice, ['Ana']);
  assert.deepEqual(r.db.coaches.find((c) => c.name === 'Ana').rates, [{ from: '2025-12-01', rate: 18 }]);
  assert.deepEqual(r.db.coaches.find((c) => c.name === 'Sin precio').rates, []);
  assert.equal(r.db.coaches.length, 2);
  assert.equal(r.db.shifts.length, 1);
  assert.ok(r.warnings.length >= 3);
  for (const c of r.db.coaches) assert.match(c.id, UUID_RE);
  assert.deepEqual(r.db.last, { start: '16:00', end: '17:00' });
  assert.ok(r.db.rules[0].ex['2025-12-08'].cancel);
});
test('migración: los meses pasados dan el mismo importe que antes (tarifa única)', () => {
  const old = { coaches: [{ id: 'k1', name: 'Ana', hue: 1, rate: 15 }], shifts: Array.from({ length: 20 }, (_, i) => ({ id: 's' + i, coachId: 'k1', date: H.ds(2026, 0, i + 1), start: '17:00', end: '19:00' })), rules: [] };
  const r = H.fromLocal(old, { today: '2026-03-01', gen: seq() });
  assert.equal(H.monthTotals(r.db, 2026, 0)[r.db.coaches[0].id].pay, 600);
});
