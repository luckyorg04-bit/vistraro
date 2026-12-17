"use client";
import {useEffect,useState} from "react";
import {useParams} from "next/navigation";
import {createBrowserClient} from "@supabase/ssr";
import {SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY} from "@/lib/supabase-config";
declare global { interface Window { Cashfree?: any } }
const db=createBrowserClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY);
const lab:React.CSSProperties={display:"block",fontWeight:700,margin:"12px 0"};
const field:React.CSSProperties={display:"block",width:"100%",boxSizing:"border-box",padding:13,border:"1px solid #cbd5e1",borderRadius:10,marginTop:6,fontSize:16,color:"#142536",background:"#fff"};
export default function PublicBusinessBooking(){
 const params=useParams<{slug:string}>(),slug=String(params.slug||"");
 const [info,setInfo]=useState<any>(null),[name,setName]=useState(""),[phone,setPhone]=useState(""),[date,setDate]=useState(""),[time,setTime]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[sdk,setSdk]=useState(false);
 useEffect(()=>{db.rpc("get_public_business_location",{p_slug:slug}).then(({data,error})=>{if(error)setError(error.message);else if(data?.length)setInfo(data[0]);else setError("This Vistraro booking page is not available.");});const existing=document.querySelector('script[data-cashfree="v3"]') as HTMLScriptElement|null;if(existing){if(window.Cashfree)setSdk(true);else existing.addEventListener("load",()=>setSdk(true));}else{const script=document.createElement("script");script.src="https://sdk.cashfree.com/js/v3/cashfree.js";script.async=true;script.dataset.cashfree="v3";script.onload=()=>setSdk(true);script.onerror=()=>setError("Payment checkout could not load. Please refresh.");document.head.appendChild(script);}},[slug]);
 async function book(){setBusy(true);setError("");try{if(name.trim().length<2||! /^[6-9][0-9]{9}$/.test(phone))throw Error("Enter your name and a valid 10-digit mobile number");if(info.booking_mode!=="queue"&&(!date||!time))throw Error("Choose an appointment date and time");const starts=info.booking_mode==="queue"?(date?new Date(date+"T"+(time||"09:00")+":00").toISOString():new Date().toISOString()):new Date(date+"T"+time+":00").toISOString();const r=await fetch(SUPABASE_URL+"/functions/v1/business-create-order",{method:"POST",headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+SUPABASE_PUBLISHABLE_KEY,"Content-Type":"application/json"},body:JSON.stringify({slug,customer_name:name,customer_phone:phone,starts_at:starts})});const j=await r.json();if(!r.ok)throw Error(j.error||"Booking failed");if(!sdk||!window.Cashfree)throw Error("Payment checkout is still loading. Please try again.");const cf=window.Cashfree({mode:j.payment_mode||"sandbox"});await cf.checkout({paymentSessionId:j.payment_session_id,redirectTarget:"_self"});}catch(e:any){setError(e.message||"Unable to start booking");}finally{setBusy(false);}}
 const socials=Object.entries(info?.social_links||{}).filter(([k,v])=>["instagram","facebook","whatsapp","website","email"].includes(k)&&!!v);
 return <main style={{minHeight:"100vh",background:"#f4f7fb",fontFamily:"Arial,sans-serif",color:"#142536",padding:24}}>
  <div style={{maxWidth:650,margin:"30px auto",background:"white",padding:28,borderRadius:22,boxShadow:"0 10px 40px #10203012"}}>
   {info?<>
    <div style={{fontSize:13,letterSpacing:2,color:"#087f8c",fontWeight:800}}>VISTRARO VERIFIED</div>
    <h1 style={{fontSize:32,marginBottom:6}}>{info.business_name}</h1>
    <p style={{color:"#64748b",marginTop:0}}>{info.category_name||"Professional service"} · {info.location_name}</p>
    <p>{info.description||[info.address,info.city,info.country].filter(Boolean).join(", ")}</p>
    <div style={{display:"flex",gap:10,margin:"20px 0"}}>{socials.map(([k,v]:any)=><a key={k} href={String(v).startsWith("http")?v:k==="email"?"mailto:"+v:k==="whatsapp"?"https://wa.me/"+String(v).replace(/\D/g,""):"https://"+v} target="_blank" rel="noreferrer" aria-label={k} title={k} style={{width:42,height:42,borderRadius:50,background:"#e7f4f3",color:"#087f8c",display:"grid",placeItems:"center",fontWeight:800,textDecoration:"none"}}>{({instagram:"◎",facebook:"f",whatsapp:"◉",website:"↗",email:"@"} as any)[k]}</a>)}</div>
    <hr style={{border:0,borderTop:"1px solid #e5eaf0",margin:"24px 0"}}/>
    <h2>{info.booking_mode==="queue"?"Get a queue token":"Book an appointment"}</h2>
    <label style={lab}>Your name<input style={field} value={name} onChange={e=>setName(e.target.value)} placeholder="Full name"/></label>
    <label style={lab}>Mobile number<input style={field} inputMode="numeric" maxLength={10} value={phone} onChange={e=>setPhone(e.target.value.replace(/\D/g,""))} placeholder="10-digit mobile number"/></label>
    {info.booking_mode!=="queue"&&<><label style={lab}>Date<input style={field} type="date" min={new Date().toISOString().slice(0,10)} value={date} onChange={e=>setDate(e.target.value)}/></label><label style={lab}>Time<input style={field} type="time" value={time} onChange={e=>setTime(e.target.value)}/></label></>}
    {info.booking_mode==="queue"&&<p style={{color:"#64748b"}}>Queue token will be assigned after booking is created.</p>}
    <div style={{background:"#f4f7fb",borderRadius:12,padding:14,margin:"16px 0"}}>{info.collects_customer_fee&&Number(info.service_fee_paise)>0?<><div style={{display:"flex",justifyContent:"space-between"}}><span>Service fee</span><b>₹{(info.service_fee_paise/100).toFixed(2)}</b></div><small style={{color:"#64748b"}}>Vistraro platform charges are not shown separately.</small></>:<div style={{display:"flex",justifyContent:"space-between"}}><span>Booking charge</span><b>Calculated at checkout</b></div>}</div>
    <button disabled={busy||!sdk} onClick={book} style={{width:"100%",padding:16,border:0,borderRadius:12,background:"#087f8c",color:"white",fontWeight:800,fontSize:16}}>{busy?"Processing…":"Continue to secure payment"}</button>
   </>:<p>{error||"Loading booking page…"}</p>}
   {error&&<p style={{color:"#b42318"}}>{error}</p>}
   <p style={{fontSize:12,color:"#94a3b8",textAlign:"center",marginTop:24}}>Secure booking powered by Vistraro</p>
  </div>
 </main>;
}