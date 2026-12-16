"use client";
import {useEffect,useState} from "react";

type Status={payment_status:string;amount_paise:number;booking_code:string|null;appointment_status:string|null;token_number:number|null;starts_at:string|null;patient_name:string|null;clinic_name:string|null};
const url=process.env.NEXT_PUBLIC_SUPABASE_URL||"",key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY||"";
export default function BookingStatusPage(){
 const [order,setOrder]=useState("");
 const [data,setData]=useState<Status|null>(null),[error,setError]=useState(""),[loading,setLoading]=useState(true);
 useEffect(()=>{setOrder(new URLSearchParams(window.location.search).get("order_id")||"")},[]);
 useEffect(()=>{if(!order)return;let active=true;const load=async()=>{try{const r=await fetch(url+"/functions/v1/booking-status",{method:"POST",headers:{"Content-Type":"application/json",apikey:key,Authorization:"Bearer "+key},body:JSON.stringify({order_id:order})});const j=await r.json();if(!r.ok)throw new Error(j.error||"Unable to verify booking");if(active){setData(j);setError("");setLoading(false)}}catch(e){if(active){setError(e instanceof Error?e.message:"Status unavailable");setLoading(false)}}};load();const t=setInterval(()=>{if(!data||(data.payment_status!=="failed"&&!(data.payment_status==="paid"&&data.appointment_status==="confirmed")))load()},3000);return()=>{active=false;clearInterval(t)}},[order,data?.payment_status,data?.appointment_status]);
 const paid=data?.payment_status==="paid"&&data?.appointment_status==="confirmed";\n const paymentReceived=data?.payment_status==="paid";
 return <main style={{minHeight:"100vh",background:"#071018",color:"#e9fbf7",display:"grid",placeItems:"center",padding:20,fontFamily:"Arial,sans-serif"}}><section style={{width:"min(100%,520px)",background:"#101f2a",border:"1px solid #21434a",borderRadius:18,padding:28}}>
 <div style={{color:"#00e5b0",fontWeight:900,letterSpacing:2}}>VISTRARO • BOOKING STATUS</div>
 <h1 style={{fontSize:25,margin:"18px 0 8px"}}>{paid?"Appointment confirmed":data?.payment_status==="failed"?"Payment failed":paymentReceived?"Payment received — confirming appointment":"Verifying your payment"}</h1>
 <p style={{color:"#91a9ac",lineHeight:1.6,fontSize:13}}>{paid?"Your payment is verified and your clinic token is assigned.":data?.payment_status==="failed"?"No confirmed booking was created. If money was debited, contact the clinic with your payment reference.":paymentReceived?"Cashfree has confirmed your payment. The appointment record is being finalized; this page will refresh automatically.":"Please keep this page open. Your payment is being verified securely with Cashfree; token is assigned only after server verification."}</p>
 {loading&&!data&&<p style={{color:"#00e5b0"}}>Checking payment…</p>}
 {error&&<p style={{color:"#ffc3c8"}}>{error}</p>}
 {data&&<div style={{background:"#08151d",borderRadius:12,padding:16,marginTop:18}}>
  <p style={{margin:"5px 0",color:"#9bb2b5"}}>Clinic <b style={{float:"right",color:"#e9fbf7"}}>{data.clinic_name||"—"}</b></p>
  <p style={{margin:"12px 0",color:"#9bb2b5"}}>Patient <b style={{float:"right",color:"#e9fbf7"}}>{data.patient_name||"—"}</b></p>
  <p style={{margin:"12px 0",color:"#9bb2b5"}}>Booking ID <b style={{float:"right",color:"#e9fbf7"}}>{data.booking_code||"Pending"}</b></p>
  <p style={{margin:"12px 0",color:"#9bb2b5"}}>Payment <b style={{float:"right",color:data.payment_status==="paid"?"#00e5b0":"#f3c66c"}}>{data.payment_status.toUpperCase()}</b></p>
  <p style={{margin:"12px 0",color:"#9bb2b5"}}>Token <b style={{float:"right",color:"#00e5b0",fontSize:22}}>{data.token_number?"#"+data.token_number:paymentReceived?"Finalizing…":"Assigned after payment"}</b></p>
  <p style={{margin:"12px 0 0",color:"#9bb2b5"}}>Appointment <b style={{float:"right",color:"#e9fbf7"}}>{data.starts_at?new Date(data.starts_at).toLocaleString("en-IN"):"—"}</b></p>
 </div>}
 <p style={{color:"#66858a",fontSize:10,marginTop:20}}>Do not make another payment while this page is verifying. For help, share your booking ID with the clinic.</p>
 </section></main>
}