import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
const cashfreeBase=()=>Deno.env.get("CASHFREE_ENV")==="PRODUCTION"?"https://api.cashfree.com/pg":"https://sandbox.cashfree.com/pg";
async function verifyCashfreeOrder(orderId:string,supabase:any){
 const appId=Deno.env.get("CASHFREE_APP_ID"),secret=Deno.env.get("CASHFREE_SECRET_KEY");
 if(!appId||!secret)return;
 const headers={"x-client-id":appId,"x-client-secret":secret,"x-api-version":Deno.env.get("CASHFREE_API_VERSION")||"2025-01-01"};
 const base=cashfreeBase();
 const orderResponse=await fetch(base+"/orders/"+encodeURIComponent(orderId),{headers});
 if(!orderResponse.ok)return;
 const order=await orderResponse.json();
 if(String(order.order_status||"").toUpperCase()!=="PAID")return;
 const paymentsResponse=await fetch(base+"/orders/"+encodeURIComponent(orderId)+"/payments",{headers});
 if(!paymentsResponse.ok)return;
 const payments=await paymentsResponse.json();
 const successful=Array.isArray(payments)?payments.find((p:any)=>String(p.payment_status||"").toUpperCase()==="SUCCESS"):null;
 if(!successful)return;
 const amount=Number(successful.payment_amount??order.order_amount);
 const currency=String(successful.payment_currency??order.order_currency??"");
 const paymentId=String(successful.cf_payment_id||"");
 if(!paymentId||!Number.isFinite(amount)||currency!=="INR")return;
 await supabase.rpc("confirm_cashfree_payment",{p_order_id:orderId,p_payment_id:paymentId,p_amount:amount,p_currency:currency});
}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 const url=Deno.env.get("SUPABASE_URL"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!service)return json({error:"Booking status service unavailable"},503);
 try{
  const {order_id}=await req.json();
  if(typeof order_id!=="string"||!/^(VIS|FREE)[A-F0-9]{24}$/.test(order_id))return json({error:"Invalid booking reference"},400);
  const supabase=createClient(url,service,{auth:{persistSession:false}});
  const initial=await supabase.from("payments").select("status,amount_paise,metadata,split_status,split_vendor_amount_paise,split_platform_amount_paise,appointments(booking_code,status,token_number,starts_at,patient_name_snapshot,clinic_id,service_date,clinics(name,slot_minutes,timezone))").eq("provider_order_id",order_id).maybeSingle();
  if(initial.error||!initial.data)return json({error:"Booking not found"},404);
  let data=initial.data;
  // Webhooks remain the primary confirmation path. On the return page, independently
  // verify a PAID order with Cashfree so delayed/missed webhooks do not leave patients waiting.
  if(data.status!=="paid"&&!order_id.startsWith("FREE")){
   try{await verifyCashfreeOrder(order_id,supabase)}catch(e){console.error("Cashfree return verification failed",e)}
   const refreshed=await supabase.from("payments").select("status,amount_paise,metadata,split_status,split_vendor_amount_paise,split_platform_amount_paise,appointments(booking_code,status,token_number,starts_at,patient_name_snapshot,clinic_id,service_date,clinics(name,slot_minutes,timezone))").eq("provider_order_id",order_id).maybeSingle();
   if(!refreshed.error&&refreshed.data)data=refreshed.data;
  }
  const a=Array.isArray(data.appointments)?data.appointments[0]:data.appointments;
  const c=a?.clinics?(Array.isArray(a.clinics)?a.clinics[0]:a.clinics):null;
  let patients_ahead=0,estimated_wait_minutes=0,current_token=0;
  if(a?.clinic_id&&a?.service_date&&Number.isInteger(a?.token_number)){
   const queue=await supabase.from("clinic_daily_token_state").select("current_token").eq("clinic_id",a.clinic_id).eq("service_date",a.service_date).maybeSingle();
   current_token=Number(queue.data?.current_token??0);
   if(a.token_number>current_token){
    const ahead=await supabase.from("appointments").select("id",{count:"exact",head:true}).eq("clinic_id",a.clinic_id).eq("service_date",a.service_date).eq("status","confirmed").gt("token_number",current_token).lt("token_number",a.token_number);
    patients_ahead=Number(ahead.count??Math.max(0,a.token_number-current_token-1));
   }
   estimated_wait_minutes=patients_ahead*Math.max(5,Number(c?.slot_minutes??15));
  }
  return json({payment_status:data.status,free_booking:data.metadata?.free_booking===true,amount_paise:data.amount_paise,split_status:data.split_status||"not_required",split_vendor_amount_paise:data.split_vendor_amount_paise||0,split_platform_amount_paise:data.split_platform_amount_paise||0,booking_code:a?.booking_code||null,appointment_status:a?.status||null,token_number:a?.token_number??null,starts_at:a?.starts_at||null,patient_name:a?.patient_name_snapshot||null,clinic_name:c?.name||null,patients_ahead,estimated_wait_minutes,current_token});
 }catch(e){return json({error:e instanceof Error?e.message:"Status lookup failed"},500)}
});
