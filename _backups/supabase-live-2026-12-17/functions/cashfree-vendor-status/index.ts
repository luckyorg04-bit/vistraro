import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 const url=Deno.env.get("SUPABASE_URL"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 const appId=Deno.env.get("CASHFREE_APP_ID"),secret=Deno.env.get("CASHFREE_SECRET_KEY");
 const token=(req.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"");
 if(!url||!service||!appId||!secret)return json({error:"Cashfree payout status is not configured."},503);
 if(!token)return json({error:"Doctor sign-in required."},401);
 try{
  const anon=Deno.env.get("SUPABASE_ANON_KEY")||Deno.env.get("SUPABASE_PUBLISHABLE_KEY")||"";
  if(!anon)return json({error:"Authentication verifier is not configured."},503);
  const userClient=createClient(url,anon,{global:{headers:{Authorization:"Bearer "+token}},auth:{persistSession:false}});
  const {data:{user},error:userError}=await userClient.auth.getUser(token);
  if(userError||!user)return json({error:"Doctor session is invalid."},401);
  const admin=createClient(url,service,{auth:{persistSession:false}});
  const {data:doctor,error}=await admin.from("doctors").select("id,cashfree_vendor_id,cashfree_vendor_status,cashfree_vendor_upi_masked").eq("auth_user_id",user.id).maybeSingle();
  if(error||!doctor)return json({error:"Doctor profile not found."},404);
  if(!doctor.cashfree_vendor_id)return json({status:"not_started"});
  const base=Deno.env.get("CASHFREE_ENV")==="PRODUCTION"?"https://api.cashfree.com/pg":"https://sandbox.cashfree.com/pg";
  const response=await fetch(base+"/easy-split/vendors/"+encodeURIComponent(doctor.cashfree_vendor_id),{headers:{"x-client-id":appId,"x-client-secret":secret,"x-api-version":"2026-01-01"}});
  const result=await response.json();
  if(!response.ok)return json({error:result.message||"Cashfree vendor status lookup failed."},502);
  const raw=String(result.status||"").toUpperCase();
  const status=raw==="ACTIVE"?"active":raw==="BLOCKED"||raw==="DELETED"?"blocked":["ACTION_REQUIRED","BANK_VALIDATION_FAILED","BENE_CREATION_FAILED"].includes(raw)?"failed":"pending";
  await admin.from("doctors").update({cashfree_vendor_status:status,cashfree_vendor_updated_at:new Date().toISOString()}).eq("id",doctor.id);
  return json({status,vendor_id:doctor.cashfree_vendor_id,upi_masked:doctor.cashfree_vendor_upi_masked||null,cashfree_status:raw});
 }catch(e){return json({error:e instanceof Error?e.message:"Payout status check failed."},500)}
});