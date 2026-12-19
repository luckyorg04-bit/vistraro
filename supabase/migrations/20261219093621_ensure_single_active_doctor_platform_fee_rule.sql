create or replace function public.admin_set_doctor_fee(p_doctor_id uuid, p_fee_mode text, p_fee_value numeric)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_consultation_fee integer;
  v_rule_id uuid;
  v_value_paise integer;
begin
  if auth.uid() is null or public.is_vistraro_super_admin() is not true then raise exception 'Super Admin access required'; end if;
  if p_fee_mode not in ('percentage','fixed') or p_fee_value is null or p_fee_value < 0 then raise exception 'Invalid doctor platform fee'; end if;
  if (p_fee_mode='percentage' and (p_fee_value>100 or p_fee_value*100<>trunc(p_fee_value*100))) or (p_fee_mode='fixed' and (p_fee_value>10000 or p_fee_value*100<>trunc(p_fee_value*100))) then raise exception 'Fee value is outside the allowed range'; end if;
  select coalesce(consultation_fee_paise,0) into v_consultation_fee from public.doctors where id=p_doctor_id for update;
  if not found then raise exception 'Doctor not found'; end if;
  if (v_consultation_fee>0 and p_fee_mode<>'percentage') or (v_consultation_fee<=0 and p_fee_mode<>'fixed') then raise exception 'Fee type does not match this doctor''s consultation fee setup'; end if;
  v_value_paise := round(p_fee_value*100)::integer;
  -- A doctor must have exactly one active fee rule, including when consultation fee mode changes.
  update public.platform_fee_rules set is_active=false where doctor_id=p_doctor_id and is_active=true;
  insert into public.platform_fee_rules(doctor_id,category_id,business_account_id,fee_mode,is_active,effective_from,created_by,percentage_basis_points,fixed_fee_paise)
  values(p_doctor_id,null,null,p_fee_mode,true,now(),auth.uid(),case when p_fee_mode='percentage' then v_value_paise else null end,case when p_fee_mode='fixed' then v_value_paise else null end)
  returning id into v_rule_id;
  return jsonb_build_object('id',v_rule_id,'doctor_id',p_doctor_id,'fee_mode',p_fee_mode,'fee_value',p_fee_value,'is_active',true);
end;
$function$;
