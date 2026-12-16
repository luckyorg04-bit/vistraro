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
  const event=JSON.parse(raw), payment=event.data?.payment, order=event.data?.order;
  if(payment?.payment_status!=="SUCCESS") return json({received:true,ignored:true});
  const orderId=String(order?.order_id||""), paymentId=String(payment?.cf_payment_id||"");
  const amount=Number(payment?.payment_amount), currency=String(payment?.payment_currency||order?.order_currency||"");
  if(!orderId||!paymentId||!Number.isFinite(amount)||!currency) return json({error:"Missing payment details"},400);
  const supabase=createClient(url,service,{auth:{persistSession:false}});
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
     await new Promise(resolve=>setTimeout(resolve,125000));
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