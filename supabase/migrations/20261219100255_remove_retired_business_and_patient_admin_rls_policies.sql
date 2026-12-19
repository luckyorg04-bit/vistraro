do $$
declare r record; p record;
begin
  for r in
    select table_name from information_schema.tables
    where table_schema='public' and table_type='BASE TABLE' and table_name like 'business_%'
  loop
    for p in select policyname from pg_policies where schemaname='public' and tablename=r.table_name
    loop
      execute format('drop policy if exists %I on public.%I',p.policyname,r.table_name);
    end loop;
    execute format('revoke all privileges on table public.%I from anon, authenticated',r.table_name);
  end loop;
end $$;

drop policy if exists "business owners read own fee rules" on public.platform_fee_rules;
revoke all privileges on table public.patients from anon, authenticated;
drop policy if exists "super admin manages patients" on public.patients;
revoke all privileges on table public.settlement_batches from anon, authenticated;
drop policy if exists "doctor reads own settlements" on public.settlement_batches;
