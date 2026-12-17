create or replace function public.get_public_business_location(p_slug text)
returns table(location_id uuid,business_account_id uuid,business_name text,category_name text,location_name text,description text,address text,city text,country text,timezone text,booking_mode text,collects_customer_fee boolean,service_fee_paise integer,social_links jsonb)
language sql stable security definer set search_path=''
as $$
 select l.id,a.id,a.display_name,c.name,l.name,l.description,l.address,l.city,l.country,l.timezone,l.booking_mode,l.collects_customer_fee,l.service_fee_paise,
 coalesce(nullif(a.social_links,'{}'::jsonb),'{}'::jsonb)||coalesce(nullif(l.social_links,'{}'::jsonb),'{}'::jsonb)
 from public.business_locations l join public.business_accounts a on a.id=l.business_account_id
 left join public.business_categories c on c.id=a.category_id
 where l.slug=p_slug and l.is_active and l.booking_enabled and a.verification_status='verified' and a.account_status='active' limit 1
$$;
grant execute on function public.get_public_business_location(text) to anon,authenticated;
