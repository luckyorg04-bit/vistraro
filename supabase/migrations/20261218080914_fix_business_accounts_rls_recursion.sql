-- Break the circular RLS dependency between business_accounts and business_members.
-- The helper is SECURITY DEFINER and bypasses RLS only for this narrowly scoped membership existence check.
create or replace function public.is_business_member(p_business_account_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
set row_security = off
as $function$
  select exists (
    select 1
    from public.business_members bm
    where bm.business_account_id = p_business_account_id
      and bm.user_id = (select auth.uid())
      and bm.is_active = true
  );
$function$;

revoke all on function public.is_business_member(uuid) from public;
grant execute on function public.is_business_member(uuid) to authenticated;

drop policy if exists "owners read business accounts" on public.business_accounts;

create policy "owners and members read business accounts"
on public.business_accounts
for select
to authenticated
using (
  coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  and (
    owner_auth_user_id = (select auth.uid())
    or public.is_business_member(id)
    or (select public.is_vistraro_super_admin())
  )
);
