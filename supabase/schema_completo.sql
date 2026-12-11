-- Esquema completo (cobros + horas + casa + apply_changes) en un solo archivo.
-- Equivale a ejecutar, en orden, los 4 archivos de supabase/migrations.
-- Pégalo ENTERO en Supabase > SQL Editor y pulsa Run (solo una vez).

-- IG Tennis (cobros): alumnos, deportes, cuotas, alumnos del mes y pagos.
-- Todas las tablas llevan user_id y RLS: cada usuario solo ve y toca lo suyo.
-- Las claves foráneas son COMPUESTAS (user_id, id) para que un registro
-- nunca pueda colgar de datos de otro usuario.

create table public.cobros_students (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name        text not null check (length(btrim(name)) > 0 and length(name) <= 120),
  phone       text not null default '' check (length(phone) <= 40),
  start_month text check (start_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  end_month   text check (end_month   ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  created_at  timestamptz not null default now(),
  unique (user_id, id)
);
create index cobros_students_user_idx on public.cobros_students (user_id);

create table public.cobros_student_sports (
  user_id    uuid not null default auth.uid(),
  student_id uuid not null,
  sport      text not null check (sport in ('tenis', 'padel')),
  primary key (user_id, student_id, sport),
  foreign key (user_id, student_id) references public.cobros_students (user_id, id) on delete cascade
);

-- Cuota de un alumno que entra en vigor en un mes (se arrastra a los meses siguientes).
create table public.cobros_fees (
  user_id    uuid not null default auth.uid(),
  student_id uuid not null,
  month      text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  amount     numeric(10,2) not null check (amount >= 0),
  primary key (user_id, student_id, month),
  foreign key (user_id, student_id) references public.cobros_students (user_id, id) on delete cascade
);

-- Alumnos que cuentan en un mes concreto.
create table public.cobros_members (
  user_id    uuid not null default auth.uid(),
  student_id uuid not null,
  month      text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  primary key (user_id, student_id, month),
  foreign key (user_id, student_id) references public.cobros_students (user_id, id) on delete cascade
);

-- Pago de un alumno en un mes: solo puede existir si el alumno está en ese mes.
create table public.cobros_payments (
  user_id    uuid not null default auth.uid(),
  student_id uuid not null,
  month      text not null,
  paid_at    timestamptz not null default now(),
  primary key (user_id, student_id, month),
  foreign key (user_id, student_id, month)
    references public.cobros_members (user_id, student_id, month) on delete cascade
);

create table public.cobros_settings (
  user_id     uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  last_backup timestamptz
);

do $$
declare t text;
begin
  foreach t in array array['cobros_students','cobros_student_sports','cobros_fees',
                           'cobros_members','cobros_payments','cobros_settings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))', t||'_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t||'_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t||'_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t||'_delete', t);
  end loop;
end $$;
-- Horas IG: entrenadores, histórico de tarifas, turnos sueltos y series semanales.

create table public.horas_coaches (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name       text not null check (length(btrim(name)) > 0 and length(name) <= 80),
  hue        smallint not null default 150 check (hue between 0 and 360),
  created_at timestamptz not null default now(),
  unique (user_id, id)
);
create index horas_coaches_user_idx on public.horas_coaches (user_id);

-- Histórico de tarifas: cada fila vale desde "effective_from" hasta la siguiente.
-- Un turno se paga con la tarifa vigente EN LA FECHA del turno.
create table public.horas_coach_rates (
  user_id        uuid not null default auth.uid(),
  coach_id       uuid not null,
  effective_from date not null,
  rate           numeric(8,2) not null check (rate >= 0),
  primary key (user_id, coach_id, effective_from),
  foreign key (user_id, coach_id) references public.horas_coaches (user_id, id) on delete cascade
);

create table public.horas_shifts (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  coach_id   uuid not null,
  shift_date date not null,
  start_time time not null,
  end_time   time not null,
  created_at timestamptz not null default now(),
  check (end_time > start_time),
  unique (user_id, id),
  foreign key (user_id, coach_id) references public.horas_coaches (user_id, id) on delete cascade
);
create index horas_shifts_user_date_idx on public.horas_shifts (user_id, shift_date);

create table public.horas_rules (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  coach_id   uuid not null,
  start_time time not null,
  end_time   time not null,
  from_date  date not null,
  until_date date,
  created_at timestamptz not null default now(),
  check (end_time > start_time),
  check (until_date is null or until_date >= from_date),
  unique (user_id, id),
  foreign key (user_id, coach_id) references public.horas_coaches (user_id, id) on delete cascade
);
create index horas_rules_user_idx on public.horas_rules (user_id);

-- Días de la semana de una serie (0 = domingo ... 6 = sábado).
create table public.horas_rule_days (
  user_id uuid not null default auth.uid(),
  rule_id uuid not null,
  dow     smallint not null check (dow between 0 and 6),
  primary key (user_id, rule_id, dow),
  foreign key (user_id, rule_id) references public.horas_rules (user_id, id) on delete cascade
);

-- Excepción de un día de una serie: cancelado ("no vino") o con otro entrenador/horas.
create table public.horas_rule_exceptions (
  user_id    uuid not null default auth.uid(),
  rule_id    uuid not null,
  exc_date   date not null,
  cancelled  boolean not null default false,
  coach_id   uuid,
  start_time time,
  end_time   time,
  primary key (user_id, rule_id, exc_date),
  foreign key (user_id, rule_id)  references public.horas_rules (user_id, id)   on delete cascade,
  foreign key (user_id, coach_id) references public.horas_coaches (user_id, id) on delete cascade,
  check (cancelled or (coach_id is not null and start_time is not null and end_time is not null and end_time > start_time))
);

create table public.horas_settings (
  user_id     uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  last_start  time not null default '17:00',
  last_end    time not null default '19:00',
  last_backup timestamptz
);

do $$
declare t text;
begin
  foreach t in array array['horas_coaches','horas_coach_rates','horas_shifts','horas_rules',
                           'horas_rule_days','horas_rule_exceptions','horas_settings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))', t||'_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t||'_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t||'_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t||'_delete', t);
  end loop;
end $$;
-- Gastos de casa: gastos fijos, histórico de importes, estado por mes e imprevistos.

create table public.casa_bills (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name          text not null check (length(btrim(name)) > 0 and length(name) <= 60),
  icon          text not null default '🧾' check (length(icon) <= 16),
  every_months  smallint not null default 1 check (every_months in (1, 2, 3, 6, 12)),
  start_month   text not null check (start_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  end_month     text check (end_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  due_day       smallint not null default 5 check (due_day between 1 and 31),
  variable      boolean not null default false,
  sort_order    integer not null default 0,
  created_at    timestamptz not null default now(),
  unique (user_id, id)
);
create index casa_bills_user_idx on public.casa_bills (user_id, sort_order);

-- Importe habitual que vale desde un mes (no altera los meses anteriores).
create table public.casa_bill_amounts (
  user_id    uuid not null default auth.uid(),
  bill_id    uuid not null,
  from_month text not null check (from_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  amount     numeric(10,2) not null check (amount >= 0),
  primary key (user_id, bill_id, from_month),
  foreign key (user_id, bill_id) references public.casa_bills (user_id, id) on delete cascade
);

-- Estado de un gasto fijo en un mes concreto.
create table public.casa_bill_months (
  user_id   uuid not null default auth.uid(),
  bill_id   uuid not null,
  month     text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  amount    numeric(10,2) check (amount >= 0),   -- null = usa el importe habitual
  paid      boolean not null default false,
  paid_date date,
  skipped   boolean not null default false,
  primary key (user_id, bill_id, month),
  foreign key (user_id, bill_id) references public.casa_bills (user_id, id) on delete cascade
);

create table public.casa_extras (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name       text not null check (length(btrim(name)) > 0 and length(name) <= 80),
  amount     numeric(10,2) not null check (amount > 0),
  extra_date date not null,
  paid       boolean not null default true,
  note       text not null default '' check (length(note) <= 200),
  created_at timestamptz not null default now(),
  unique (user_id, id)
);
create index casa_extras_user_date_idx on public.casa_extras (user_id, extra_date);

create table public.casa_settings (
  user_id     uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  last_backup timestamptz,
  seeded      boolean not null default false   -- true cuando ya se crearon los gastos fijos iniciales
);

do $$
declare t text;
begin
  foreach t in array array['casa_bills','casa_bill_amounts','casa_bill_months','casa_extras','casa_settings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))', t||'_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t||'_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t||'_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t||'_delete', t);
  end loop;
end $$;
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
