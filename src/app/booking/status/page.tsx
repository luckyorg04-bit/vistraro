"use client";
import {useEffect,useState} from "react";

type Status={payment_status:string;free_booking?:boolean;amount_paise:number;booking_code:string|null;appointment_status:string|null;token_number:number|null;starts_at:string|null;patient_name:string|null;clinic_name:string|null;patients_ahead?:number;estimated_wait_minutes?:number;current_token?:number};
const url=process.env.NEXT_PUBLIC_SUPABASE_URL||"";
const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY||"";
const vapidPublicKey=process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY||"BO0fXo8ycwUcVxmMg2a8uM97yULE-wf8fTHXHWBH9_6D4e4xi9BRxOIJDYho0lv8SDAAP-0PORUpq4GA-s8C6IM";
function decodeKey(value:string){const pad="=".repeat((4-value.length%4)%4);const raw=atob((value+pad).replace(/-/g,"+").replace(/_/g,"/"));return Uint8Array.from(raw,c=>c.charCodeAt(0));}
export default function BookingStatusPage(){
 const [order,setOrder]=useState("");
 const [data,setData]=useState<Status|null>(null),[error,setError]=useState(""),[loading,setLoading]=useState(true);
 const [alertState,setAlertState]=useState(""),[alertBusy,setAlertBusy]=useState(false);
 useEffect(()=>{setOrder(new URLSearchParams(window.location.search).get("order_id")||"")},[]);
 useEffect(()=>{if(!order)return;let active=true;const load=async()=>{try{const r=await fetch(url+"/functions/v1/booking-status",{method:"POST",headers:{"Content-Type":"application/json",apikey:key,Authorization:"Bearer "+key},body:JSON.stringify({order_id:order})});const j=await r.json();if(!r.ok)throw new Error(j.error||"Unable to verify booking");if(active){setData(j);setError("");setLoading(false)}}catch(e){if(active){setError(e instanceof Error?e.message:"Status unavailable");setLoading(false)}}};void load();const t=window.setInterval(()=>{void load()},5000);return()=>{active=false;window.clearInterval(t)}},[order]);
 async function enableAlerts(){
  if(!data?.booking_code||!data?.token_number||data.appointment_status!=="confirmed"||!(data.payment_status==="paid"||data.free_booking===true)){setAlertState("Your confirmed clinic token is not ready yet. Keep this page open; alerts can be enabled after the token is assigned.");return;}
  if(!("serviceWorker" in navigator)||!("PushManager" in window)||!("Notification" in window)){setAlertState("This browser does not support web push alerts. Open this booking page in Chrome on Android.");return;}
  setAlertBusy(true);setAlertState("");
  try{
   if(Notification.permission==="denied")throw new Error("Notifications are blocked for this site. Open phone Settings → Apps → Chrome → Notifications, allow notifications, then return and tap Enable turn alerts.");
   const permission=Notification.permission==="granted"?"granted":await Notification.requestPermission();
   if(permission!=="granted")throw new Error("Allow notifications in your browser settings to receive your turn alert.");
   const registration=await navigator.serviceWorker.register("/service-worker.js",{scope:"/"});
   await navigator.serviceWorker.ready;
   let subscription=await registration.pushManager.getSubscription();
   if(!subscription)subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:decodeKey(vapidPublicKey)});
   const response=await fetch(url+"/functions/v1/register-patient-push",{method:"POST",headers:{"Content-Type":"application/json",apikey:key,Authorization:"Bearer "+key},body:JSON.stringify({booking_code:data.booking_code,subscription})});
   const result=await response.json();
   if(!response.ok)throw new Error(result.error||"Could not enable turn alerts.");
   setAlertState("Turn alerts enabled for token #"+data.token_number+" on this device. Keep Chrome and site notifications allowed.");
  }catch(e){setAlertState(e instanceof Error?e.message:"Unable to enable alerts.");}
  finally{setAlertBusy(false);}
 }
 const paid=data?.payment_status==="paid"&&data?.appointment_status==="confirmed";
 const free=data?.free_booking===true;
 const paymentReceived=data?.payment_status==="paid";
 return <main style={{minHeight:"100vh",background:"#071018",color:"#e9fbf7",display:"grid",placeItems:"center",padding:20,fontFamily:"Arial,sans-serif"}}><section style={{width:"min(100%,520px)",background:"#101f2a",border:"1px solid #21434a",borderRadius:18,padding:28}}>
 <div style={{color:"#00e5b0",fontWeight:900,letterSpacing:2}}>VISTRARO • BOOKING STATUS</div>
 <h1 style={{fontSize:25,margin:"18px 0 8px"}}>{paid?(free?"Free appointment confirmed":"Appointment confirmed"):data?.payment_status==="failed"?"Payment failed":paymentReceived?"Payment received — confirming appointment":"Verifying your payment"}</h1>
 <p style={{color:"#91a9ac",lineHeight:1.6,fontSize:13}}>{paid?(free?"No payment was required. Your appointment is confirmed and your clinic token is assigned.":"Your payment is verified and your clinic token is assigned."):data?.payment_status==="failed"?"No confirmed booking was created. If money was debited, contact the clinic with your payment reference.":paymentReceived?"Cashfree has confirmed your payment. The appointment record is being finalized; this page will refresh automatically.":"Please keep this page open. Your payment is being verified securely with Cashfree; token is assigned only after server verification."}</p>
 {loading&&!data&&<p style={{color:"#00e5b0"}}>Checking payment…</p>}
 {error&&<p style={{color:"#ffc3c8"}}>{error}</p>}
 {data&&<div style={{background:"#08151d",borderRadius:12,padding:16,marginTop:18}}>
  <p style={{margin:"5px 0",color:"#9bb2b5"}}>Clinic <b style={{float:"right",color:"#e9fbf7"}}>{data.clinic_name||"—"}</b></p>
  <p style={{margin:"12px 0",color:"#9bb2b5"}}>Patient <b style={{float:"right",color:"#e9fbf7"}}>{data.patient_name||"—"}</b></p>
  <p style={{margin:"12px 0",color:"#9bb2b5"}}>Booking ID <b style={{float:"right",color:"#e9fbf7"}}>{data.booking_code||"Pending"}</b></p>
  <p style={{margin:"12px 0",color:"#9bb2b5"}}>Payment <b style={{float:"right",color:data.payment_status==="paid"?"#00e5b0":"#f3c66c"}}>{free?"FREE":(data.payment_status||"pending").toUpperCase()}</b></p>
  <p style={{margin:"12px 0",color:"#9bb2b5"}}>Token <b style={{float:"right",color:"#00e5b0",fontSize:22}}>{data.token_number?"#"+data.token_number:paymentReceived?"Finalizing…":"Assigned after payment"}</b></p>
  <p style={{margin:"12px 0 0",color:"#9bb2b5"}}>Appointment <b style={{float:"right",color:"#e9fbf7"}}>{data.starts_at?new Date(data.starts_at).toLocaleString("en-IN"):"—"}</b></p>
  {data.token_number&&data.appointment_status==="confirmed"&&<div style={{marginTop:14,padding:12,borderRadius:10,background:"#102b30",border:"1px solid #1c5557"}}><b style={{color:"#00e5b0",fontSize:13}}>Estimated waiting time</b><div style={{fontSize:23,fontWeight:800,marginTop:5,color:"#e9fbf7"}}>{data.estimated_wait_minutes===0?"You may be next":"About "+(data.estimated_wait_minutes??0)+" minutes"}</div><p style={{fontSize:11,color:"#91a9ac",margin:"5px 0 0"}}>Approximate estimate based on the live queue and clinic slot duration. Actual time can vary.</p></div>}
 </div>}
 {data&&data.appointment_status==="confirmed"&&!!data.token_number&&(paymentReceived||free)&&<div style={{marginTop:18}}><button onClick={()=>void enableAlerts()} disabled={alertBusy} style={{width:"100%",border:0,borderRadius:10,padding:"14px 16px",background:"#00e5b0",color:"#062019",fontWeight:800,fontSize:14,cursor:"pointer"}}>{alertBusy?"Enabling alerts…":"Enable patient turn alerts"}</button><p style={{color:"#91a9ac",fontSize:12,lineHeight:1.5}}>Allow notification permission to receive an alert when the doctor calls token #{data.token_number}. On Android, use Chrome and keep site notifications enabled. Sound and vibration depend on phone notification settings.</p>{alertState&&<p role="status" style={{color:"#00e5b0",fontSize:12}}>{alertState}</p>}</div>}
 <p style={{color:"#66858a",fontSize:10,marginTop:20}}>For help, share your booking ID with the clinic. Do not make another payment while a paid booking is being verified.</p>
 </section></main>
}