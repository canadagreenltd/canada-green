/*
=============================================================================
Canada Green — Admin user tools + portal headline

  npm run db:migrate

- payment_submissions.source: receipt | admin_adjustment
- Admin can insert active adjustment rows (no referral commissions)
- Amount floor relaxed to >= 1 (user UI still enforces $100 minimum)
- portal_announcements: admin-publishable headline for investor portal
=============================================================================
*/

-- ---------------------------------------------------------------------------
-- Payment source + relaxed amount check
-- ---------------------------------------------------------------------------
alter table public.payment_submissions
  add column if not exists source text not null default 'receipt';

alter table public.payment_submissions
  drop constraint if exists payment_submissions_source_check;

alter table public.payment_submissions
  add constraint payment_submissions_source_check
  check (source in ('receipt', 'admin_adjustment'));

alter table public.payment_submissions
  drop constraint if exists payment_submissions_amount_cad_check;

alter table public.payment_submissions
  add constraint payment_submissions_amount_cad_check
  check (
    amount_cad >= 1
    and amount_cad = trunc(amount_cad)
  );

-- Admin may insert adjustment rows (credits) as active plans
drop policy if exists "payments_insert_admin" on public.payment_submissions;
create policy "payments_insert_admin"
  on public.payment_submissions
  for insert
  to authenticated
  with check (
    public.is_admin()
    and source = 'admin_adjustment'
  );

-- Skip referral commissions for manual admin adjustments
create or replace function public.trigger_distribute_referral_commissions()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(new.source, 'receipt') = 'admin_adjustment' then
    return new;
  end if;

  if new.status = 'active' and (tg_op = 'INSERT' or old.status is distinct from 'active') then
    perform public.distribute_referral_commissions(new.id);
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Portal headline (single editable row pattern)
-- ---------------------------------------------------------------------------
create table if not exists public.portal_announcements (
  id uuid primary key default gen_random_uuid(),
  message text not null default '',
  is_published boolean not null default false,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.portal_announcements enable row level security;

drop policy if exists "portal_announcements_select_published" on public.portal_announcements;
create policy "portal_announcements_select_published"
  on public.portal_announcements
  for select
  to authenticated
  using (is_published = true or public.is_admin());

drop policy if exists "portal_announcements_insert_admin" on public.portal_announcements;
create policy "portal_announcements_insert_admin"
  on public.portal_announcements
  for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "portal_announcements_update_admin" on public.portal_announcements;
create policy "portal_announcements_update_admin"
  on public.portal_announcements
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Seed one row if empty (admin edits this)
insert into public.portal_announcements (message, is_published)
select '', false
where not exists (select 1 from public.portal_announcements);
