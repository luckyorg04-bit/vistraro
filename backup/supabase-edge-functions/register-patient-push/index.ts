import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 try{
  const {booking_code,subscription}=await req.json();
  if(typeof booking_code!=="string"||!/^VIS-[A-F0-9]{8}$/.test(booking_code)||!subscription?.endpoint||!subscription?.keys?.p256dh||!subscription?.keys?.auth)return json({error:"Invalid booking or push subscription"},400);
  const url=Deno.env.get("SUPABASE_URL")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const db=createClient(url,service,{auth:{persistSession:false}});
  const {data:appointment,error:ae}=await db.from("appointments").select("id,booking_code,status,token_number").eq("booking_code",booking_code).maybeSingle();
  if(ae||!appointment)return json({error:"Booking not found"},404);
  if(appointment.status!=="confirmed"||!appointment.token_number)return json({error:"Turn alerts are available only after the clinic confirms your appointment and assigns a token."},409);
  const {data:payments,error:pe}=await db.from("payments").select("status,metadata").eq("appointment_id",appointment.id);
  if(pe)throw pe;
  const eligible=(payments||[]).some((p:any)=>p.status==="paid"||p.metadata?.free_booking===true);
  if(!eligible)return json({error:"Only verified paid or confirmed free bookings can enable turn alerts."},403);
  const {error}=await db.from("patient_push_subscriptions").upsert({appointment_id:appointment.id,endpoint:subscription.endpoint,p256dh:subscription.keys.p256dh,auth_secret:subscription.keys.auth,user_agent:req.headers.get("user-agent"),active:true},{onConflict:"endpoint"});
  if(error)throw error;
  return json({success:true,token_number:appointment.token_number,message:"Turn alerts enabled for token #"+appointment.token_number+" on this device."});
 }catch(e){return json({error:e instanceof Error?e.message:"Could not register turn alerts"},500)}
});
