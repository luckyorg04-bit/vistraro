create table if not exists public.doctor_settlement_preferences (
  doctor_id uuid primary key references public.doctors(id) on delete cascade,
  settlement_mode text not null check (settlement_mode in ('platform_managed','cashfree_easy_split')),
  payout_upi_vpa text not null,
  consent_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.doctor_settlement_preferences enable row level security;
grant select, insert, update, delete on public.doctor_settlement_preferences to authenticated;
drop policy if exists "doctor reads own settlement preference" on public.doctor_settlement_preferences;
create policy "doctor reads own settlement preference" on public.doctor_settlement_preferences
for select to authenticated using (exists (select 1 from public.doctors d where d.id=doctor_id and d.auth_user_id=(select auth.uid())));
drop policy if exists "doctor creates own settlement preference" on public.doctor_settlement_preferences;
create policy "doctor creates own settlement preference" on public.doctor_settlement_preferences
for insert to authenticated with check (exists (select 1 from public.doctors d where d.id=doctor_id and d.auth_user_id=(select auth.uid())));
drop policy if exists "doctor updates own settlement preference" on public.doctor_settlement_preferences;
create policy "doctor updates own settlement preference" on public.doctor_settlement_preferences
for update to authenticated using (exists (select 1 from public.doctors d where d.id=doctor_id and d.auth_user_id=(select auth.uid()))) with check (exists (select 1 from public.doctors d where d.id=doctor_id and d.auth_user_id=(select auth.uid())));
drop policy if exists "doctor deletes own settlement preference" on public.doctor_settlement_preferences;
create policy "doctor deletes own settlement preference" on public.doctor_settlement_preferences
for delete to authenticated using (exists (select 1 from public.doctors d where d.id=doctor_id and d.auth_user_id=(select auth.uid())));
drop policy if exists "super admin reads doctor settlement preferences" on public.doctor_settlement_preferences;
create policy "super admin reads doctor settlement preferences" on public.doctor_settlement_preferences
for select to authenticated using (public.is_vistraro_super_admin());
create index if not exists doctor_settlement_preferences_mode_idx on public.doctor_settlement_preferences(settlement_mode);