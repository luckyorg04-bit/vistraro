import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import webpush from "npm:web-push@3.6.7";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 try{
  const url=Deno.env.get("SUPABASE_URL")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,anon=Deno.env.get("SUPABASE_ANON_KEY")!;
  const authHeader=req.headers.get("Authorization")||"";
  const userClient=createClient(url,anon,{global:{headers:{Authorization:authHeader}},auth:{persistSession:false}});
  const {data:{user},error:ue}=await userClient.auth.getUser();
  if(ue||!user)return json({error:"Sign in required"},401);
  const db=createClient(url,service,{auth:{persistSession:false}});
  const {clinic_id,token_number}=await req.json();
  if(typeof clinic_id!=="string"||!Number.isInteger(token_number)||token_number<1)return json({error:"Invalid queue token"},400);
  const {data:doctor}=await db.from("doctors").select("id").eq("auth_user_id",user.id).in("status",["active","verified"]).maybeSingle();
  if(!doctor)return json({error:"Doctor account not authorized"},403);
  const {data:clinic}=await db.from("clinics").select("id,doctor_id,timezone").eq("id",clinic_id).eq("doctor_id",doctor.id).maybeSingle();
  if(!clinic)return json({error:"Clinic not found"},404);
  const serviceDate=new Intl.DateTimeFormat("en-CA",{timeZone:clinic.timezone||"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  const {data:appointment}=await db.from("appointments").select("id,booking_code,patient_name_snapshot,token_number").eq("clinic_id",clinic_id).eq("doctor_id",doctor.id).eq("service_date",serviceDate).eq("token_number",token_number).maybeSingle();
  if(!appointment)return json({error:"Patient token not found"},404);
  const {data:event}=await db.from("queue_call_events").select("id").eq("appointment_id",appointment.id).eq("event_type","patient_called").maybeSingle();
  if(!event)return json({error:"Queue call event missing; refresh the queue and try again."},409);
  const {data:setting}=await db.from("platform_settings").select("setting_value").eq("setting_key","web_push_vapid_private_key").maybeSingle();
  const vapid=setting?.setting_value||{};
  if(!vapid.public_key||!vapid.private_key)return json({error:"Push delivery is not configured"},503);
  webpush.setVapidDetails(vapid.subject||"mailto:support@vistraro.com",vapid.public_key,vapid.private_key);
  const {data:subs,error:se}=await db.from("patient_push_subscriptions").select("id,endpoint,p256dh,auth_secret").eq("appointment_id",appointment.id).eq("active",true);
  if(se)throw se;
  if(!subs?.length){await db.from("queue_call_events").update({notification_status:"no_subscription"}).eq("id",event.id);return json({success:true,sent:0,message:"Patient has not enabled turn alerts."});}
  const {data:paidPayment}=await db.from("payments").select("provider_order_id").eq("appointment_id",appointment.id).eq("status","paid").not("provider_order_id","is",null).limit(1).maybeSingle();
  const statusUrl=paidPayment?.provider_order_id?"/booking/status?order_id="+encodeURIComponent(paidPayment.provider_order_id):"/";
  const payload=JSON.stringify({title:"It's your turn — Vistraro",body:"Token #"+token_number+" is now being served. Please proceed to the doctor's cabin.",url:statusUrl,tag:"vistraro-"+appointment.id});
  let sent=0,failed=0;
  for(const sub of subs){
   try{await webpush.sendNotification({endpoint:sub.endpoint,keys:{p256dh:sub.p256dh,auth:sub.auth_secret}},payload);sent++;}
   catch(err){failed++;const code=(err as any)?.statusCode;if(code===404||code===410)await db.from("patient_push_subscriptions").update({active:false}).eq("id",sub.id);}
  }
  await db.from("queue_call_events").update({notification_status:sent>0?"sent":failed>0?"failed":"no_subscription",notified_at:sent>0?new Date().toISOString():null}).eq("id",event.id);
  return json({success:true,sent,failed});
 }catch(e){return json({error:e instanceof Error?e.message:"Patient alert delivery failed"},500)}
});