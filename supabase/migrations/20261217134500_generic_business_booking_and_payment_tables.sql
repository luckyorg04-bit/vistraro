create table if not exists public.business_bookings(
 id uuid primary key default gen_random_uuid(),booking_code text not null unique default ('VSB-'||upper(substr(encode(gen_random_bytes(8),'hex'),1,10))),
 business_account_id uuid not null references public.business_accounts(id),business_location_id uuid not null references public.business_locations(id),
 customer_name text not null,customer_phone text not null,starts_at timestamptz not null,token_number integer,
 status text not null default 'pending' check(status in('pending','confirmed','completed','cancelled','no_show')),
 service_fee_paise integer not null default 0,platform_fee_paise integer not null default 0,amount_paise integer not null default 0,
 payment_status text not null default 'pending' check(payment_status in('pending','paid','failed','refunded')),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create index if not exists business_bookings_location_date_idx on public.business_bookings(business_location_id,starts_at);
create table if not exists public.business_payments(
 id uuid primary key default gen_random_uuid(),booking_id uuid not null unique references public.business_bookings(id),
 amount_paise integer not null,status text not null default 'pending' check(status in('pending','paid','failed','refunded')),
 provider text not null default 'cashfree',provider_order_id text unique,provider_payment_id text,metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
alter table public.business_bookings enable row level security;
alter table public.business_payments enable row level security;
revoke all on public.business_bookings,public.business_payments from anon,authenticated;
create policy "business owners read bookings" on public.business_bookings for select to authenticated using(exists(select 1 from public.business_accounts a where a.id=business_account_id and (a.owner_auth_user_id=(select auth.uid()) or exists(select 1 from public.business_members m where m.business_account_id=a.id and m.user_id=(select auth.uid()) and m.is_active))) or (select public.is_vistraro_super_admin()));
create policy "business owners read payments" on public.business_payments for select to authenticated using(exists(select 1 from public.business_bookings b join public.business_accounts a on a.id=b.business_account_id where b.id=booking_id and (a.owner_auth_user_id=(select auth.uid()) or (select public.is_vistraro_super_admin()))));
grant select on public.business_bookings,public.business_payments to authenticated;
create or replace function public.create_public_business_booking(p_slug text,p_customer_name text,p_customer_phone text,p_starts_at timestamptz)
returns table(booking_id uuid,booking_code text,payment_id uuid,amount_paise integer,token_number integer,business_name text,location_name text)
language plpgsql security definer set search_path=''
as $$
declare l public.business_locations%rowtype; a public.business_accounts%rowtype; b_id uuid; p_id uuid; b_code text; token int; fee int; amount int; service int; mode text; bp int; fixedfee int; d date;
begin
 if length(trim(coalesce(p_customer_name,'')))<2 or length(trim(coalesce(p_customer_name,'')))>100 then raise exception 'Enter a valid name'; end if;
 if p_customer_phone !~ '^[6-9][0-9]{9}$' then raise exception 'Enter a valid 10-digit mobile number'; end if;
 if p_starts_at is null or p_starts_at<now()-interval '2 minutes' or p_starts_at>now()+interval '90 days' then raise exception 'Choose a valid booking date'; end if;
 select * into l from public.business_locations where slug=p_slug and is_active and booking_enabled;
 if not found then raise exception 'This booking page is unavailable'; end if;
 select * into a from public.business_accounts where id=l.business_account_id and verification_status='verified' and account_status='active';
 if not found then raise exception 'This business is not yet approved for bookings'; end if;
 service:=case when l.collects_customer_fee then coalesce(l.service_fee_paise,0) else 0 end;
 mode:=case when service>0 then 'percentage' else 'fixed' end;
 select r.percentage_basis_points,r.fixed_fee_paise into bp,fixedfee from public.platform_fee_rules r
 where r.is_active and r.fee_mode=mode and (r.business_account_id=a.id or (r.business_account_id is null and r.category_id=a.category_id) or (r.business_account_id is null and r.category_id is null))
 order by case when r.business_account_id=a.id then 0 when r.category_id=a.category_id then 1 else 2 end,r.effective_from desc,r.created_at desc limit 1;
 fee:=case when mode='percentage' then ceil(service*coalesce(bp,500)/10000.0)::int else coalesce(fixedfee,l.customer_fee_paise,500) end;
 amount:=case when mode='percentage' then service else fee end;
 d:=(p_starts_at at time zone coalesce(l.timezone,'Asia/Kolkata'))::date;
 if l.opening_time is not null and (p_starts_at at time zone coalesce(l.timezone,'Asia/Kolkata'))::time<l.opening_time then raise exception 'Selected time is before opening'; end if;
 if l.closing_time is not null and (p_starts_at at time zone coalesce(l.timezone,'Asia/Kolkata'))::time>=l.closing_time then raise exception 'Selected time is after closing'; end if;
 perform pg_advisory_xact_lock(hashtext(l.id::text||d::text));
 if l.booking_mode='queue' then select coalesce(max(token_number),0)+1 into token from public.business_bookings where business_location_id=l.id and (starts_at at time zone coalesce(l.timezone,'Asia/Kolkata'))::date=d and status<>'cancelled'; else token:=null; if exists(select 1 from public.business_bookings x where x.business_location_id=l.id and x.starts_at=p_starts_at and x.status in('pending','confirmed')) then raise exception 'This appointment time is already booked'; end if; end if;
 insert into public.business_bookings(business_account_id,business_location_id,customer_name,customer_phone,starts_at,token_number,service_fee_paise,platform_fee_paise,amount_paise,status,payment_status)
 values(a.id,l.id,trim(p_customer_name),p_customer_phone,p_starts_at,token,service,fee,amount,'pending','pending') returning id,booking_code into b_id,b_code;
 insert into public.business_payments(booking_id,amount_paise,status,metadata) values(b_id,amount,'pending',jsonb_build_object('fee_mode',mode,'platform_fee_paise',fee,'service_fee_paise',service,'business_account_id',a.id)) returning id into p_id;
 return query select b_id,b_code,p_id,amount,token,a.display_name,l.name;
end $$;
grant execute on function public.create_public_business_booking(text,text,text,timestamptz) to anon,authenticated;
