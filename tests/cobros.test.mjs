import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../data/cobros.js';
import { UUID_RE } from '../data/common.js';

const seq = () => { let n = 0; return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`; };
const base = () => {
  const db = C.emptyDb();
  db.students.push({ id: 's1', name: 'Leo', phone: '600', sports: ['tenis'], start: '2026-01', end: null });
  return db;
};
test('cuota: se arrastra a meses siguientes y un cambio "solo este mes" no altera el resto', () => {
  const db = base();
  C.setFee(db, 's1', '2026-01', 40, true);
  assert.equal(C.feeFor(db, 's1', '2026-05'), 40);
  C.setFee(db, 's1', '2026-03', 50, false);
  assert.equal(C.feeFor(db, 's1', '2026-03'), 50);
  assert.equal(C.feeFor(db, 's1', '2026-04'), 40);
  C.setFee(db, 's1', '2026-02', 45, true);
  assert.equal(C.feeFor(db, 's1', '2026-03'), 45, 'hacia adelante limpia cambios posteriores');
});
test('totales del mes', () => {
  const db = base(); db.students.push({ id: 's2', name: 'Eva', phone: '', sports: ['padel'], start: '2026-01', end: null });
  C.setFee(db, 's1', '2026-01', 40, true); C.setFee(db, 's2', '2026-01', 60, true);
  C.addToMonth(db, 's1', '2026-01', true); C.addToMonth(db, 's2', '2026-01', false);
  const t = C.totals(db, '2026-01', db.students);
  assert.deepEqual([t.total, t.paid, t.pend, t.np, t.n], [100, 40, 60, 1, 2]);
});
test('toRows: un pago solo existe si el alumno está en ese mes; sin duplicados de deporte', () => {
  const db = base(); db.students[0].sports = ['tenis', 'tenis'];
  db.paid['2026-02'] = { s1: 1 }; // pago huérfano
  C.addToMonth(db, 's1', '2026-01', true);
  const r = C.toRows(db);
  assert.equal(r.cobros_payments.length, 1);
  assert.equal(r.cobros_student_sports.length, 1);
});
test('fromRows(toRows(db)) es idéntico', () => {
  const db = base(); C.setFee(db, 's1', '2026-01', 37.5, true); C.addToMonth(db, 's1', '2026-01', true); db.lastBackup = '2026-02-01T10:00:00.000Z';
  const back = C.fromRows(C.toRows(db));
  assert.deepEqual(C.toRows(back), C.toRows(db));
  assert.equal(C.feeFor(back, 's1', '2026-01'), 37.5);
});
test('migración: ids nuevos, pagos huérfanos descartados con aviso, sin tocar el original', () => {
  const old = { students: [{ id: 'abc', name: 'Leo', phone: '1', sports: ['tenis', 'golf'], start: '2026-01' }, { id: 'x', name: '' }], fees: { '2026-01': { abc: '40' }, 'mal': { abc: 1 } }, paid: { '2026-01': { abc: 1 }, '2026-02': { abc: 1 } }, members: { '2026-01': { abc: 1 } } };
  const copy = JSON.stringify(old);
  const r = C.fromLocal(old, { gen: seq() });
  assert.equal(JSON.stringify(old), copy);
  assert.equal(r.db.students.length, 1);
  assert.match(r.db.students[0].id, UUID_RE);
  assert.deepEqual(r.db.students[0].sports, ['tenis']);
  assert.equal(C.feeFor(r.db, r.db.students[0].id, '2026-03'), 40);
  assert.equal(Object.keys(r.db.paid).length, 1);
  assert.ok(r.warnings.length >= 3);
});
test('migración: copia muy antigua sin "members" deduce los meses', () => {
  const r = C.fromLocal({ students: [{ id: 'a', name: 'Leo', sports: [], start: '2026-01', end: '2026-03' }], fees: {}, paid: {} }, { now: new Date(2026, 5, 1), gen: seq() });
  assert.deepEqual(Object.keys(r.db.members).sort(), ['2026-01', '2026-02']);
});
