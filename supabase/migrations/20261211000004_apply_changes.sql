-- apply_changes: guarda un lote de cambios (altas, modificaciones y borrados) en
-- UNA sola transacción. Si algo falla, no se guarda nada.
--
-- Formato de entrada (jsonb):
--   [ {"t":"casa_bills","upsert":[{...fila...}],"delete":[{"id":"..."}]}, ... ]
-- El cliente envía las tablas ordenadas de padres a hijos.
--
-- Seguridad: SECURITY INVOKER (se aplica RLS con el usuario que llama), solo
-- tablas de la lista blanca, y user_id siempre se fuerza a auth.uid() (se ignora
-- cualquier user_id que venga en el JSON).

create or replace function public.apply_changes(p jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  allowed constant text[] := array[
    'cobros_students','cobros_student_sports','cobros_fees','cobros_members','cobros_payments','cobros_settings',
    'horas_coaches','horas_coach_rates','horas_shifts','horas_rules','horas_rule_days','horas_rule_exceptions','horas_settings',
    'casa_bills','casa_bill_amounts','casa_bill_months','casa_extras','casa_settings'];
  items jsonb[];
  item jsonb;
  i int;
  tbl text;
  pk_all text[];
  pk_nouser text[];
  data_cols text[];
  upd_cols text[];
  sql text;
begin
  if auth.uid() is null then
    raise exception 'No autenticado' using errcode = '28000';
  end if;
  if jsonb_typeof(p) is distinct from 'array' then
    raise exception 'Formato no válido' using errcode = '22023';
  end if;

  select array_agg(e order by ord) into items from jsonb_array_elements(p) with ordinality as x(e, ord);
  if items is null then return; end if;

  -- 1) Borrados, de hijos a padres.
  for i in reverse array_length(items, 1) .. 1 loop
    item := items[i];
    tbl := item->>'t';
    if tbl is null or not (tbl = any (allowed)) then
      raise exception 'Tabla no permitida: %', coalesce(tbl, '(vacía)') using errcode = '42501';
    end if;
    if jsonb_array_length(coalesce(item->'delete', '[]'::jsonb)) = 0 then continue; end if;

    select array_agg(a.attname::text order by a.attnum) into pk_nouser
      from pg_index ix join pg_attribute a on a.attrelid = ix.indrelid and a.attnum = any (ix.indkey)
     where ix.indrelid = ('public.' || quote_ident(tbl))::regclass and ix.indisprimary and a.attname <> 'user_id';

    sql := format('delete from public.%I t using jsonb_populate_recordset(null::public.%I, $1) d where t.user_id = auth.uid() and %s',
                  tbl, tbl,
                  (select string_agg(format('t.%I = d.%I', c, c), ' and ') from unnest(pk_nouser) c));
    execute sql using item->'delete';
  end loop;

  -- 2) Altas y modificaciones, de padres a hijos.
  for i in 1 .. array_length(items, 1) loop
    item := items[i];
    tbl := item->>'t';
    if jsonb_array_length(coalesce(item->'upsert', '[]'::jsonb)) = 0 then continue; end if;

    select array_agg(a.attname::text order by a.attnum) into pk_all
      from pg_index ix join pg_attribute a on a.attrelid = ix.indrelid and a.attnum = any (ix.indkey)
     where ix.indrelid = ('public.' || quote_ident(tbl))::regclass and ix.indisprimary;

    select array_agg(a.attname::text order by a.attnum) into data_cols
      from pg_attribute a
     where a.attrelid = ('public.' || quote_ident(tbl))::regclass and a.attnum > 0 and not a.attisdropped
       and a.attname not in ('user_id', 'created_at')
       -- solo las columnas que el cliente envía (las demás usan su valor por defecto / no se tocan)
       and a.attname in (select jsonb_object_keys(item->'upsert'->0));

    select coalesce(array_agg(c), '{}') into upd_cols from unnest(data_cols) c where c <> all (pk_all);

    sql := format('insert into public.%I (user_id, %s) select auth.uid(), %s from jsonb_populate_recordset(null::public.%I, $1) on conflict (%s) ',
                  tbl,
                  (select string_agg(quote_ident(c), ', ') from unnest(data_cols) c),
                  (select string_agg(quote_ident(c), ', ') from unnest(data_cols) c),
                  tbl,
                  (select string_agg(quote_ident(c), ', ') from unnest(pk_all) c));
    if coalesce(array_length(upd_cols, 1), 0) = 0 then
      sql := sql || 'do nothing';
    else
      sql := sql || 'do update set ' || (select string_agg(format('%I = excluded.%I', c, c), ', ') from unnest(upd_cols) c);
    end if;
    execute sql using item->'upsert';
  end loop;
end;
$$;

revoke all on function public.apply_changes(jsonb) from public, anon;
grant execute on function public.apply_changes(jsonb) to authenticated;
