-- Comprobación rápida (solo lectura). Pégalo en Supabase > SQL Editor > Run.
-- 1) Todas las tablas de las apps deben tener rls_activado = true y 4 políticas.
select c.relname as tabla,
       c.relrowsecurity as rls_activado,
       (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as politicas
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r'
  and (c.relname like 'cobros\_%' or c.relname like 'horas\_%' or c.relname like 'casa\_%')
order by 1;

-- 2) El rol anónimo (sin login) no debe tener ningún permiso sobre las tablas: debe salir 0 filas.
select table_name, privilege_type
from information_schema.role_table_grants
where grantee = 'anon' and table_schema = 'public'
  and (table_name like 'cobros\_%' or table_name like 'horas\_%' or table_name like 'casa\_%');
