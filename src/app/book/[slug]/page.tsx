"use client";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "@/lib/supabase-config";

type Clinic = { clinic_id:string; clinic_name:string; doctor_id:string; doctor_name:string; specialty:string|null; city:string|null; address:string|null; consultation_fee_paise:number; booking_fee_paise:number; opening_time:string|null; closing_time:string|null; slot_minutes:number; timezone:string; consultation_mode:string; profile_image_url:string|null; booking_mode:"queue"|"fixed" };
type Queue = { current_token:number; last_token:number; estimated_wait_minutes:number; is_accepting:boolean };
declare global { interface Window { Cashfree?: (options:{mode:"sandbox"|"production"})=>{checkout:(options:{paymentSessionId:string;redirectTarget:"_self"|"_blank"})=>Promise<unknown>} } }

const url=SUPABASE_URL;
const key=SUPABASE_PUBLISHABLE_KEY;
const money=(paise:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",minimumFractionDigits:0,maximumFractionDigits:2}).format((paise||0)/100);
const today=()=>{const d=new Date();d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,16)};\nconst clinicDate=(offset=0,tz="Asia/Kolkata")=>{const parts=new Intl.DateTimeFormat("en-CA",{timeZone:tz,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());const y=Number(parts.find(p=>p.type==="year")?.value),m=Number(parts.find(p=>p.type==="month")?.value),d=Number(parts.find(p=>p.type==="day")?.value);return new Date(Date.UTC(y,m-1,d+offset)).toISOString().slice(0,10)};

export default function ClinicBookingPage(){
 const params=useParams<{slug:string}>(); const slug=params.slug;
 const [clinic,setClinic]=useState<Clinic|null>(null); const [queue,setQueue]=useState<Queue|null>(null);
 const [name,setName]=useState(""); const [phone,setPhone]=useState(""); const [date,setDate]=useState(today().slice(0,10)); const [queueDateChoice,setQueueDateChoice]=useState<"today"|"tomorrow">("today"); const [slots,setSlots]=useState<string[]>([]); const [selectedSlot,setSelectedSlot]=useState(""); const [loadingSlots,setLoadingSlots]=useState(false); const [note,setNote]=useState("");
 const [busy,setBusy]=useState(false); const [error,setError]=useState(""); const [info,setInfo]=useState("");
 const [sdkReady,setSdkReady]=useState(false);
 const total=useMemo(()=>clinic?(clinic.consultation_fee_paise||0)+(clinic.booking_fee_paise||0):0,[clinic]);
 useEffect(()=>{if(!url||!key){setError("Booking configuration is missing. Please contact the clinic.");return}
  let alive=true;
  const load=async()=>{
   try{
    const [a,b]=await Promise.all([
     fetch(url+"/rest/v1/rpc/get_public_clinic",{method:"POST",headers:{"Content-Type":"application/json",apikey:key,Authorization:"Bearer "+key},body:JSON.stringify({p_slug:slug})}),
     fetch(url+"/rest/v1/rpc/get_public_queue",{method:"POST",headers:{"Content-Type":"application/json",apikey:key,Authorization:"Bearer "+key},body:JSON.stringify({p_slug:slug})})
    ]);
    if(!a.ok)throw new Error("Could not load clinic details");
    const rows=await a.json(); if(!rows?.length)throw new Error("This clinic QR link is invalid or bookings are currently closed.");
    if(alive)setClinic(rows[0]);
    if(b.ok){const q=await b.json();if(alive&&q?.length)setQueue(q[0])}
   }catch(e){if(alive)setError(e instanceof Error?e.message:"Unable to load clinic")}
  };
  load();const timer=setInterval(load,12000);return()=>{alive=false;clearInterval(timer)};
 },[slug]);
 useEffect(()=>{if(!clinic||clinic.booking_mode!=="fixed"||!date)return;let alive=true;setLoadingSlots(true);setSlots([]);setSelectedSlot("");fetch(url+"/rest/v1/rpc/get_public_slots",{method:"POST",headers:{"Content-Type":"application/json",apikey:key,Authorization:"Bearer "+key},body:JSON.stringify({p_slug:slug,p_date:date})}).then(async r=>{if(!r.ok)throw new Error("Could not load available slots");return r.json()}).then(rows=>{if(alive){const values=(rows??[]).map((x:any)=>x.slot_at as string);setSlots(values);if(values.length===1)setSelectedSlot(values[0])}}).catch(e=>{if(alive)setError(e instanceof Error?e.message:"Unable to load slots")}).finally(()=>{if(alive)setLoadingSlots(false)});return()=>{alive=false}},[clinic?.booking_mode,slug,date]);
 useEffect(()=>{const s=document.createElement("script");s.src="https://sdk.cashfree.com/js/v3/cashfree.js";s.async=true;s.onload=()=>setSdkReady(true);s.onerror=()=>setError("Payment checkout could not load. Check your internet connection.");document.head.appendChild(s);return()=>{s.remove()}},[]);
 async function book(){
  setError("");setInfo("");if(!name.trim()||name.trim().length<2){setError("Enter patient full name.");return}if(!/^[6-9][0-9]{9}$/.test(phone.replace(/\D/g,""))){setError("Enter a valid 10-digit mobile number.");return}if(!clinic){setError("Clinic details are not ready.");return}
  if(clinic.booking_mode==="queue"&&queueDateChoice==="today"&&!queue?.is_accepting){setError("The live queue is paused by the doctor.");return}
  let startsAt="";if(clinic.booking_mode==="fixed"){if(!selectedSlot){setError("Select one of the available appointment slots.");return}startsAt=selectedSlot}else{const queueDate=clinicDate(queueDateChoice==="today"?0:1,clinic.timezone||"Asia/Kolkata");startsAt=new Date(queueDate+"T12:00:00Z").toISOString();}
  setBusy(true);try{const response=await fetch(url+"/functions/v1/cashfree-create-order",{method:"POST",headers:{"Content-Type":"application/json",apikey:key,Authorization:"Bearer "+key},body:JSON.stringify({slug,patient_name:name.trim(),patient_phone:phone.replace(/\D/g,""),starts_at:startsAt,patient_note:note.trim()})});const data=await response.json();if(!response.ok)throw new Error(data.error||"Unable to start payment");if(!window.Cashfree)throw new Error("Payment checkout is not ready. Refresh and try again.");if(typeof data.payment_session_id!=="string"||!data.payment_session_id.trim())throw new Error("Cashfree did not return a valid payment session. No payment has been started.");if(data.payment_mode!=="sandbox"&&data.payment_mode!=="production")throw new Error("Payment environment is missing. Refresh and try again.");const cf=window.Cashfree({mode:data.payment_mode});await cf.checkout({paymentSessionId:data.payment_session_id.trim(),redirectTarget:"_self"})}catch(e){setError(e instanceof Error?e.message:"Booking failed");setBusy(false)}
 }

 return <main className="booking-root">
  <style>{`
  *{box-sizing:border-box}.booking-root{min-height:100vh;padding:28px 16px 50px;background:linear-gradient(180deg,#eef7ff 0,#f7fbff 48%,#fff 100%);color:#172b3a;font-family:Arial,sans-serif}.booking-wrap{max-width:560px;margin:auto}.booking-brand{font-weight:900;letter-spacing:2px;color:#00e5b0;font-size:15px}.booking-card{background:linear-gradient(145deg,#101f2a,#0b151f);border:1px solid #21434a;border-radius:18px;padding:22px;margin-top:17px;box-shadow:0 22px 70px #0005}.booking-kicker{font-size:10px;letter-spacing:2px;color:#62a99c;font-weight:700}.booking-title{font-size:25px;margin:9px 0 5px}.booking-muted{color:#91a9ac;font-size:13px;line-height:1.5}.booking-queue{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:18px}.booking-queue div{padding:14px;background:#09151e;border:1px solid #1c3d43;border-radius:12px}.booking-queue b{display:block;color:#00e5b0;font-size:26px;margin-top:5px}.booking-label{display:block;font-size:11px;color:#a8c1c0;margin:15px 0 7px}.booking-input{width:100%;height:47px;border:1px solid #29464b;border-radius:9px;background:#07131c;color:#f0fffb;padding:0 12px;font-size:14px;outline:none}.booking-input:focus{border-color:#00d6a3}.booking-button{width:100%;height:50px;border:0;border-radius:10px;background:linear-gradient(90deg,#00a982,#00e5b0);color:#03140f;font-weight:900;letter-spacing:.5px;margin-top:18px;cursor:pointer}.booking-button:disabled{opacity:.55;cursor:not-allowed}.booking-total{display:flex;justify-content:space-between;padding-top:15px;margin-top:15px;border-top:1px solid #244047;font-size:13px}.booking-error{padding:12px;background:#3a171d;border:1px solid #71333b;border-radius:9px;color:#ffc3c8;font-size:12px;margin-top:14px}.booking-info{padding:12px;background:#0d3029;border:1px solid #1d6652;border-radius:9px;color:#a7ffe1;font-size:12px;margin-top:14px}.booking-mode{padding:14px;background:#f5faff;border:1px solid #dce8f1;border-radius:12px;margin-top:14px}.booking-mode-actions,.booking-slots{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}.booking-mode-actions button,.booking-slots button{border:1px solid #d5e1ea;background:#fff;color:#405a70;border-radius:9px;padding:10px 12px;font-size:12px;font-weight:700}.booking-mode-actions button.active,.booking-slots button.active{background:#e8f6f4;border-color:#087f8c;color:#087f8c}.booking-foot{text-align:center;color:#66858a;font-size:10px;margin-top:18px}.booking-pill{display:inline-block;border-radius:30px;padding:6px 10px;background:#10362e;color:#83f5d0;font-size:10px;font-weight:700;margin-top:10px}
  .booking-root{background:linear-gradient(180deg,#edf7ff,#fff)!important;color:#172b3a!important}.booking-wrap{max-width:620px}.booking-brand{display:flex;align-items:center;gap:10px;color:#102b4d;letter-spacing:0}.booking-brand b{display:block;font-size:19px}.booking-brand small{display:block;color:#6b849a;font-size:8px;letter-spacing:1.4px}.booking-brand em{margin-left:auto;color:#087f8c;font-style:normal;font-size:9px;font-weight:700}.booking-mark{width:42px;height:42px;border-radius:13px;display:grid;place-items:center;background:linear-gradient(145deg,#087fda,#087f8c);color:white;font-size:24px}.booking-card{background:#fff!important;border:1px solid #dce8f1!important;border-radius:20px!important;box-shadow:0 12px 35px #173b5710!important}.booking-kicker{color:#087f8c!important}.booking-title{color:#102b4d!important;margin:0 0 5px}.booking-muted{color:#647d91!important}.booking-doctor-head{display:flex;align-items:center;gap:14px;margin-top:12px}.booking-doctor-photo,.booking-doctor-placeholder{width:68px;height:68px;flex:none;object-fit:cover;border-radius:18px;border:1px solid #dce8f1}.booking-doctor-placeholder{display:grid;place-items:center;background:#e8f5fb;color:#087f8c;font-size:22px;font-weight:800}.booking-queue div{background:#f5faff!important;border:1px solid #e2edf5!important}.booking-queue b{color:#087f8c!important}.booking-label{color:#405a70!important;font-weight:700}.booking-input{background:#fff!important;border:1px solid #d5e1ea!important;color:#172b3a!important;border-radius:10px!important}.booking-button{background:linear-gradient(90deg,#087fda,#087f8c)!important;color:#fff!important;border-radius:12px!important;height:52px!important;box-shadow:0 9px 20px #087f8c25}.booking-error{background:#fff0f0!important;border-color:#ffd0d0!important;color:#b42318!important}.booking-info{background:#eaf8f5!important;border-color:#bde8df!important;color:#087f8c!important}.booking-pill{background:#e8f6f4!important;color:#087f8c!important}.booking-foot{color:#7890a3!important}@media(max-width:420px){.booking-card{padding:17px!important}.booking-brand em{font-size:7px}.booking-title{font-size:20px}}
    `}</style>
  <div className="booking-wrap">
   <div className="booking-brand"><span className="booking-mark">V</span><span><b>Vistraro</b><small>YOUR HEALTH. OUR PRIORITY.</small></span><em>OFFICIAL PATIENT BOOKING</em></div>
   {!clinic&&!error&&<div className="booking-card">Loading clinic details…</div>}
   {clinic&&<><section className="booking-card">
    <div className="booking-kicker">OFFICIAL CLINIC BOOKING</div>
    <div className="booking-doctor-head">{clinic.profile_image_url?<img className="booking-doctor-photo" src={clinic.profile_image_url} alt={"Dr. "+clinic.doctor_name}/>:<div className="booking-doctor-placeholder">Dr</div>}<div><h1 className="booking-title">{clinic.clinic_name}</h1><div className="booking-muted">Dr. {clinic.doctor_name}{clinic.specialty?" • "+clinic.specialty:""}{clinic.city?" • "+clinic.city:""}</div></div></div>
    {clinic.address&&<p className="booking-muted">{clinic.address}</p>}
    <span className="booking-pill">{clinic.consultation_mode==="online"?"Online consultation":clinic.consultation_mode==="both"?"Online & in-clinic":"In-clinic consultation"}</span>
    {clinic.booking_mode==="queue"&&<div className="booking-queue">
     <div><span className="booking-muted">Now serving</span><b>#{queue?.current_token??0}</b></div>
     <div><span className="booking-muted">Last token issued</span><b>#{queue?.last_token??0}</b></div>
     <div><span className="booking-muted">Estimated wait</span><b style={{fontSize:20}}>{queue?.estimated_wait_minutes??0} min</b></div>
     <div><span className="booking-muted">Queue status</span><b style={{fontSize:17,color:queue?.is_accepting?"#00e5b0":"#ff9da5"}}>{queue?.is_accepting?"OPEN":"PAUSED"}</b></div>
    </div>}
   </section>
   <section className="booking-card">
    <div className="booking-kicker">RESERVE YOUR VISIT</div><h2 style={{fontSize:19,margin:"8px 0"}}>Patient details</h2>
    <label className="booking-label">Patient full name *</label><input className="booking-input" value={name} onChange={e=>setName(e.target.value)} placeholder="Enter full name" maxLength={100}/>
    <label className="booking-label">Mobile number *</label><input className="booking-input" value={phone} onChange={e=>setPhone(e.target.value.replace(/\D/g,"").slice(0,10))} placeholder="10-digit mobile number" inputMode="numeric"/>
    {clinic.booking_mode==="queue"?<div className="booking-mode"><b>Queue booking — no fixed appointment time</b><div className="booking-mode-actions"><button type="button" className={queueDateChoice==="today"?"active":""} onClick={()=>setQueueDateChoice("today")}>Today · {clinicDate(0,clinic.timezone||"Asia/Kolkata")}</button><button type="button" className={queueDateChoice==="tomorrow"?"active":""} onClick={()=>setQueueDateChoice("tomorrow")}>Tomorrow · {clinicDate(1,clinic.timezone||"Asia/Kolkata")}</button></div><p className="booking-muted">Select a date. Tokens are assigned in payment-confirmed order for that clinic and date. Your token number is generated after successful payment.</p>{queueDateChoice==="today"&&!queue?.is_accepting&&<p className="booking-error">Today’s queue is paused. You can still choose tomorrow.</p>}</div>:<><label className="booking-label">Appointment date *</label><input className="booking-input" type="date" min={today().slice(0,10)} value={date} onChange={e=>setDate(e.target.value)}/><label className="booking-label">Available appointment times *</label>{loadingSlots?<p className="booking-muted">Checking availability…</p>:slots.length===0?<p className="booking-muted">No slots available on this date. Choose another date.</p>:<div className="booking-slots">{slots.map(slot=><button type="button" key={slot} className={selectedSlot===slot?"active":""} onClick={()=>setSelectedSlot(slot)}>{new Intl.DateTimeFormat("en-IN",{hour:"numeric",minute:"2-digit",hour12:true,timeZone:clinic.timezone||"Asia/Kolkata"}).format(new Date(slot))}</button>)}</div>}</>}
    <label className="booking-label">Reason / note (optional)</label><textarea className="booking-input" style={{height:82,paddingTop:12,resize:"vertical"}} value={note} onChange={e=>setNote(e.target.value)} maxLength={500} placeholder="Briefly describe your concern"/>
    <div className="booking-total"><span>Consultation fee</span><b>{money(clinic.consultation_fee_paise)}</b></div>
    <div className="booking-total"><span>Vistraro platform fee</span><b>{money(clinic.booking_fee_paise)}</b></div>
    
    <div className="booking-total" style={{fontSize:16}}><strong>Total payable</strong><strong style={{color:"#00e5b0"}}>{money(total)}</strong></div>
    <button className="booking-button" disabled={busy||!sdkReady||(clinic.booking_mode==="fixed"&&(loadingSlots||!selectedSlot))||(clinic.booking_mode==="queue"&&queueDateChoice==="today"&&!queue?.is_accepting)} onClick={book}>{busy?"CONNECTING TO SECURE PAYMENT…":!sdkReady?"LOADING PAYMENT…":(clinic.booking_mode==="queue"&&queueDateChoice==="today"&&!queue?.is_accepting)?"ONLINE BOOKINGS PAUSED":(clinic.booking_mode==="fixed"?"CONFIRM SELECTED SLOT & PAY ":"CONFIRM QUEUE BOOKING & PAY ")+money(total)}</button>
    {error&&<div className="booking-error">{error}</div>}{info&&<div className="booking-info">{info}</div>}
    <p className="booking-muted" style={{fontSize:10,marginTop:13}}>Your name and mobile number will be shared with this doctor for appointment management. The consultation fee and Vistraro platform booking fee are collected together. Your token is assigned only after verified payment confirmation.</p>
   </section></>}
   {error&&!clinic&&<div className="booking-card"><div className="booking-error">{error}</div></div>}
   <div className="booking-foot">Secure booking • Payment confirmation is verified server-side • Vistraro</div>
  </div>
 </main>
}
