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
  const event=JSON.parse(raw),eventType=String(event.type||"");
  // Cashfree vendor settlements are retired. Doctor payouts are processed only
  // through Vistraro Admin's manual UTR/receipt settlement workflow.
  if(eventType.startsWith("VENDOR_SETTLEMENT_")){
   return json({received:true,ignored:true,reason:"Vendor settlements are retired; doctor payouts are manual."});
  }
  const payment=event.data?.payment,order=event.data?.order;
  if(payment?.payment_status!=="SUCCESS") return json({received:true,ignored:true});
  const orderId=String(order?.order_id||""),paymentId=String(payment?.cf_payment_id||"");
  const amount=Number(payment?.payment_amount),currency=String(payment?.payment_currency||order?.order_currency||"");
  if(!orderId||!paymentId||!Number.isFinite(amount)||!currency) return json({error:"Missing payment details"},400);
  const supabase=createClient(url,service,{auth:{persistSession:false}});
  const {data,error}=await supabase.rpc("confirm_cashfree_payment",{p_order_id:orderId,p_payment_id:paymentId,p_amount:amount,p_currency:currency});
  if(error) return json({error:error.message},500);
  return json({received:true,result:data,doctor_settlement:"manual"});
 }catch(e){return json({error:e instanceof Error?e.message:"Webhook processing failed"},500)}
});
