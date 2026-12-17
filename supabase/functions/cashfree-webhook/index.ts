declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void };
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json"}});
Deno.serve(async(req:Request)=>{
 if(req.method!=="POST") return json({error:"Method not allowed"},405);
 const hookSecret=Deno.env.get("CASHFREE_WEBHOOK_SECRET")||Deno.env.get("CASHFREE_SECRET_KEY");
 const url=Deno.env.get("SUPABASE_URL"), service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!hookSecret||!url||!service) return json({error:"Webhook not configured"},503);
 const raw=await req.text(), timestamp=req.headers.get("x-webhook-timestamp")||"", signature=req.headers.get("x-webhook-signature")||"";
 if(!timestamp||!signature) return json({error:"Missing signature"},400);
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(hookSecret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const digest=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(timestamp+raw));
 const expected=btoa(String.fromCharCode(...new Uint8Array(digest)));
 if(expected!==signature) return json({error:"Invalid webhook signature"},401);
 try{
  const event=JSON.parse(raw), eventType=String(event.type||"");
  const supabase=createClient(url,service,{auth:{persistSession:false}});
  if(eventType.startsWith("VENDOR_SETTLEMENT_")){
   const settlement=event.data?.settlement||{},vendorId=String(settlement.vendor_id||""),settlementId=String(settlement.settlement_id||"");
   const rawStatus=String(settlement.status||"").toUpperCase();
   const status=eventType.endsWith("_SUCCESS")||rawStatus==="SUCCESS"?"success":eventType.endsWith("_FAILED")||rawStatus==="FAILED"?"failed":eventType.endsWith("_REVERSED")||rawStatus==="REVERSED"?"reversed":"initiated";
   if(!vendorId||!settlementId)return json({error:"Missing vendor settlement identifiers"},400);
   const from=settlement.payment_from?String(settlement.payment_from):null,till=settlement.payment_till?String(settlement.payment_till):null;
   const settledOn=settlement.settled_on&&String(settlement.settled_on)!=="null"?String(settlement.settled_on):null;
   const safeEvent={type:eventType,event_time:event.event_time||null,data:{settlement:{settlement_id:settlementId,vendor_id:vendorId,status:rawStatus,utr:settlement.utr||null,settlement_amount:settlement.settlement_amount??null,vendor_transaction_amount:settlement.vendor_transaction_amount??null,payment_from:from,payment_till:till,settled_on:settledOn,account_mode:settlement.account_mode||null,settled_orders_count:settlement.settled_orders_count??null}}};
   const {error:settlementError}=await supabase.from("cashfree_vendor_settlements").upsert({
    settlement_id:settlementId,vendor_id:vendorId,status,
    settlement_amount_paise:Math.round(Number(settlement.settlement_amount||0)*100),
    vendor_transaction_amount_paise:Math.round(Number(settlement.vendor_transaction_amount||0)*100),
    utr:settlement.utr?String(settlement.utr):null,payment_from:from,payment_till:till,
    settled_on:settledOn,event_time:event.event_time||new Date().toISOString(),raw_event:safeEvent,updated_at:new Date().toISOString()
   },{onConflict:"settlement_id"});
   if(settlementError)return json({error:settlementError.message},500);
   if(from&&till&&status!=="initiated"){
    const start=new Date(from+"T00:00:00.000Z").toISOString(),end=new Date(till+"T23:59:59.999Z").toISOString();
    const {error:paymentUpdateError}=await supabase.from("payments").update({split_status:status==="success"?"settled":status})
     .eq("status","paid").eq("split_status","requested").filter("metadata->>cashfree_vendor_id","eq",vendorId).gte("paid_at",start).lte("paid_at",end);
    if(paymentUpdateError)return json({error:paymentUpdateError.message},500);
   }
   return json({received:true,settlement_status:status,settlement_id:settlementId,vendor_id:vendorId});
  }
  const payment=event.data?.payment,order=event.data?.order;
  if(payment?.payment_status!=="SUCCESS") return json({received:true,ignored:true});
  const orderId=String(order?.order_id||""), paymentId=String(payment?.cf_payment_id||"");
  const amount=Number(payment?.payment_amount), currency=String(payment?.payment_currency||order?.order_currency||"");
  if(!orderId||!paymentId||!Number.isFinite(amount)||!currency) return json({error:"Missing payment details"},400);
  const {data:businessPay}=await supabase.from("business_payments").select("id,booking_id,amount_paise,status,metadata").eq("provider_order_id",orderId).maybeSingle();
  if(businessPay){
   if(currency!=="INR"||Math.round(amount*100)!==businessPay.amount_paise)return json({error:"Business payment amount mismatch"},400);
   const {data:booking}=await supabase.from("business_bookings").select("id,business_account_id,business_location_id,platform_fee_paise,customer_name,booking_code").eq("id",businessPay.booking_id).single();
   if(!booking)return json({error:"Business booking not found"},404);
   if(businessPay.status!=="paid"){
    const {error:updateError}=await supabase.from("business_payments").update({status:"paid",provider_payment_id:paymentId,updated_at:new Date().toISOString()}).eq("id",businessPay.id).neq("status","paid");
    if(updateError)return json({error:updateError.message},500);
    await supabase.from("business_bookings").update({status:"confirmed",payment_status:"paid",updated_at:new Date().toISOString()}).eq("id",booking.id);
    const net=Math.max(0,businessPay.amount_paise-booking.platform_fee_paise);
    const {error:ledgerError}=await supabase.from("business_wallet_ledger").insert({business_account_id:booking.business_account_id,business_location_id:booking.business_location_id,payment_id:businessPay.id,entry_type:"booking_credit",gross_amount_paise:businessPay.amount_paise,platform_fee_paise:booking.platform_fee_paise,net_amount_paise:net,description:"Paid booking "+booking.booking_code,metadata:{provider:"cashfree",provider_order_id:orderId,provider_payment_id:paymentId}});
    if(ledgerError&& !String(ledgerError.message).includes("duplicate"))return json({error:ledgerError.message},500);
    const {data:owner}=await supabase.from("business_accounts").select("owner_auth_user_id,display_name").eq("id",booking.business_account_id).single();
    if(owner?.owner_auth_user_id)await supabase.from("platform_notifications").insert({recipient_user_id:owner.owner_auth_user_id,recipient_role:"business_user",business_account_id:booking.business_account_id,title:"New paid booking",body:"Payment received for booking "+booking.booking_code+". Your wallet has been updated.",category:"booking_payment",data:{booking_id:booking.id,booking_code:booking.booking_code}});
   }
   return json({received:true,business_booking:true,booking_code:booking.booking_code});
  }
  const {data,error}=await supabase.rpc("confirm_cashfree_payment",{p_order_id:orderId,p_payment_id:paymentId,p_amount:amount,p_currency:currency});
  if(error) return json({error:error.message},500);
  const {data:row,error:readError}=await supabase.from("payments").select("id,status,metadata,split_status").eq("provider_order_id",orderId).maybeSingle();
  if(readError||!row)return json({received:true,result:data,split_status:"lookup_pending"});
  const meta=(row.metadata&&typeof row.metadata==="object"?row.metadata:{}) as Record<string,unknown>;
  const vendorId=String(meta.cashfree_vendor_id||"");
  const vendorAmount=Number(meta.split_vendor_amount_paise||0);
  if(row.status==="paid"&&meta.payment_collection_mode==="split"&&vendorId&&vendorAmount>0&&row.split_status==="pending"){
   const splitRef=crypto.randomUUID();
   const {data:claimed,error:claimError}=await supabase.from("payments").update({split_status:"processing",split_reference:splitRef,split_attempted_at:new Date().toISOString()}).eq("id",row.id).eq("split_status","pending").select("id").maybeSingle();
   if(!claimError&&claimed){
    EdgeRuntime.waitUntil((async()=>{
     // Cashfree calls this endpoint only after payment success. Submit the split
     // immediately; the configured Easy Split settlement schedule controls payout timing.
     const base=Deno.env.get("CASHFREE_ENV")==="PRODUCTION"?"https://api.cashfree.com/pg":"https://sandbox.cashfree.com/pg";
     try{
      const splitResponse=await fetch(base+"/easy-split/orders/"+encodeURIComponent(orderId)+"/split",{method:"POST",headers:{"Content-Type":"application/json","x-client-id":Deno.env.get("CASHFREE_APP_ID")||"","x-client-secret":Deno.env.get("CASHFREE_SECRET_KEY")||"","x-api-version":"2026-01-01","x-idempotency-key":splitRef},body:JSON.stringify({split:[{vendor_id:vendorId,amount:vendorAmount/100}]})});
      const splitBody=await splitResponse.json();
      if(!splitResponse.ok)throw new Error(String(splitBody.message||splitBody.error||"Cashfree split request failed"));
      await supabase.from("payments").update({split_status:"requested",split_error:null,metadata:{...meta,cashfree_split_response:splitBody}}).eq("id",row.id).eq("split_status","processing");
     }catch(splitError){
      await supabase.from("payments").update({split_status:"failed",split_error:splitError instanceof Error?splitError.message:"Split request failed"}).eq("id",row.id).eq("split_status","processing");
     }
    })());
   }
  }
  return json({received:true,result:data,split_queued:row.split_status==="pending"});
 }catch(e){return json({error:e instanceof Error?e.message:"Webhook processing failed"},500)}
});