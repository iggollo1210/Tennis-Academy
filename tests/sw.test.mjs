// Prueba los service workers en un entorno simulado: aislamiento entre apps y reglas de caché.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const ORIGIN = 'https://usuario.github.io', BASE = ORIGIN + '/Tennis-Academy/';
const APPS = { cobros: ['sw.js', BASE], horas: ['horas/sw.js', BASE + 'horas/'], casa: ['finanzas/sw.js', BASE + 'finanzas/'] };

function load(file, scope, store) {
  const handlers = {};
  const cache = (name) => ({
    async put(req, res) { store[name] ??= new Map(); store[name].set(typeof req === 'string' ? req : req.url, res); },
    async add(r) { store[name] ??= new Map(); store[name].set(typeof r === 'string' ? r : r.url, { ok: true }); },
  });
  const caches = {
    async keys() { return Object.keys(store); },
    async delete(k) { delete store[k]; return true; },
    async open(n) { store[n] ??= new Map(); return cache(n); },
    async match(req, o) { const url = typeof req === 'string' ? req : req.url; for (const n of o && o.cacheName ? [o.cacheName] : Object.keys(store)) if (store[n] && store[n].has(url)) return store[n].get(url); },
  };
  class Request { constructor(u, o) { this.url = u; Object.assign(this, o); this.method = 'GET'; } }
  const Response = { error: () => ({ type: 'error' }) };
  let fetchImpl = async () => { throw new Error('offline'); };
  const self = { registration: { scope }, location: new URL(scope), addEventListener: (t, f) => (handlers[t] = f), skipWaiting: async () => {}, clients: { claim: async () => {} } };
  const ctx = { self, caches, Request, Response, URL, fetch: (...a) => fetchImpl(...a), Promise };
  vm.runInNewContext(readFileSync(file, 'utf8'), ctx);
  return { handlers, setFetch: (f) => (fetchImpl = f) };
}
const run = (h, ev) => new Promise((res) => { let p; h({ ...ev, waitUntil: (x) => (p = x), respondWith: (x) => (p = x) }); Promise.resolve(p).then(res); });

test('actualizar una app NO borra las cachés de las otras', async () => {
  const store = { 'cobros-v5': new Map(), 'horas-v2': new Map(), 'casa-v8': new Map(), 'cobros-v7': new Map(), 'horas-v4': new Map(), 'casa-v11': new Map(), 'otra-cosa': new Map() };
  for (const [name, [file, scope]] of Object.entries(APPS)) await run(load(file, scope, store).handlers.activate, {});
  assert.deepEqual(Object.keys(store).sort(), ['casa-v11', 'cobros-v7', 'horas-v4', 'otra-cosa']);
});
test('activar solo borra versiones antiguas del propio prefijo', async () => {
  const store = { 'horas-v1': new Map(), 'horas-v4': new Map(), 'casa-v1': new Map() };
  await run(load('horas/sw.js', BASE + 'horas/', store).handlers.activate, {});
  assert.deepEqual(Object.keys(store).sort(), ['casa-v1', 'horas-v4']);
});
test('no intercepta Supabase ni recursos de otras apps', async () => {
  const sw = load('horas/sw.js', BASE + 'horas/', {});
  for (const u of ['https://abc.supabase.co/auth/v1/token', 'https://abc.supabase.co/rest/v1/horas_shifts', BASE + 'finanzas/index.html', BASE + 'index.html', BASE + 'data/casa.js']) {
    let responded = false;
    sw.handlers.fetch({ request: { url: u, method: 'GET', mode: 'cors' }, respondWith: () => (responded = true) });
    assert.equal(responded, false, u);
  }
});
test('la app raíz no intercepta /horas/ ni /finanzas/', () => {
  const sw = load('sw.js', BASE, {});
  for (const u of [BASE + 'horas/index.html', BASE + 'finanzas/sw.js', BASE + 'data/horas.js']) {
    let r = false; sw.handlers.fetch({ request: { url: u, method: 'GET' }, respondWith: () => (r = true) }); assert.equal(r, false, u);
  }
  let r = false; sw.handlers.fetch({ request: { url: BASE + 'index.html', method: 'GET' }, respondWith: () => (r = true) }); assert.equal(r, true);
});
test('sin conexión: navegación → index.html en caché; otros recursos → error (nunca index.html)', async () => {
  const store = {};
  const sw = load('horas/sw.js', BASE + 'horas/', store);
  store['horas-v4'] = new Map([[BASE + 'horas/index.html', { page: true }]]);
  const nav = await run(sw.handlers.fetch, { request: { url: BASE + 'horas/', method: 'GET', mode: 'navigate' } });
  assert.deepEqual(nav, { page: true });
  const js = await run(sw.handlers.fetch, { request: { url: BASE + 'horas/data.json', method: 'GET', mode: 'cors' } });
  assert.equal(js.type, 'error');
});
test('solo guarda respuestas correctas del mismo dominio y no métodos distintos de GET', async () => {
  const store = {};
  const sw = load('finanzas/sw.js', BASE + 'finanzas/', store);
  sw.setFetch(async () => ({ ok: false, type: 'basic', clone() { return this; } }));
  await run(sw.handlers.fetch, { request: { url: BASE + 'finanzas/index.html', method: 'GET', mode: 'navigate' } });
  assert.equal([...(store['casa-v11'] || [])].length, 0);
  let r = false; sw.handlers.fetch({ request: { url: BASE + 'finanzas/index.html', method: 'POST' }, respondWith: () => (r = true) }); assert.equal(r, false);
});
