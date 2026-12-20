import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
const localDate=(date:Date,tz:string)=>new Intl.DateTimeFormat("en-CA",{timeZone:tz,year:"numeric",month:"2-digit",day:"2-digit"}).format(date);
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 const url=Deno.env.get("SUPABASE_URL"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 const appId=Deno.env.get("CASHFREE_APP_ID"),secret=Deno.env.get("CASHFREE_SECRET_KEY");
 const base=(Deno.env.get("PUBLIC_APP_URL")||"https://pleasant-forestgreen-toad-77.hostingersite.com").replace(/\/$/,"");
 const paymentMode=Deno.env.get("CASHFREE_ENV")==="PRODUCTION"?"production":"sandbox";
  const env=paymentMode==="production"?"https://api.cashfree.com/pg":"https://sandbox.cashfree.com/pg";
 if(!url||!service)return json({error:"Booking service is not configured."},503);
 try{
  const body=await req.json(),slug=String(body.slug||""),name=String(body.patient_name||"").trim();
  const phone=String(body.patient_phone||"").replace(/\D/g,""),starts=String(body.starts_at||"");
  if(!slug||!name||!/^([6-9][0-9]{9})$/.test(phone)||!starts)return json({error:"Enter patient name, valid mobile number and appointment time."},400);
  const startsAt=new Date(starts);if(Number.isNaN(startsAt.getTime()))return json({error:"Invalid appointment date"},400);
  const supabase=createClient(url,service,{auth:{persistSession:false}});
  const {data:clinicRows,error:clinicError}=await supabase.rpc("get_public_clinic",{p_slug:slug});
  if(clinicError||!clinicRows?.length)return json({error:"Clinic booking is unavailable"},404);
  const clinic=clinicRows[0],tz=clinic.timezone||"Asia/Kolkata";
  const expectedAmount=Number(clinic.consultation_fee_paise||0)+Number(clinic.booking_fee_paise||0);
  if(expectedAmount>0&&(!appId||!secret))return json({error:"Payment service is not configured. Contact the clinic."},503);
  // Vistraro uses platform collection and manual doctor settlements only.
  if(clinic.booking_mode==="queue" && localDate(startsAt,tz)===localDate(new Date(),tz)){
   const {data:queueRows}=await supabase.rpc("get_public_queue",{p_slug:slug});
   if(queueRows?.length&&!queueRows[0].is_accepting)return json({error:"Clinic has paused today's live queue. Choose a future appointment date."},409);
  }
  const {data:booking,error:bookingError}=await supabase.rpc("create_public_booking",{p_slug:slug,p_patient_name:name,p_patient_phone:phone,p_starts_at:startsAt.toISOString(),p_patient_note:body.patient_note?String(body.patient_note).slice(0,500):null});
  if(bookingError||!booking?.length)return json({error:bookingError?.message||"Could not create booking"},400);
  const b=booking[0];
  if(Number(b.amount_paise)<=0){
   const freeOrderId="FREE"+crypto.randomUUID().replaceAll("-","").slice(0,24).toUpperCase();
   const {data:freePayment,error:freePaymentError}=await supabase.from("payments").select("metadata").eq("id",b.payment_id).single();
   if(freePaymentError)return json({error:"Could not prepare the free booking"},500);
   const previous=freePayment?.metadata&&typeof freePayment.metadata==="object"?freePayment.metadata:{};
   const {error:saveFreeError}=await supabase.from("payments").update({provider_order_id:freeOrderId,provider_order_status:"NO_PAYMENT_REQUIRED",split_status:"not_required",split_vendor_amount_paise:0,split_platform_amount_paise:0,metadata:{...previous,payment_collection_mode:"platform",free_booking:true}}).eq("id",b.payment_id);
   if(saveFreeError)return json({error:"Could not confirm the free booking"},500);
   const {data:confirmed,error:confirmError}=await supabase.rpc("confirm_cashfree_payment",{p_order_id:freeOrderId,p_payment_id:"NO_PAYMENT_REQUIRED",p_amount:0,p_currency:"INR"});
   if(confirmError)return json({error:"Free booking confirmation failed"},500);
   return json({free_booking:true,order_id:freeOrderId,booking_code:b.booking_code,token_number:confirmed?.token_number??null,amount_paise:0});
  }
  if(!appId||!secret){await supabase.from("payments").update({status:"failed",provider_order_status:"PAYMENT_SERVICE_NOT_CONFIGURED"}).eq("id",b.payment_id);return json({error:"Payment service is not configured. Contact the clinic."},503);}
  const orderId="VIS"+crypto.randomUUID().replaceAll("-","").slice(0,24).toUpperCase();
  const payload={order_id:orderId,order_amount:Number(b.amount_paise)/100,order_currency:"INR",
   customer_details:{customer_id:String(b.payment_id),customer_name:name,customer_phone:phone},
   order_meta:{return_url:base+"/booking/status?order_id="+orderId}};
  const response=await fetch(env+"/orders",{method:"POST",headers:{"Content-Type":"application/json","x-client-id":appId,"x-client-secret":secret,"x-api-version":Deno.env.get("CASHFREE_API_VERSION")||"2025-01-01"},body:JSON.stringify(payload)});
  const data=await response.json();
  if(!response.ok||!data.payment_session_id){
   await supabase.from("payments").update({status:"failed",provider_order_status:"ORDER_CREATE_FAILED",metadata:{cashfree_error:data}}).eq("id",b.payment_id);
   return json({error:"Payment order could not be created",details:data.message||data.type||"Cashfree error"},502);
  }
  const {data:paymentRow,error:paymentReadError}=await supabase.from("payments").select("metadata").eq("id",b.payment_id).single();
  if(paymentReadError)return json({error:"Could not load payment metadata"},500);
  const previousMetadata=paymentRow?.metadata&&typeof paymentRow.metadata==="object"?paymentRow.metadata:{};
  // The booking RPC applies the global platform fee. Derive the platform remainder
  // from the actual Cashfree order total instead of the clinic-level legacy fee field.
  const splitVendorAmount=0;
  const splitPlatformAmount=Number(b.amount_paise);
  const {error:updateError}=await supabase.from("payments").update({provider_order_id:orderId,provider_order_status:"ACTIVE",split_status:"not_required",split_vendor_amount_paise:splitVendorAmount,split_platform_amount_paise:splitPlatformAmount,metadata:{...previousMetadata,cashfree_order:data,payment_collection_mode:"platform",split_vendor_amount_paise:splitVendorAmount,split_platform_amount_paise:splitPlatformAmount}}).eq("id",b.payment_id);
  if(updateError)return json({error:"Could not save payment order"},500);
  return json({order_id:orderId,payment_session_id:data.payment_session_id,payment_mode:paymentMode,amount:Number(b.amount_paise)/100,currency:"INR",booking_code:b.booking_code});
 }catch(e){return json({error:e instanceof Error?e.message:"Unexpected payment error"},500)}
});