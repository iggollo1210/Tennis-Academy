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
