import test from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../data/casa.js';
import { UUID_RE } from '../data/common.js';

const seq = () => { let n = 0; return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`; };
const bill = (o = {}) => ({ id: 'b1', name: 'Luz', icon: '💡', every: 1, start: '2026-01', end: null, day: 5, variable: false, hist: [{ from: '2026-01', amt: 50 }], ...o });

test('recurrencia: cada 2 meses, con fin', () => {
  const b = bill({ every: 2, start: '2026-01', end: '2026-07' });
  const ms = ['2025-12', '2026-01', '2026-02', '2026-03', '2026-05', '2026-07', '2026-09'].filter((m) => K.applies(b, m));
  assert.deepEqual(ms, ['2026-01', '2026-03', '2026-05', '2026-07']);
});
test('importe: histórico por mes, el de un mes concreto manda, los meses anteriores no cambian', () => {
  const db = K.emptyDb(); const b = bill({ hist: [{ from: '2026-01', amt: 50 }, { from: '2026-04', amt: 60 }] }); db.bills.push(b);
  assert.equal(K.billAmt(db, b, '2026-03'), 50);
  assert.equal(K.billAmt(db, b, '2026-04'), 60);
  K.setEntry(db, b, '2026-05', { amt: 99 });
  assert.equal(K.billAmt(db, b, '2026-05'), 99);
  assert.equal(K.billAmt(db, b, '2026-06'), 60);
});
test('totales del mes: fijos + imprevistos, pagado/pendiente, "no aplica este mes"', () => {
  const db = K.emptyDb(); const b = bill(); const b2 = bill({ id: 'b2', name: 'Agua', hist: [{ from: '2026-01', amt: 30 }] });
  db.bills.push(b, b2);
  db.extras.push({ id: 'x1', name: 'Fontanero', amt: 80, date: '2026-02-10', note: '', paid: true });
  K.setEntry(db, b, '2026-02', { paid: true, date: '2026-02-03' });
  K.setEntry(db, b2, '2026-03', { skip: true });
  let t = K.totals(K.monthItems(db, '2026-02'));
  assert.deepEqual([t.t, t.p, t.f, t.x, t.pend], [160, 130, 80, 80, 30]);
  assert.equal(K.monthItems(db, '2026-03').length, 1);
});
test('toRows/fromRows: ida y vuelta, orden y entradas vacías', () => {
  const db = K.emptyDb(); db.seeded = true;
  db.bills.push(bill(), bill({ id: 'b2', name: 'Agua', every: 2, variable: true, hist: [] }));
  K.setEntry(db, db.bills[0], '2026-02', { paid: true, date: '2026-02-03' });
  K.setEntry(db, db.bills[0], '2026-03', {});
  db.extras.push({ id: 'x1', name: 'Avería', amt: 80.5, date: '2026-02-10', note: 'n', paid: false });
  const rows = K.toRows(db);
  assert.equal(rows.casa_bill_months.length, 1, 'entradas vacías no se guardan');
  const back = K.fromRows(rows);
  assert.deepEqual(K.toRows(back), rows);
  assert.deepEqual(back.bills.map((b) => b.name), ['Luz', 'Agua']);
});
test('mover gasto fijo cambia sort_order y el diff solo toca los dos', async () => {
  const { diffTables } = await import('../shared/store.js');
  const db = K.emptyDb(); db.bills.push(bill(), bill({ id: 'b2', name: 'Agua' }), bill({ id: 'b3', name: 'Gas' }));
  const prev = K.toRows(db); K.moveBill(db, 'b3', -1);
  const d = diffTables(prev, K.toRows(db), K.SPEC);
  assert.deepEqual(d.map((x) => x.t), ['casa_bills']);
  assert.equal(d[0].upsert.length, 2);
});
test('reordenar arrastrando: mueve dentro de los visibles y no toca los demás', () => {
  const db = K.emptyDb(); db.bills.push(bill({ id: 'a', name: 'A' }), bill({ id: 'b', name: 'B' }), bill({ id: 'c', name: 'C' }), bill({ id: 'd', name: 'D' }));
  assert.equal(K.reorderBills(db, ['a', 'c', 'd'], 2, 0), true);
  assert.deepEqual(db.bills.map((b) => b.id), ['d', 'b', 'a', 'c']);
  assert.equal(K.reorderBills(db, ['d', 'b', 'a', 'c'], 0, 3), true);
  assert.deepEqual(db.bills.map((b) => b.id), ['b', 'a', 'c', 'd']);
  assert.equal(K.reorderBills(db, ['b', 'a'], 1, 1), false);
  assert.equal(K.reorderBills(db, ['b', 'zz'], 0, 1), false);
  assert.deepEqual(db.bills.map((b) => b.id), ['b', 'a', 'c', 'd']);
});
test('migración: ids nuevos, frecuencia/día inválidos corregidos, importes negativos y meses malos descartados', () => {
  const old = { bills: [{ id: 'z1', name: 'Luz', icon: '💡', every: 5, start: '2026-01', day: 40, variable: true, hist: [{ from: '2026-01', amt: 50 }, { from: 'xx', amt: 1 }] }, { id: 'z2', name: '' }],
    months: { '2026-02': { z1: { paid: true, date: '2026-02-03', amt: -5 }, zz: { paid: true } }, bad: {} }, extras: [{ id: 'e', name: 'A', amt: 0, date: '2026-02-01' }, { id: 'f', name: 'B', amt: 10, date: '2026-02-01', paid: true }], pin: 'h1' };
  const copy = JSON.stringify(old);
  const r = K.fromLocal(old, { nowYm: '2026-03', gen: seq() });
  assert.equal(JSON.stringify(old), copy);
  const b = r.db.bills[0];
  assert.match(b.id, UUID_RE); assert.equal(b.every, 1); assert.equal(b.day, 5); assert.equal(b.hist.length, 1);
  assert.deepEqual(r.db.months['2026-02'][b.id], { paid: true, date: '2026-02-03' });
  assert.equal(r.db.extras.length, 1); assert.equal(r.pin, 'h1'); assert.equal(r.db.seeded, true);
  assert.ok(r.warnings.length >= 3);
});
