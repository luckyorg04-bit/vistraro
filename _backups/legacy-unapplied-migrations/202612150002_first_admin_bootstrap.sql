-- First authenticated user becomes the only initial super admin. Function closes permanently after first use.
create or replace function public.bootstrap_vistraro_super_admin() returns boolean
language plpgsql security definer set search_path=''
as $$
declare current_user_id uuid := auth.uid();
begin
 if current_user_id is null then raise exception 'Authentication required'; end if;
 perform pg_advisory_xact_lock(hashtext('vistraro-first-super-admin'));
 if exists(select 1 from public.admin_users) then raise exception 'Initial super admin has already been configured'; end if;
 insert into public.admin_users(user_id,role) values(current_user_id,'super_admin');
 return true;
end;
$$;
revoke all on function public.bootstrap_vistraro_super_admin() from public,anon;
grant execute on function public.bootstrap_vistraro_super_admin() to authenticated;
