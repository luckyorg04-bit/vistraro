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
 select * into a from public.business_accounts where id=l.business_account_id and verification_status='approved' and account_status='active';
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
create or replace function public.get_public_business_location(p_slug text)
returns table(location_id uuid,business_account_id uuid,business_name text,category_name text,location_name text,description text,address text,city text,country text,timezone text,booking_mode text,collects_customer_fee boolean,service_fee_paise integer,social_links jsonb)
language sql stable security definer set search_path=''
as $$
 select l.id,a.id,a.display_name,c.name,l.name,l.description,l.address,l.city,l.country,l.timezone,l.booking_mode,l.collects_customer_fee,l.service_fee_paise,
 coalesce(nullif(a.social_links,'{}'::jsonb),'{}'::jsonb)||coalesce(nullif(l.social_links,'{}'::jsonb),'{}'::jsonb)
 from public.business_locations l join public.business_accounts a on a.id=l.business_account_id
 left join public.business_categories c on c.id=a.category_id
 where l.slug=p_slug and l.is_active and l.booking_enabled and a.verification_status='approved' and a.account_status='active' limit 1
$$;
grant execute on function public.get_public_business_location(text) to anon,authenticated;
drop policy if exists "public read active business locations" on public.business_locations;
create policy "public read active business locations" on public.business_locations for select to anon,authenticated using(is_active=true and booking_enabled=true and exists(select 1 from public.business_accounts a where a.id=business_account_id and a.verification_status='approved' and a.account_status='active'));
create or replace function public.request_business_settlement(p_payout_account_id uuid)
returns table(request_id uuid,amount_paise bigint)
language plpgsql security definer set search_path=''
as $$
declare uid uuid; acct uuid; available bigint; payout public.business_payout_accounts%rowtype; req uuid;
begin
 uid:=auth.uid();if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'Sign in with a permanent account';end if;
 select id into acct from public.business_accounts where owner_auth_user_id=uid and verification_status='approved' and account_status='active' order by created_at limit 1;
 if acct is null then raise exception 'Your business profile must be approved before settlement';end if;
 select * into payout from public.business_payout_accounts where id=p_payout_account_id and business_account_id=acct and verification_status='approved' and is_primary limit 1;
 if not found then raise exception 'Select an approved payout account';end if;
 perform pg_advisory_xact_lock(hashtext(acct::text));
 select coalesce((select sum(net_amount_paise) from public.business_wallet_ledger where business_account_id=acct),0)
 -coalesce((select sum(amount_paise) from public.business_settlement_requests where business_account_id=acct and status in('requested','approved','processing','paid')),0)
 into available;
 if available<=0 then raise exception 'No available wallet balance for settlement';end if;
 insert into public.business_settlement_requests(business_account_id,payout_account_id,amount_paise,status,provider,metadata)
 values(acct,payout.id,available,'requested','cashfree',jsonb_build_object('requested_by',uid,'payout_method',payout.payout_method)) returning id into req;
 return query select req,available;
end $$;
grant execute on function public.request_business_settlement(uuid) to authenticated;