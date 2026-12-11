import test from 'node:test';
import assert from 'node:assert/strict';
import { createBiometric } from '../shared/biometric-lock.js';

const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
const mk = (over = {}) => {
  const calls = [];
  const credentials = {
    create: async (o) => { calls.push(['create', o]); return { rawId: new Uint8Array([1, 2, 3]).buffer }; },
    get: async (o) => { calls.push(['get', o]); return { ok: true }; }, ...over,
  };
  const PKC = { isUserVerifyingPlatformAuthenticatorAvailable: async () => true };
  return { b: createBiometric({ storage: mem(), credentials, PKC, host: 'x.github.io' }), calls };
};
test('activar exige verificación del usuario de la plataforma y guarda la credencial', async () => {
  const { b, calls } = mk();
  assert.equal(b.enabled(), false);
  assert.equal(await b.enable(), true);
  assert.equal(b.enabled(), true);
  const o = calls[0][1].publicKey;
  assert.equal(o.authenticatorSelection.userVerification, 'required');
  assert.equal(o.authenticatorSelection.authenticatorAttachment, 'platform');
});
test('desbloquear usa la credencial guardada; si se cancela, no desbloquea', async () => {
  const { b, calls } = mk();
  await b.enable();
  assert.equal(await b.unlock(), true);
  assert.equal(calls[1][1].publicKey.userVerification, 'required');
  const bad = mk({ get: async () => { throw new Error('NotAllowedError'); } });
  await bad.b.enable();
  assert.equal(await bad.b.unlock(), false);
});
test('sin activar no bloquea; desactivar lo quita; sin soporte se detecta', async () => {
  const { b } = mk();
  assert.equal(await b.unlock(), true);
  await b.enable(); b.disable(); assert.equal(b.enabled(), false);
  const none = createBiometric({ storage: mem(), credentials: null, PKC: undefined, host: 'x' });
  assert.equal(await none.supported(), false);
});
