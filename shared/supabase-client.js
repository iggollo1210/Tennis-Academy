// Cliente de Supabase compartido por las tres apps (misma sesión de login).
// La librería oficial va incluida en shared/vendor/supabase.js (se carga con <script> antes).
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, isConfigured } from './config.js';

let client = null;
export function getClient() {
  if (client) return client;
  if (!isConfigured() || !window.supabase) return null;
  client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  return client;
}
