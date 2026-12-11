import test from 'node:test';
import assert from 'node:assert/strict';
import { newDb, as, A, B } from './helpers/pg.mjs';

const U = '11111111-1111-1111-1111-111111111111';
const rejects = (p) => assert.rejects(p);

async function setup() {
  const db = await newDb();
  await db.exec(`insert into auth.users(id,email) values ('${A}','a@x'),('${B}','b@x')`);
  // A guarda datos con apply_changes
  await as(db, A, d => d.query(`select apply_changes($1::jsonb)`, [JSON.stringify([
    { t: 'casa_bills', upsert: [{ id: U, name: 'Luz', icon: '💡', every_months: 1, start_month: '2026-01', due_day: 5, variable: true, sort_order: 0 }] },
    { t: 'casa_bill_amounts', upsert: [{ bill_id: U, from_month: '2026-01', amount: 50 }] },
    { t: 'horas_coaches', upsert: [{ id: U, name: 'Ana', hue: 100 }] },
    { t: 'horas_coach_rates', upsert: [{ coach_id: U, effective_from: '2026-01-01', rate: 15 }] },
    { t: 'cobros_students', upsert: [{ id: U, name: 'Leo', phone: '' }] },
  ])]));
  return db;
}
const count = (d, t) => d.query(`select count(*)::int n from ${t}`).then(r => r.rows[0].n);

test('anónimo no puede leer ni escribir nada', async () => {
  const db = await setup();
  for (const t of ['casa_bills', 'horas_coaches', 'cobros_students', 'casa_settings'])
    await rejects(as(db, null, d => count(d, t)));            // sin permiso (revoke)
  await rejects(as(db, null, d => d.query(`select apply_changes('[]')`)));
});

test('el dueño ve lo suyo', async () => {
  const db = await setup();
  assert.equal(await as(db, A, d => count(d, 'casa_bills')), 1);
  assert.equal(await as(db, A, d => count(d, 'horas_coach_rates')), 1);
});

test('otro usuario no ve nada de A', async () => {
  const db = await setup();
  for (const t of ['casa_bills', 'casa_bill_amounts', 'horas_coaches', 'horas_coach_rates', 'cobros_students'])
    assert.equal(await as(db, B, d => count(d, t)), 0, t);
});

test('otro usuario no puede modificar ni borrar filas de A', async () => {
  const db = await setup();
  await as(db, B, d => d.query(`update casa_bills set name='hack'`));
  await as(db, B, d => d.query(`delete from casa_bills`));
  assert.equal((await as(db, A, d => d.query(`select name from casa_bills`))).rows[0].name, 'Luz');
});

test('B no puede insertar filas con user_id de A ni colgarlas de padres de A', async () => {
  const db = await setup();
  await rejects(as(db, B, d => d.query(`insert into casa_bills(user_id,name,start_month) values ('${A}','x','2026-01')`)));
  await rejects(as(db, B, d => d.query(`insert into casa_bill_amounts(bill_id,from_month,amount) values ('${U}','2026-02',9)`)));
  await rejects(as(db, B, d => d.query(`insert into casa_bill_amounts(user_id,bill_id,from_month,amount) values ('${A}','${U}','2026-02',9)`)));
});

test('apply_changes de B no afecta a A (ignora user_id enviado y borrados ajenos)', async () => {
  const db = await setup();
  await as(db, B, d => d.query(`select apply_changes($1::jsonb)`, [JSON.stringify([
    { t: 'casa_bills', upsert: [{ id: U, user_id: A, name: 'robado', start_month: '2026-01' }] },
  ])])).catch(() => {});
  await as(db, B, d => d.query(`select apply_changes($1::jsonb)`, [JSON.stringify([
    { t: 'casa_bills', delete: [{ id: U }] }])]));
  assert.equal((await as(db, A, d => d.query(`select name from casa_bills`))).rows[0].name, 'Luz');
});

test('apply_changes rechaza tablas fuera de la lista y formato inválido', async () => {
  const db = await setup();
  await rejects(as(db, A, d => d.query(`select apply_changes('[{"t":"auth.users","upsert":[{"id":"x"}]}]')`)));
  await rejects(as(db, A, d => d.query(`select apply_changes('{"a":1}')`)));
});

test('apply_changes es atómico: si una fila falla no se guarda nada', async () => {
  const db = await setup();
  await rejects(as(db, A, d => d.query(`select apply_changes($1::jsonb)`, [JSON.stringify([
    { t: 'casa_extras', upsert: [{ name: 'ok', amount: 10, extra_date: '2026-03-01' }] },
    { t: 'casa_extras', upsert: [{ name: 'mal', amount: -5, extra_date: '2026-03-01' }] },
  ])])));
  assert.equal(await as(db, A, d => count(d, 'casa_extras')), 0);
});

test('restricciones de integridad', async () => {
  const db = await setup();
  await rejects(as(db, A, d => d.query(`select apply_changes($1::jsonb)`, [JSON.stringify([
    { t: 'horas_shifts', upsert: [{ coach_id: U, shift_date: '2026-01-05', start_time: '18:00', end_time: '17:00' }] }])])));
  await rejects(as(db, A, d => d.query(`select apply_changes($1::jsonb)`, [JSON.stringify([
    { t: 'cobros_payments', upsert: [{ student_id: U, month: '2026-01' }] }])])));   // sin alumno en el mes
});

test('borrar un entrenador borra en cascada sus tarifas', async () => {
  const db = await setup();
  await as(db, A, d => d.query(`select apply_changes($1::jsonb)`, [JSON.stringify([{ t: 'horas_coaches', delete: [{ id: U }] }])]));
  assert.equal(await as(db, A, d => count(d, 'horas_coach_rates')), 0);
});

test('apply_changes: columnas no enviadas usan su valor por defecto y no se pisan', async () => {
  const db = await setup();
  await as(db, A, d => d.query(`select apply_changes($1::jsonb)`, [JSON.stringify([
    { t: 'cobros_members', upsert: [{ student_id: U, month: '2026-01' }] },
    { t: 'cobros_payments', upsert: [{ student_id: U, month: '2026-01' }] }])]));
  const r = await as(db, A, d => d.query(`select paid_at is not null ok from cobros_payments`));
  assert.equal(r.rows[0].ok, true);
  // reenviar no cambia nada ni falla
  await as(db, A, d => d.query(`select apply_changes($1::jsonb)`, [JSON.stringify([
    { t: 'cobros_payments', upsert: [{ student_id: U, month: '2026-01' }] }])]));
});

test('schema_completo.sql coincide con las migraciones', async () => {
  const { readFileSync, readdirSync } = await import('node:fs');
  const dir = new URL('../supabase/migrations/', import.meta.url);
  const all = readFileSync(new URL('../supabase/schema_completo.sql', import.meta.url), 'utf8');
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql'))) assert.ok(all.includes(readFileSync(new URL(f, dir), 'utf8')), f);
});

test('toda tabla de las apps tiene RLS activado y 4 políticas, y anon no tiene permisos', async () => {
  const db = await newDb();
  const t = await db.query(`select c.relname, c.relrowsecurity rls, (select count(*) from pg_policies p where p.tablename=c.relname)::int pol
    from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' order by 1`);
  assert.ok(t.rows.length >= 18);
  for (const r of t.rows) { assert.equal(r.rls, true, r.relname); assert.equal(r.pol, 4, r.relname); }
  const g = await db.query(`select count(*)::int n from information_schema.role_table_grants where grantee='anon' and table_schema='public'`);
  assert.equal(g.rows[0].n, 0);
});
