do $$
declare r record;
begin
  for r in
    select table_name from information_schema.tables
    where table_schema='public' and table_type='BASE TABLE' and table_name like 'business%'
  loop
    execute format('revoke all privileges on table public.%I from anon, authenticated',r.table_name);
  end loop;
  for r in
    select p.oid::regprocedure as signature
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and (p.proname like 'business%' or p.proname in
      ('is_business_member','create_public_business_booking','get_public_business_location','get_public_business_booking_status','request_business_settlement'))
  loop
    execute format('revoke execute on function %s from public, anon, authenticated',r.signature);
  end loop;
end $$;

drop policy if exists "business docs read own or admin" on storage.objects;
drop policy if exists "business docs upload own folder" on storage.objects;
