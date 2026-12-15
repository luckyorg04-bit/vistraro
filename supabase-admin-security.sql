-- Run after supabase-schema-draft.sql in the Supabase SQL editor.
-- This SECURITY DEFINER function checks the trusted admin allowlist without exposing the table.
create or replace function public.is_vistraro_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admin_users
    where user_id = auth.uid() and role = 'super_admin'
  );
$$;

revoke all on function public.is_vistraro_super_admin() from public;
grant execute on function public.is_vistraro_super_admin() to authenticated;

-- IMPORTANT:
-- Create the first auth user through Supabase Auth, then insert that user's UUID:
-- insert into public.admin_users(user_id, role) values ('YOUR_AUTH_USER_UUID', 'super_admin');
-- Keep service-role credentials server-only. Review and add explicit RLS policies
-- for operational data before enabling any write operations.
