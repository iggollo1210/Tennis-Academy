// Postgres real en memoria (PGlite) que imita lo mínimo de Supabase:
// esquema auth, auth.uid(), roles anon/authenticated. Se aplican las migraciones reales.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function newDb() {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema public, auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
  `);
  const dir = path.join(root, 'supabase/migrations');
  for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort())
    await db.exec(readFileSync(path.join(dir, f), 'utf8'));
  return db;
}

export const A = '00000000-0000-0000-0000-00000000000a';
export const B = '00000000-0000-0000-0000-00000000000b';

// Ejecuta como "anon" (sin sesión) o como un usuario autenticado.
export async function as(db, uid, fn) {
  await db.exec('begin');
  try {
    await db.exec(uid ? `set local role authenticated; select set_config('request.jwt.claim.sub','${uid}',true);`
                      : `set local role anon; select set_config('request.jwt.claim.sub','',true);`);
    const r = await fn(db);
    await db.exec('commit');
    return r;
  } catch (e) { await db.exec('rollback'); throw e; }
}
