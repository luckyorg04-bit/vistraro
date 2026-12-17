-- Vistraro global multi-category business platform foundation
create table if not exists public.business_categories (
 id uuid primary key default gen_random_uuid(), slug text not null unique, name text not null, description text,
 sort_order integer not null default 0, is_active boolean not null default true,
 profile_fields jsonb not null default '[]'::jsonb, required_documents jsonb not null default '[]'::jsonb,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
insert into public.business_categories(slug,name,sort_order,profile_fields,required_documents) values
('doctor','Doctor / Healthcare',1,'["qualification","registration_number","specialization","experience_years","clinic_type"]','["identity_proof","professional_registration"]'),
('business','Business / Shop',2,'["business_name","business_type","gstin","business_hours"]','["identity_proof","business_registration"]'),
('consultant','Consultant',3,'["consulting_domain","qualification","experience_years"]','["identity_proof","qualification_proof"]'),
('lawyer','Lawyer / Legal Services',4,'["bar_council_number","practice_area","court_jurisdiction","experience_years"]','["identity_proof","bar_registration"]'),
('chartered_accountant','Chartered Accountant',5,'["membership_number","practice_area","experience_years"]','["identity_proof","professional_registration"]'),
('educator','Teacher / Educator',6,'["subjects","qualification","experience_years"]','["identity_proof","qualification_proof"]'),
('institution','Institution / Organization',7,'["institution_type","registration_number","team_size"]','["identity_proof","organization_registration"]'),
('salon','Salon / Beauty',8,'["services","staff_count","business_hours"]','["identity_proof","business_registration"]'),
('fitness','Fitness / Wellness',9,'["services","certifications","facility_type"]','["identity_proof","certification_proof"]'),
('real_estate','Real Estate',10,'["rera_number","service_area","property_types"]','["identity_proof","business_registration"]'),
('repair','Repair / Maintenance',11,'["service_types","service_area","technician_count"]','["identity_proof"]'),
('automotive','Automotive Services',12,'["vehicle_services","brands_serviced","service_area"]','["identity_proof","business_registration"]'),
('hospitality','Hospitality / Venue',13,'["venue_type","capacity","business_hours"]','["identity_proof","business_registration"]'),
('ngo','NGO / Non-profit',14,'["registration_number","cause_area","team_size"]','["identity_proof","organization_registration"]'),
('other','Other Professional / Group',15,'["service_description","registration_number","team_size"]','["identity_proof"]')
on conflict(slug) do update set name=excluded.name,sort_order=excluded.sort_order,profile_fields=excluded.profile_fields,required_documents=excluded.required_documents,updated_at=now();

create table if not exists public.business_accounts (
 id uuid primary key default gen_random_uuid(), owner_auth_user_id uuid not null references auth.users(id) on delete restrict,
 account_kind text not null default 'individual' check(account_kind in ('individual','business','group','institution','organization')),
 category_id uuid not null references public.business_categories(id) on delete restrict, display_name text not null,
 legal_name text, email text, phone text, website_url text, profile_image_url text,
 social_links jsonb not null default '{}'::jsonb, profile_data jsonb not null default '{}'::jsonb,
 verification_status text not null default 'pending' check(verification_status in ('pending','under_review','approved','rejected','suspended')),
 account_status text not null default 'active' check(account_status in ('active','suspended','blocked','closed')),
 approved_by uuid references auth.users(id) on delete set null, approved_at timestamptz, rejection_reason text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(owner_auth_user_id,display_name)
);
create index if not exists business_accounts_category_idx on public.business_accounts(category_id,account_status,created_at desc);
create index if not exists business_accounts_owner_idx on public.business_accounts(owner_auth_user_id);

create table if not exists public.business_members (
 id uuid primary key default gen_random_uuid(), business_account_id uuid not null references public.business_accounts(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade, member_role text not null default 'staff' check(member_role in ('owner','admin','manager','staff')),
 is_active boolean not null default true, created_at timestamptz not null default now(), unique(business_account_id,user_id)
);
create table if not exists public.business_locations (
 id uuid primary key default gen_random_uuid(), business_account_id uuid not null references public.business_accounts(id) on delete cascade,
 name text not null, slug text not null unique, description text, address text, city text, state text, postal_code text,
 country text not null default 'India', phone text, timezone text not null default 'Asia/Kolkata',
 booking_enabled boolean not null default true, booking_mode text not null default 'queue' check(booking_mode in ('queue','fixed','request')),
 collects_customer_fee boolean not null default false, customer_fee_paise integer not null default 0 check(customer_fee_paise>=0),
 service_fee_paise integer not null default 0 check(service_fee_paise>=0), opening_time time, closing_time time,
 slot_minutes integer not null default 15 check(slot_minutes between 5 and 720), social_links jsonb not null default '{}'::jsonb,
 custom_fields jsonb not null default '{}'::jsonb, is_active boolean not null default true,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists business_locations_account_idx on public.business_locations(business_account_id,is_active);

create table if not exists public.platform_fee_rules (
 id uuid primary key default gen_random_uuid(), category_id uuid references public.business_categories(id) on delete cascade,
 business_account_id uuid references public.business_accounts(id) on delete cascade, fee_mode text not null check(fee_mode in ('percentage','fixed')),
 percentage_basis_points integer check(percentage_basis_points between 0 and 10000), fixed_fee_paise integer check(fixed_fee_paise>=0),
 is_active boolean not null default true, effective_from timestamptz not null default now(), created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 check((fee_mode='percentage' and percentage_basis_points is not null and fixed_fee_paise is null) or (fee_mode='fixed' and fixed_fee_paise is not null and percentage_basis_points is null))
);
create index if not exists platform_fee_rules_match_idx on public.platform_fee_rules(business_account_id,category_id,is_active,effective_from desc);

create table if not exists public.business_payout_accounts (
 id uuid primary key default gen_random_uuid(), business_account_id uuid not null references public.business_accounts(id) on delete cascade,
 payout_method text not null check(payout_method in ('upi','bank')), upi_vpa text, account_holder_name text,
 bank_account_number text, ifsc_code text, bank_name text,
 verification_status text not null default 'pending' check(verification_status in ('pending','under_review','approved','rejected')),
 submitted_at timestamptz not null default now(), reviewed_by uuid references auth.users(id) on delete set null,
 reviewed_at timestamptz, review_note text, is_primary boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check((payout_method='upi' and upi_vpa is not null and bank_account_number is null and ifsc_code is null) or
 (payout_method='bank' and bank_account_number is not null and ifsc_code is not null and upi_vpa is null))
);
create index if not exists business_payout_accounts_account_idx on public.business_payout_accounts(business_account_id,verification_status);

create table if not exists public.business_wallet_ledger (
 id uuid primary key default gen_random_uuid(), business_account_id uuid not null references public.business_accounts(id) on delete restrict,
 business_location_id uuid references public.business_locations(id) on delete set null, payment_id uuid references public.payments(id) on delete set null,
 entry_type text not null check(entry_type in ('booking_credit','platform_fee','payout_debit','refund_debit','adjustment_credit','adjustment_debit')),
 gross_amount_paise bigint not null default 0, platform_fee_paise bigint not null default 0, net_amount_paise bigint not null default 0,
 currency text not null default 'INR', description text, metadata jsonb not null default '{}'::jsonb, created_at timestamptz not null default now(),
 unique(payment_id,entry_type)
);
create index if not exists business_wallet_ledger_account_idx on public.business_wallet_ledger(business_account_id,created_at desc);

create table if not exists public.business_settlement_requests (
 id uuid primary key default gen_random_uuid(), business_account_id uuid not null references public.business_accounts(id) on delete restrict,
 payout_account_id uuid not null references public.business_payout_accounts(id) on delete restrict, amount_paise bigint not null check(amount_paise>0),
 status text not null default 'requested' check(status in ('requested','approved','processing','paid','failed','rejected')),
 provider text, provider_reference text, failure_reason text, requested_at timestamptz not null default now(), processed_at timestamptz,
 reviewed_by uuid references auth.users(id) on delete set null, reviewed_at timestamptz, metadata jsonb not null default '{}'::jsonb
);
create index if not exists business_settlement_requests_status_idx on public.business_settlement_requests(status,requested_at);

create table if not exists public.platform_notifications (
 id uuid primary key default gen_random_uuid(), recipient_user_id uuid references auth.users(id) on delete cascade,
 recipient_role text not null check(recipient_role in ('admin','business_user','both')),
 business_account_id uuid references public.business_accounts(id) on delete cascade, title text not null, body text not null,
 category text not null default 'system', data jsonb not null default '{}'::jsonb, read_at timestamptz, created_at timestamptz not null default now()
);
create index if not exists platform_notifications_recipient_idx on public.platform_notifications(recipient_user_id,created_at desc);

alter table public.business_categories enable row level security;
alter table public.business_accounts enable row level security;
alter table public.business_members enable row level security;
alter table public.business_locations enable row level security;
alter table public.platform_fee_rules enable row level security;
alter table public.business_payout_accounts enable row level security;
alter table public.business_wallet_ledger enable row level security;
alter table public.business_settlement_requests enable row level security;
alter table public.platform_notifications enable row level security;
grant select on public.business_categories to anon,authenticated;
grant select,insert,update,delete on public.business_accounts,public.business_members,public.business_locations,public.business_payout_accounts to authenticated;
grant select on public.platform_fee_rules,public.business_wallet_ledger,public.business_settlement_requests,public.platform_notifications to authenticated;
grant insert,update on public.platform_notifications to authenticated;

drop policy if exists "active categories are public" on public.business_categories;
create policy "active categories are public" on public.business_categories for select to anon,authenticated using(is_active or (select public.is_vistraro_super_admin()));
drop policy if exists "admin manages categories" on public.business_categories;
create policy "admin manages categories" on public.business_categories for all to authenticated using((select public.is_vistraro_super_admin())) with check((select public.is_vistraro_super_admin()));
drop policy if exists "owners read business accounts" on public.business_accounts;
create policy "owners read business accounts" on public.business_accounts for select to authenticated using(owner_auth_user_id=(select auth.uid()) or exists(select 1 from public.business_members m where m.business_account_id=id and m.user_id=(select auth.uid()) and m.is_active) or (select public.is_vistraro_super_admin()));
drop policy if exists "users create business accounts" on public.business_accounts;
create policy "users create business accounts" on public.business_accounts for insert to authenticated with check(owner_auth_user_id=(select auth.uid()));
drop policy if exists "owners update business accounts" on public.business_accounts;
create policy "owners update business accounts" on public.business_accounts for update to authenticated using(owner_auth_user_id=(select auth.uid()) or (select public.is_vistraro_super_admin())) with check(owner_auth_user_id=(select auth.uid()) or (select public.is_vistraro_super_admin()));
drop policy if exists "admin deletes business accounts" on public.business_accounts;
create policy "admin deletes business accounts" on public.business_accounts for delete to authenticated using((select public.is_vistraro_super_admin()));
drop policy if exists "members read own membership" on public.business_members;
create policy "members read own membership" on public.business_members for select to authenticated using(user_id=(select auth.uid()) or (select public.is_vistraro_super_admin()));
drop policy if exists "business owners manage members" on public.business_members;
create policy "business owners manage members" on public.business_members for all to authenticated using(exists(select 1 from public.business_accounts a where a.id=business_account_id and a.owner_auth_user_id=(select auth.uid())) or (select public.is_vistraro_super_admin())) with check(exists(select 1 from public.business_accounts a where a.id=business_account_id and a.owner_auth_user_id=(select auth.uid())) or (select public.is_vistraro_super_admin()));
drop policy if exists "business owners manage locations" on public.business_locations;
create policy "business owners manage locations" on public.business_locations for all to authenticated using(exists(select 1 from public.business_accounts a where a.id=business_account_id and a.owner_auth_user_id=(select auth.uid())) or (select public.is_vistraro_super_admin())) with check(exists(select 1 from public.business_accounts a where a.id=business_account_id and a.owner_auth_user_id=(select auth.uid())) or (select public.is_vistraro_super_admin()));
drop policy if exists "public reads active locations" on public.business_locations;
create policy "public reads active locations" on public.business_locations for select to anon,authenticated using(is_active and booking_enabled);
drop policy if exists "admin manages fee rules" on public.platform_fee_rules;
create policy "admin manages fee rules" on public.platform_fee_rules for all to authenticated using((select public.is_vistraro_super_admin())) with check((select public.is_vistraro_super_admin()));
drop policy if exists "business owners read own fee rules" on public.platform_fee_rules;
create policy "business owners read own fee rules" on public.platform_fee_rules for select to authenticated using(business_account_id is not null and exists(select 1 from public.business_accounts a where a.id=business_account_id and a.owner_auth_user_id=(select auth.uid())));
drop policy if exists "payout account owner admin access" on public.business_payout_accounts;
create policy "payout account owner admin access" on public.business_payout_accounts for select to authenticated using(exists(select 1 from public.business_accounts a where a.id=business_account_id and a.owner_auth_user_id=(select auth.uid())) or (select public.is_vistraro_super_admin()));
drop policy if exists "payout account owner submit" on public.business_payout_accounts;
create policy "payout account owner submit" on public.business_payout_accounts for insert to authenticated with check(exists(select 1 from public.business_accounts a where a.id=business_account_id and a.owner_auth_user_id=(select auth.uid())));
drop policy if exists "payout account owner update pending" on public.business_payout_accounts;
create policy "payout account owner update pending" on public.business_payout_accounts for update to authenticated using(exists(select 1 from public.business_accounts a where a.id=business_account_id and a.owner_auth_user_id=(select auth.uid())) and verification_status='pending') with check(exists(select 1 from public.business_accounts a where a.id=business_account_id and a.owner_auth_user_id=(select auth.uid())) and verification_status='pending');
drop policy if exists "admin manages payout account verification" on public.business_payout_accounts;
create policy "admin manages payout account verification" on public.business_payout_accounts for update to authenticated using((select public.is_vistraro_super_admin())) with check((select public.is_vistraro_super_admin()));
drop policy if exists "business owners read wallet ledger" on public.business_wallet_ledger;
create policy "business owners read wallet ledger" on public.business_wallet_ledger for select to authenticated using(exists(select 1 from public.business_accounts a where a.id=business_account_id and a.owner_auth_user_id=(select auth.uid())) or (select public.is_vistraro_super_admin()));
drop policy if exists "admin reads settlement requests" on public.business_settlement_requests;
create policy "admin reads settlement requests" on public.business_settlement_requests for select to authenticated using((select public.is_vistraro_super_admin()));
drop policy if exists "business owners read settlement requests" on public.business_settlement_requests;
create policy "business owners read settlement requests" on public.business_settlement_requests for select to authenticated using(exists(select 1 from public.business_accounts a where a.id=business_account_id and a.owner_auth_user_id=(select auth.uid())));
drop policy if exists "business owners create settlement requests" on public.business_settlement_requests;
create policy "business owners create settlement requests" on public.business_settlement_requests for insert to authenticated with check(exists(select 1 from public.business_accounts a where a.id=business_account_id and a.owner_auth_user_id=(select auth.uid())) and status='requested');
drop policy if exists "users read own notifications" on public.platform_notifications;
create policy "users read own notifications" on public.platform_notifications for select to authenticated using(recipient_user_id=(select auth.uid()) or (select public.is_vistraro_super_admin()));
drop policy if exists "users update own notification read state" on public.platform_notifications;
create policy "users update own notification read state" on public.platform_notifications for update to authenticated using(recipient_user_id=(select auth.uid()) or (select public.is_vistraro_super_admin())) with check(recipient_user_id=(select auth.uid()) or (select public.is_vistraro_super_admin()));
