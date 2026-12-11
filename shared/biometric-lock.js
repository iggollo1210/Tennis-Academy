// Bloqueo con Face ID / Touch ID (WebAuthn, autenticador de la plataforma).
// Es un bloqueo LOCAL de este dispositivo: pide Face ID para abrir las apps aunque la sesión siga iniciada.
// No sustituye al login de Supabase (si lo desactivas, o si cierras sesión, vuelve la contraseña).
const KEY = 'ig-faceid-v1';
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const rnd = (n) => crypto.getRandomValues(new Uint8Array(n));

export function createBiometric({ storage = globalThis.localStorage, credentials = globalThis.navigator && navigator.credentials, PKC = globalThis.PublicKeyCredential, host = globalThis.location && location.hostname } = {}) {
  const get = () => { try { return storage.getItem(KEY); } catch (e) { return null; } };
  return {
    async supported() {
      try { return !!(credentials && PKC && PKC.isUserVerifyingPlatformAuthenticatorAvailable && await PKC.isUserVerifyingPlatformAuthenticatorAvailable()); } catch (e) { return false; }
    },
    enabled: () => !!get(),
    // Crea la credencial: el sistema pide Face ID. Devuelve true si quedó activado.
    async enable(label = 'Academia') {
      const cred = await credentials.create({ publicKey: {
        challenge: rnd(32), rp: { name: 'Academia IG', id: host },
        user: { id: rnd(16), name: label, displayName: label },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
        timeout: 60000, attestation: 'none' } });
      if (!cred) return false;
      storage.setItem(KEY, b64(cred.rawId));
      return true;
    },
    disable() { try { storage.removeItem(KEY); } catch (e) { /* nada */ } },
    // true = desbloqueado; false = cancelado o fallido.
    async unlock() {
      const id = get(); if (!id) return true;
      try {
        const r = await credentials.get({ publicKey: { challenge: rnd(32), rpId: host, allowCredentials: [{ type: 'public-key', id: unb64(id) }], userVerification: 'required', timeout: 60000 } });
        return !!r;
      } catch (e) { return false; }
    },
  };
}
export const biometric = createBiometric;
