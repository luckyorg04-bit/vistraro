-- Queue state is mutated only through the validated SECURITY DEFINER queue RPCs.
drop policy if exists "doctor updates own daily queue" on public.clinic_daily_token_state;
drop policy if exists "doctors manage own token state" on public.clinic_token_state;

create policy "doctors read own token state"
on public.clinic_token_state for select to authenticated
using (exists(
  select 1 from public.doctors d
  where d.id=clinic_token_state.doctor_id
    and d.auth_user_id=(select auth.uid())
    and d.status in ('verified','active')
));

-- Settlement preferences can be edited, but doctors should not delete their audit/KYC record.
drop policy if exists "doctor deletes own settlement preference" on public.doctor_settlement_preferences;
