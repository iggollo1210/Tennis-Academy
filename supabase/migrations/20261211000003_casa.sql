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
