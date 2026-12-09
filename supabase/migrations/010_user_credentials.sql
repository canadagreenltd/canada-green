/*
=============================================================================
Canada Green — Admin-visible user passwords

  npm run db:migrate

Stores plaintext passwords for admin support visibility.
Auth still uses Supabase hashed passwords; this mirror is admin-read only.
=============================================================================
*/

create table if not exists public.user_credentials (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  password_text text not null,
  updated_at timestamptz not null default now()
);

alter table public.user_credentials enable row level security;

-- Only admins can read passwords
drop policy if exists "user_credentials_select_admin" on public.user_credentials;
create policy "user_credentials_select_admin"
  on public.user_credentials
  for select
  to authenticated
  using (public.is_admin());

-- Users can upsert their own credential row; admins can upsert any
drop policy if exists "user_credentials_insert_own_or_admin" on public.user_credentials;
create policy "user_credentials_insert_own_or_admin"
  on public.user_credentials
  for insert
  to authenticated
  with check (auth.uid() = user_id or public.is_admin());

drop policy if exists "user_credentials_update_own_or_admin" on public.user_credentials;
create policy "user_credentials_update_own_or_admin"
  on public.user_credentials
  for update
  to authenticated
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());
