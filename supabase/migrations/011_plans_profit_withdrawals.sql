/*
=============================================================================
Canada Green — Investment plans, daily profit, withdraw/reinvest

  npm run db:migrate

- payment_submissions: plan_id / plan_multiplier / plan_months
- Amount floor for user receipts aligned to >= 10 (admin adjustments still >= 1)
- daily_profits: admin-entered per-user daily profit
- profit_requests: once-per-day withdraw or reinvest of today's profit
=============================================================================
*/

-- ---------------------------------------------------------------------------
-- Plan columns on payment_submissions
-- ---------------------------------------------------------------------------
alter table public.payment_submissions
  add column if not exists plan_id text;

alter table public.payment_submissions
  add column if not exists plan_multiplier numeric(8, 2);

alter table public.payment_submissions
  add column if not exists plan_months integer;

-- Backfill existing rows with legacy 18-month / 1x defaults
update public.payment_submissions
set
  plan_id = coalesce(plan_id, '18m_legacy'),
  plan_multiplier = coalesce(plan_multiplier, 1),
  plan_months = coalesce(plan_months, 18)
where plan_id is null
   or plan_multiplier is null
   or plan_months is null;

alter table public.payment_submissions
  alter column plan_id set default '1y',
  alter column plan_multiplier set default 2,
  alter column plan_months set default 12;

alter table public.payment_submissions
  alter column plan_id set not null,
  alter column plan_multiplier set not null,
  alter column plan_months set not null;

alter table public.payment_submissions
  drop constraint if exists payment_submissions_plan_id_check;

alter table public.payment_submissions
  add constraint payment_submissions_plan_id_check
  check (
    plan_id in ('6m', '1y', '2y', '3y', '4y', '5y', '18m_legacy')
  );

alter table public.payment_submissions
  drop constraint if exists payment_submissions_plan_multiplier_check;

alter table public.payment_submissions
  add constraint payment_submissions_plan_multiplier_check
  check (plan_multiplier > 0);

alter table public.payment_submissions
  drop constraint if exists payment_submissions_plan_months_check;

alter table public.payment_submissions
  add constraint payment_submissions_plan_months_check
  check (plan_months > 0);

-- Keep amount floor at >= 1 so admin adjustments remain valid; UI enforces $10
alter table public.payment_submissions
  drop constraint if exists payment_submissions_amount_cad_check;

alter table public.payment_submissions
  add constraint payment_submissions_amount_cad_check
  check (
    amount_cad >= 1
    and amount_cad = trunc(amount_cad)
  );

-- ---------------------------------------------------------------------------
-- Daily profits (admin sets per user per Toronto calendar day)
-- ---------------------------------------------------------------------------
create table if not exists public.daily_profits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  profit_date date not null,
  amount_cad numeric(12, 2) not null
    check (amount_cad >= 0 and amount_cad = trunc(amount_cad)),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, profit_date)
);

create index if not exists daily_profits_user_id_idx
  on public.daily_profits (user_id);

create index if not exists daily_profits_profit_date_idx
  on public.daily_profits (profit_date desc);

alter table public.daily_profits enable row level security;

drop policy if exists "daily_profits_select_own" on public.daily_profits;
create policy "daily_profits_select_own"
  on public.daily_profits
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "daily_profits_select_admin" on public.daily_profits;
create policy "daily_profits_select_admin"
  on public.daily_profits
  for select
  to authenticated
  using (public.is_admin());

drop policy if exists "daily_profits_insert_admin" on public.daily_profits;
create policy "daily_profits_insert_admin"
  on public.daily_profits
  for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "daily_profits_update_admin" on public.daily_profits;
create policy "daily_profits_update_admin"
  on public.daily_profits
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "daily_profits_delete_admin" on public.daily_profits;
create policy "daily_profits_delete_admin"
  on public.daily_profits
  for delete
  to authenticated
  using (public.is_admin());

-- ---------------------------------------------------------------------------
-- Profit requests (withdraw / reinvest) — one claim per daily_profit row
-- ---------------------------------------------------------------------------
create table if not exists public.profit_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  daily_profit_id uuid not null references public.daily_profits (id) on delete cascade,
  request_type text not null
    check (request_type in ('withdraw', 'reinvest')),
  amount_cad numeric(12, 2) not null
    check (amount_cad > 0 and amount_cad = trunc(amount_cad)),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'declined')),
  decline_reason text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles (id) on delete set null,
  unique (daily_profit_id)
);

create index if not exists profit_requests_user_id_idx
  on public.profit_requests (user_id);

create index if not exists profit_requests_status_idx
  on public.profit_requests (status);

create index if not exists profit_requests_created_at_idx
  on public.profit_requests (created_at desc);

alter table public.profit_requests enable row level security;

drop policy if exists "profit_requests_select_own" on public.profit_requests;
create policy "profit_requests_select_own"
  on public.profit_requests
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "profit_requests_select_admin" on public.profit_requests;
create policy "profit_requests_select_admin"
  on public.profit_requests
  for select
  to authenticated
  using (public.is_admin());

drop policy if exists "profit_requests_insert_own" on public.profit_requests;
create policy "profit_requests_insert_own"
  on public.profit_requests
  for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and status = 'pending'
  );

drop policy if exists "profit_requests_update_admin" on public.profit_requests;
create policy "profit_requests_update_admin"
  on public.profit_requests
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Partners may re-open a declined claim for the same daily profit row
drop policy if exists "profit_requests_update_own_declined" on public.profit_requests;
create policy "profit_requests_update_own_declined"
  on public.profit_requests
  for update
  to authenticated
  using (auth.uid() = user_id and status = 'declined')
  with check (auth.uid() = user_id and status = 'pending');
