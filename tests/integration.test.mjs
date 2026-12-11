// Ciclo completo contra un Postgres real (con RLS): cargar -> editar -> guardar -> recargar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newDb, A, B } from './helpers/pg.mjs';
import { pgClient } from './helpers/pgclient.mjs';
import { createStore } from '../shared/store.js';
import * as C from '../data/cobros.js';
import * as H from '../data/horas.js';
import * as K from '../data/casa.js';
import { newId } from '../data/common.js';

async function dbWithUsers() {
  const db = await newDb();
  await db.exec(`insert into auth.users(id,email) values ('${A}','a@x'),('${B}','b@x')`);
  return db;
}
const mkStore = (db, uid, mod) => createStore({ client: pgClient(db, uid), spec: mod.SPEC, fromRows: mod.fromRows, toRows: mod.toRows, isOnline: () => true });

test('Cobros: crear alumno, cuota, mes y pago; recargar desde la base; borrar alumno', async () => {
  const pg = await dbWithUsers();
  const st = mkStore(pg, A, C);
  let db = await st.load();
  const id = newId();
  db.students.push({ id, name: 'Leo', phone: '600', sports: ['tenis', 'padel'], start: '2026-01', end: null });
  C.setFee(db, id, '2026-01', 45.5, true); C.addToMonth(db, id, '2026-01', true);
  await st.commit(db);
  const st2 = mkStore(pg, A, C); const back = await st2.load();
  assert.deepEqual(C.toRows(back), C.toRows(db));
  assert.equal(C.feeFor(back, id, '2026-06'), 45.5);
  assert.equal(C.isPaid(back, id, '2026-01'), true);
  C.removeStudent(back, id); await st2.commit(back);
  const empty = await mkStore(pg, A, C).load();
  assert.equal(empty.students.length, 0);
  assert.equal((await pg.query('select count(*)::int n from cobros_fees')).rows[0].n, 0);
});

test('Horas: tarifas con histórico, series y excepciones sobreviven al guardado; enero sigue en 600 €', async () => {
  const pg = await dbWithUsers();
  const st = mkStore(pg, A, H);
  const db = await st.load();
  const c = { id: newId(), name: 'Ana', hue: 100, rates: [{ from: '2026-01-01', rate: 15 }] };
  db.coaches.push(c);
  for (let d = 1; d <= 20; d++) db.shifts.push({ id: newId(), coachId: c.id, date: H.ds(2026, 0, d), start: '17:00', end: '19:00' });
  for (let d = 1; d <= 20; d++) db.shifts.push({ id: newId(), coachId: c.id, date: H.ds(2026, 1, d), start: '17:00', end: '19:00' });
  const rid = newId();
  db.rules.push({ id: rid, coachId: c.id, start: '18:00', end: '19:00', days: [1, 3], from: '2026-03-02', until: null, ex: { '2026-03-04': { cancel: true } } });
  await st.commit(db);
  H.setRate(c, '2026-02-01', 20); await st.commit(db);
  const back = await mkStore(pg, A, H).load();
  const bc = back.coaches[0];
  assert.deepEqual(bc.rates, [{ from: '2026-01-01', rate: 15 }, { from: '2026-02-01', rate: 20 }]);
  assert.equal(H.monthTotals(back, 2026, 0)[bc.id].pay, 600);
  assert.equal(H.monthTotals(back, 2026, 1)[bc.id].pay, 800);
  assert.deepEqual(back.rules[0].ex['2026-03-04'], { cancel: true });
  assert.deepEqual(back.rules[0].days, [1, 3]);
  assert.equal(back.shifts[0].start, '17:00');
});

test('Horas: borrar entrenador borra sus turnos/series/tarifas en la base', async () => {
  const pg = await dbWithUsers();
  const st = mkStore(pg, A, H); const db = await st.load();
  const c = { id: newId(), name: 'Ana', hue: 1, rates: [{ from: '2026-01-01', rate: 15 }] };
  db.coaches.push(c); db.shifts.push({ id: newId(), coachId: c.id, date: '2026-01-02', start: '10:00', end: '11:00' });
  await st.commit(db);
  db.coaches = []; db.shifts = []; await st.commit(db);
  for (const t of ['horas_coaches', 'horas_coach_rates', 'horas_shifts']) assert.equal((await pg.query(`select count(*)::int n from ${t}`)).rows[0].n, 0);
});

test('Casa: gastos, importes, estados por mes, imprevistos y orden; ajustes', async () => {
  const pg = await dbWithUsers();
  const st = mkStore(pg, A, K); const db = await st.load();
  db.bills = K.defaultBills('2026-01'); db.seeded = true;
  K.setEntry(db, db.bills[0], '2026-01', { paid: true, date: '2026-01-04' });
  db.bills[0].hist.push({ from: '2026-01', amt: 700 });
  db.extras.push({ id: newId(), name: 'Fontanero', amt: 80, date: '2026-01-15', note: '', paid: true });
  await st.commit(db);
  K.moveBill(db, db.bills[2].id, -1); await st.commit(db);
  const back = await mkStore(pg, A, K).load();
  assert.deepEqual(K.toRows(back), K.toRows(db));
  assert.equal(back.bills.length, 8);
  assert.equal(back.seeded, true);
  K.removeBill(back, back.bills[0].id);
  const st3 = mkStore(pg, A, K); await st3.load(); // estado remoto antes de borrar
  const again = await st3.load(); K.removeBill(again, again.bills[0].id); await st3.commit(again);
  assert.equal((await pg.query('select count(*)::int n from casa_bills')).rows[0].n, 7);
  assert.equal((await pg.query('select count(*)::int n from casa_bill_months')).rows[0].n, 0);
});

test('Aislamiento: el usuario B carga datos vacíos y no puede tocar los de A a través de la capa de datos', async () => {
  const pg = await dbWithUsers();
  const sa = mkStore(pg, A, K); const da = await sa.load(); da.bills = K.defaultBills('2026-01'); da.seeded = true; await sa.commit(da);
  const sb = mkStore(pg, B, K); const dbB = await sb.load();
  assert.equal(dbB.bills.length, 0);
  dbB.bills = K.defaultBills('2026-01'); dbB.seeded = true; await sb.commit(dbB);
  assert.equal((await pg.query('select count(*)::int n from casa_bills')).rows[0].n, 16);
  // B intenta borrar usando ids de A: no afecta
  const forged = createStore({ client: pgClient(pg, B), spec: K.SPEC, fromRows: K.fromRows, toRows: () => K.toRows(emptyOf()), isOnline: () => true });
  function emptyOf() { return K.emptyDb(); }
  await forged.load();
  const r = await pgClient(pg, B).rpc('apply_changes', { p: da.bills.map((b) => ({ t: 'casa_bills', delete: [{ id: b.id }] })) });
  assert.equal(r.error, null);
  assert.equal((await pg.query(`select count(*)::int n from casa_bills where user_id='${A}'`)).rows[0].n, 8);
});

test('Paginación: más de 1000 filas se cargan completas', async () => {
  const pg = await dbWithUsers();
  const st = mkStore(pg, A, K); const db = await st.load();
  for (let i = 0; i < 1100; i++) db.extras.push({ id: newId(), name: 'g' + i, amt: 1, date: '2026-01-01', note: '', paid: true });
  await st.commit(db);
  const back = await mkStore(pg, A, K).load();
  assert.equal(back.extras.length, 1100);
});
