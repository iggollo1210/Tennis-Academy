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
