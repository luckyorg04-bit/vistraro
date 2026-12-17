create table if not exists public.platform_features (
  feature_key text primary key,
  title text not null,
  description text not null default '',
  enabled boolean not null default true,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);
alter table public.platform_features enable row level security;
drop policy if exists "Super admins manage platform features" on public.platform_features;
create policy "Super admins manage platform features"
  on public.platform_features for all to authenticated
  using (public.is_vistraro_super_admin())
  with check (public.is_vistraro_super_admin());
grant select, update on public.platform_features to authenticated;
insert into public.platform_features(feature_key,title,description,enabled,sort_order) values
 ('professional_profiles','Professional profiles','Universal professional and business profile management.',true,10),
 ('qr_booking','QR booking pages','Public QR-based booking and confirmation pages.',true,20),
 ('appointment_booking','Appointment booking','Date and time slot booking workflows.',true,30),
 ('token_queue','Live token queue','Queue tokens and call-next controls.',true,40),
 ('online_payments','Online payments','Cashfree checkout and payment verification.',true,50),
 ('wallet_settlements','Wallet and settlements','Professional wallet ledger and settlement requests.',true,60),
 ('document_verification','Document verification','Professional documents and admin review.',true,70),
 ('notifications','Platform notifications','Admin notifications and read status.',true,80),
 ('social_profiles','Social profile links','Optional website, social and WhatsApp links.',true,90),
 ('category_management','Category management','Professional category configuration.',true,100)
on conflict(feature_key) do nothing;
