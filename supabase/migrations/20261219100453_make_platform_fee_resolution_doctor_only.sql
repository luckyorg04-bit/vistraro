create or replace function public.resolve_platform_fee(p_doctor_id uuid,p_consultation_fee_paise integer,p_fallback_fixed_fee_paise integer)
returns integer language plpgsql stable security definer set search_path to ''
as $function$
declare v_mode text; v_percent integer; v_fixed integer;
begin
  v_mode := case when coalesce(p_consultation_fee_paise,0)>0 then 'percentage' else 'fixed' end;
  select r.percentage_basis_points,r.fixed_fee_paise into v_percent,v_fixed
  from public.platform_fee_rules r
  where r.is_active and r.fee_mode=v_mode and r.doctor_id=p_doctor_id
  order by r.effective_from desc,r.created_at desc limit 1;
  if found then
    if v_mode='percentage' then return ceil(coalesce(p_consultation_fee_paise,0)*coalesce(v_percent,0)/10000.0)::integer; end if;
    return coalesce(v_fixed,0);
  end if;
  if v_mode='percentage' then return ceil(coalesce(p_consultation_fee_paise,0)*500/10000.0)::integer; end if;
  return coalesce(p_fallback_fixed_fee_paise,500);
end;
$function$;
