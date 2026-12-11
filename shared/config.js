// ============================================================
//  CONFIGURACIÓN DE SUPABASE  (lo único que tienes que editar)
//  Sigue el README: sección "Conectar las apps con tu proyecto".
//
//  Aquí SOLO va la URL del proyecto y la clave PÚBLICA ("publishable",
//  empieza por sb_publishable_...). Esta clave puede ser pública: la
//  seguridad la dan el login y las reglas RLS de la base de datos.
//
//  NUNCA pegues aquí la clave "secret" ni "service_role".
// ============================================================
export const SUPABASE_URL = 'https://TU-PROYECTO.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_PEGA_AQUI_TU_CLAVE';

export const isConfigured = () =>
  /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(SUPABASE_URL) &&
  !SUPABASE_URL.includes('TU-PROYECTO') &&
  SUPABASE_PUBLISHABLE_KEY.startsWith('sb_publishable_') &&
  !SUPABASE_PUBLISHABLE_KEY.includes('PEGA_AQUI');
