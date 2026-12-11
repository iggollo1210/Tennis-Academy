import test from 'node:test';
import assert from 'node:assert/strict';
import { diffTables, createStore, SaveError } from '../shared/store.js';

const spec = [{ t: 'a', pk: ['id'] }, { t: 'b', pk: ['a_id', 'm'] }];

test('diffTables: altas, cambios y borrados', () => {
  const prev = { a: [{ id: 1, n: 'x' }, { id: 2, n: 'y' }], b: [{ a_id: 1, m: '01', v: 1 }] };
  const next = { a: [{ id: 1, n: 'x2' }, { id: 3, n: 'z' }], b: [{ a_id: 1, m: '01', v: 1 }] };
  const d = diffTables(prev, next, spec);
  assert.equal(d.length, 1);
  assert.deepEqual(d[0], { t: 'a', upsert: [{ id: 1, n: 'x2' }, { id: 3, n: 'z' }], delete: [{ id: 2 }] });
});
test('diffTables: sin cambios no genera nada y respeta el orden de tablas', () => {
  const s = { a: [{ id: 1 }], b: [] };
  assert.deepEqual(diffTables(s, s, spec), []);
  const d = diffTables({ a: [], b: [] }, { a: [{ id: 1 }], b: [{ a_id: 1, m: '01' }] }, spec);
  assert.deepEqual(d.map((x) => x.t), ['a', 'b']);
});

function fake(rpcResult, onRpc) {
  return {
    from() { const q = { select: () => q, order: () => q, range: async () => ({ data: [], error: null }) }; return q; },
    async rpc(n, a) { onRpc && onRpc(a); return rpcResult; },
  };
}
const fromRows = (r) => ({ items: (r.a || []).map((x) => x.id) });
const toRows = (db) => ({ a: db.items.map((id) => ({ id })), b: [] });

test('commit correcto actualiza el estado confirmado', async () => {
  const st = createStore({ client: fake({ error: null }), spec, fromRows, toRows, isOnline: () => true });
  await st.load();
  assert.equal(await st.commit({ items: [1] }), true);
  assert.deepEqual(st.revert().items, [1]);
});
test('si el servidor rechaza, NO se da por guardado y revert vuelve al estado anterior', async () => {
  const st = createStore({ client: fake({ error: new Error('boom') }), spec, fromRows, toRows, isOnline: () => true });
  await st.load();
  await assert.rejects(st.commit({ items: [1] }));
  assert.deepEqual(st.revert().items, []);
});
test('sin conexión no llama al servidor ni cambia nada', async () => {
  let calls = 0;
  let online = true;
  const st = createStore({ client: fake({ error: null }, () => calls++), spec, fromRows, toRows, isOnline: () => online });
  await st.load(); online = false;
  await assert.rejects(st.commit({ items: [1] }), (e) => e instanceof SaveError && e.offline);
  assert.equal(calls, 0);
  assert.deepEqual(st.revert().items, []);
});
test('commit sin cambios no llama al servidor', async () => {
  let calls = 0;
  const st = createStore({ client: fake({ error: null }, () => calls++), spec, fromRows, toRows, isOnline: () => true });
  await st.load();
  assert.equal(await st.commit({ items: [] }), false);
  assert.equal(calls, 0);
});
