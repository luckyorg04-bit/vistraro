import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 const url=Deno.env.get("SUPABASE_URL"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 const appId=Deno.env.get("CASHFREE_APP_ID"),secret=Deno.env.get("CASHFREE_SECRET_KEY");
 if(!url||!service||!appId||!secret)return json({error:"Cashfree vendor onboarding is not configured."},503);
 const token=(req.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"");
 if(!token)return json({error:"Doctor sign-in required."},401);
 try{
  const anon=Deno.env.get("SUPABASE_ANON_KEY")||Deno.env.get("SUPABASE_PUBLISHABLE_KEY")||"";
  if(!anon)return json({error:"Authentication verifier is not configured."},503);
  const userClient=createClient(url,anon,{global:{headers:{Authorization:"Bearer "+token}},auth:{persistSession:false}});
  const {data:{user},error:userError}=await userClient.auth.getUser(token);
  if(userError||!user)return json({error:"Doctor session is invalid. Please sign in again."},401);
  const body=await req.json(),vpa=String(body.upi_vpa||"").trim(),pan=String(body.pan||"").trim().toUpperCase(),schedule=Number(body.schedule_option||1);
  if(!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan))return json({error:"Enter a valid PAN number."},400);
  if(!/^[A-Za-z0-9._-]{1,50}@[A-Za-z0-9.-]{2,50}$/.test(vpa))return json({error:"Enter a valid UPI ID."},400);
  if(![1,2,5,8,9,14,17].includes(schedule))return json({error:"Unsupported settlement schedule."},400);
  const admin=createClient(url,service,{auth:{persistSession:false}});
  const {data:doctor,error:doctorError}=await admin.from("doctors").select("id,full_name,email,phone,status,cashfree_vendor_id,cashfree_vendor_status,cashfree_vendor_upi_masked").eq("auth_user_id",user.id).maybeSingle();
  if(doctorError||!doctor)return json({error:"Doctor profile not found."},404);
  if(!["active","verified"].includes(doctor.status))return json({error:"Doctor profile must be verified before payout onboarding."},403);
  if(doctor.cashfree_vendor_id&&doctor.cashfree_vendor_status==="active")return json({ok:true,vendor_id:doctor.cashfree_vendor_id,status:"active",message:"Payout account is already active."});
  const phone=String(doctor.phone||user.phone||"").replace(/\D/g,""),email=String(doctor.email||user.email||"").trim().toLowerCase();
  if(phone.length<8||phone.length>12||!email.includes("@"))return json({error:"Add a valid mobile number and email to your doctor profile first."},400);
  const cleanName=String(doctor.full_name||"Doctor").replace(/[^A-Za-z0-9 .\/&-]/g," ").replace(/\s+/g," ").trim().slice(0,100)||"Doctor";
  const vendorId=doctor.cashfree_vendor_id||("VIS_DOC_"+doctor.id.replaceAll("-","").slice(0,24).toUpperCase());
  const base=Deno.env.get("CASHFREE_ENV")==="PRODUCTION"?"https://api.cashfree.com/pg":"https://sandbox.cashfree.com/pg";
  if(doctor.cashfree_vendor_id&&doctor.cashfree_vendor_status==="pending"){
   const existing=await fetch(base+"/easy-split/vendors/"+encodeURIComponent(vendorId),{headers:{"x-client-id":appId,"x-client-secret":secret,"x-api-version":"2026-01-01"}});
   if(existing.ok){
    const existingBody=await existing.json(),rawStatus=String(existingBody.status||"").toUpperCase();
    const mapped=rawStatus==="ACTIVE"?"active":rawStatus==="BLOCKED"||rawStatus==="DELETED"?"blocked":"pending";
    await admin.from("doctors").update({cashfree_vendor_status:mapped,cashfree_vendor_updated_at:new Date().toISOString()}).eq("id",doctor.id);
    return json({ok:true,vendor_id:vendorId,status:mapped,upi_masked:doctor.cashfree_vendor_upi_masked||null,message:mapped==="active"?"Payout account verified and ready.":"Cashfree is still verifying this payout account."});
   }
  }
  const response=await fetch(base+"/easy-split/vendors",{method:"POST",headers:{"Content-Type":"application/json","x-client-id":appId,"x-client-secret":secret,"x-api-version":"2026-01-01","x-idempotency-key":crypto.randomUUID()},body:JSON.stringify({vendor_id:vendorId,status:"ACTIVE",name:cleanName,email,phone:Number(phone),verify_account:false,dashboard_access:false,schedule_option:schedule,upi:{vpa,account_holder:cleanName},kyc_details:{account_type:"INDIVIDUAL",business_type:"Professional Services",pan}})});
  const result=await response.json();
  if(!response.ok){await admin.from("doctors").update({cashfree_vendor_status:"failed",cashfree_vendor_updated_at:new Date().toISOString()}).eq("id",doctor.id);return json({error:result.message||result.error||"Cashfree could not onboard this payout account.",details:result},502);}
  const vendorStatus=String(result.status||"pending").toLowerCase()==="active"?"active":"pending";
  const masked=vpa.replace(/^(.).+(@.+)$/,"$1••••$2");
  const {error:updateError}=await admin.from("doctors").update({cashfree_vendor_id:vendorId,cashfree_vendor_status:vendorStatus,cashfree_vendor_upi_masked:masked,cashfree_vendor_schedule_id:schedule,cashfree_vendor_updated_at:new Date().toISOString()}).eq("id",doctor.id);
  if(updateError)return json({error:"Vendor created but Vistraro could not save its status. Contact support.",vendor_id:vendorId},500);
  return json({ok:true,vendor_id:vendorId,status:vendorStatus,upi_masked:masked,schedule_option:schedule,message:vendorStatus==="active"?"Payout account verified and ready.":"Payout account submitted. Cashfree verification is pending."});
 }catch(e){return json({error:e instanceof Error?e.message:"Vendor onboarding failed."},500)}
});