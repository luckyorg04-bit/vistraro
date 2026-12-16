import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
const MAX_DOC_BYTES=2*1024*1024;
const allowedTypes=new Set(["application/pdf","image/jpeg","image/png"]);
const mapStatus=(raw:string)=>raw==="ACTIVE"?"active":raw==="BLOCKED"||raw==="DELETED"?"blocked":["ACTION_REQUIRED","BANK_VALIDATION_FAILED","BENE_CREATION_FAILED"].includes(raw)?"failed":"pending";
async function uploadVendorDoc(base:string,appId:string,secret:string,vendorId:string,docType:string,file:File){
 const form=new FormData();form.append("doc_type",docType);form.append("file",file,file.name);
 const response=await fetch(base+"/easy-split/vendor-docs/"+encodeURIComponent(vendorId),{method:"POST",headers:{"x-client-id":appId,"x-client-secret":secret,"x-api-version":"2026-01-01","x-idempotency-key":crypto.randomUUID()},body:form});
 const result=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(String(result.message||result.error||("Cashfree rejected "+docType+" document.")));
 return {doc_type:docType,status:String(result.status||"SUBMITTED")};
}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 const url=Deno.env.get("SUPABASE_URL"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 const appId=Deno.env.get("CASHFREE_APP_ID"),secret=Deno.env.get("CASHFREE_SECRET_KEY");
 if(!url||!service||!appId||!secret)return json({error:"Cashfree vendor onboarding is not configured."},503);
 const token=(req.headers.get("Authorization")||"").replace(/^Bearer\\s+/i,"");
 if(!token)return json({error:"Doctor sign-in required."},401);
 try{
  const anon=Deno.env.get("SUPABASE_ANON_KEY")||Deno.env.get("SUPABASE_PUBLISHABLE_KEY")||"";
  if(!anon)return json({error:"Authentication verifier is not configured."},503);
  const userClient=createClient(url,anon,{global:{headers:{Authorization:"Bearer "+token}},auth:{persistSession:false}});
  const {data:{user},error:userError}=await userClient.auth.getUser(token);
  if(userError||!user)return json({error:"Doctor session is invalid. Please sign in again."},401);
  const form=await req.formData();
  const vpa=String(form.get("upi_vpa")||"").trim(),pan=String(form.get("pan")||"").trim().toUpperCase();
  const schedule=Number(form.get("schedule_option")||1),proofType=String(form.get("address_proof_type")||"");
  const panFile=form.get("pan_document"),frontFile=form.get("address_document_front"),backFile=form.get("address_document_back");
  if(!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan))return json({error:"Enter a valid PAN number."},400);
  if(!/^[A-Za-z0-9._-]{1,50}@[A-Za-z0-9.-]{2,50}$/.test(vpa))return json({error:"Enter a valid UPI ID."},400);
  if(![1,2,5,8,9,14,17].includes(schedule))return json({error:"Unsupported settlement schedule."},400);
  if(!(panFile instanceof File))return json({error:"Upload a clear PAN card image or PDF."},400);
  if(!(frontFile instanceof File))return json({error:"Upload the front/primary side of your address proof."},400);
  const proofMap:Record<string,string[]>={AADHAAR:["UIDAI_FRONT","UIDAI_BACK"],DL:["DL"],PASSPORT:["PASSPORT_FRONT","PASSPORT_BACK"],VOTER_ID:["VOTER_ID"]};
  const docTypes=proofMap[proofType];
  if(!docTypes)return json({error:"Choose a valid address proof type."},400);
  if(docTypes.length===2&&!(backFile instanceof File))return json({error:"Upload both sides of this address proof."},400);
  const docs:[string,File][]=[["PAN",panFile],[docTypes[0],frontFile]];
  if(docTypes.length===2)docs.push([docTypes[1],backFile as File]);
  for(const [kind,file] of docs){
   if(file.size<1||file.size>MAX_DOC_BYTES)return json({error:kind+" document must be smaller than 2 MB."},400);
   if(!allowedTypes.has(file.type))return json({error:kind+" must be a PDF, JPG or PNG file."},400);
  }
  const admin=createClient(url,service,{auth:{persistSession:false}});
  const {data:doctor,error:doctorError}=await admin.from("doctors").select("id,full_name,email,phone,status,cashfree_vendor_id,cashfree_vendor_status,cashfree_vendor_upi_masked").eq("auth_user_id",user.id).maybeSingle();
  if(doctorError||!doctor)return json({error:"Doctor profile not found."},404);
  if(!["active","verified"].includes(doctor.status))return json({error:"Doctor profile must be verified before payout onboarding."},403);
  const phone=String(doctor.phone||user.phone||"").replace(/\\D/g,""),email=String(doctor.email||user.email||"").trim().toLowerCase();
  if(phone.length<8||phone.length>12||!email.includes("@"))return json({error:"Add a valid mobile number and email to your doctor profile first."},400);
  const cleanName=String(doctor.full_name||"Doctor").replace(/[^A-Za-z0-9 .\\/-&]/g," ").replace(/\\s+/g," ").trim().slice(0,100)||"Doctor";
  const vendorId=doctor.cashfree_vendor_id||("VIS_DOC_"+doctor.id.replaceAll("-","").slice(0,24).toUpperCase());
  const base=Deno.env.get("CASHFREE_ENV")==="PRODUCTION"?"https://api.cashfree.com/pg":"https://sandbox.cashfree.com/pg";
  let vendorExists=false,rawStatus="";
  if(doctor.cashfree_vendor_id){
   const existing=await fetch(base+"/easy-split/vendors/"+encodeURIComponent(vendorId),{headers:{"x-client-id":appId,"x-client-secret":secret,"x-api-version":"2026-01-01"}});
   if(existing.ok){
    const existingBody=await existing.json();vendorExists=true;rawStatus=String(existingBody.status||"").toUpperCase();
    if(rawStatus==="ACTIVE"){
     await admin.from("doctors").update({cashfree_vendor_status:"active",cashfree_vendor_updated_at:new Date().toISOString()}).eq("id",doctor.id);
     return json({ok:true,vendor_id:vendorId,status:"active",upi_masked:doctor.cashfree_vendor_upi_masked||null,message:"Cashfree has already activated this payout account."});
    }
   }else if(existing.status!==404){
    const err=await existing.json().catch(()=>({}));
    return json({error:err.message||"Could not verify the existing Cashfree vendor. Try again."},502);
   }
  }
  if(!vendorExists){
   const response=await fetch(base+"/easy-split/vendors",{method:"POST",headers:{"Content-Type":"application/json","x-client-id":appId,"x-client-secret":secret,"x-api-version":"2026-01-01","x-idempotency-key":crypto.randomUUID()},body:JSON.stringify({vendor_id:vendorId,status:"ACTIVE",name:cleanName,email,phone,verify_account:false,dashboard_access:false,schedule_option:schedule,upi:{vpa,account_holder:cleanName},kyc_details:{account_type:"Individual",business_type:"Professional Services",pan}})});
   const result=await response.json().catch(()=>({}));
   if(!response.ok)return json({error:result.message||result.error||"Cashfree could not create this payout account."},502);
   rawStatus=String(result.status||"").toUpperCase();
  }
  const mapped=mapStatus(rawStatus);
  const masked=vpa.replace(/^(.).+(@.+)$/,"$1••••$2");
  const {error:updateError}=await admin.from("doctors").update({cashfree_vendor_id:vendorId,cashfree_vendor_status:mapped,cashfree_vendor_upi_masked:masked,cashfree_vendor_schedule_id:schedule,cashfree_vendor_updated_at:new Date().toISOString()}).eq("id",doctor.id);
  if(updateError)return json({error:"Cashfree vendor was created but Vistraro could not save its status. Contact support.",vendor_id:vendorId},500);
  const uploaded=[];
  for(const [docType,file] of docs)uploaded.push(await uploadVendorDoc(base,appId,secret,vendorId,docType,file));
  const refreshed=await fetch(base+"/easy-split/vendors/"+encodeURIComponent(vendorId),{headers:{"x-client-id":appId,"x-client-secret":secret,"x-api-version":"2026-01-01"}});
  if(refreshed.ok){
   const current=await refreshed.json(),latest=mapStatus(String(current.status||rawStatus).toUpperCase());
   await admin.from("doctors").update({cashfree_vendor_status:latest,cashfree_vendor_updated_at:new Date().toISOString()}).eq("id",doctor.id);
   return json({ok:true,vendor_id:vendorId,status:latest,upi_masked:masked,schedule_option:schedule,documents:uploaded,message:latest==="active"?"Payout account verified and ready.":"KYC documents submitted to Cashfree. Vendor activation is pending Cashfree review."});
  }
  return json({ok:true,vendor_id:vendorId,status:mapped,upi_masked:masked,schedule_option:schedule,documents:uploaded,message:"KYC documents submitted. Cashfree vendor verification is pending."});
 }catch(e){return json({error:e instanceof Error?e.message:"Vendor onboarding failed."},500)}
});