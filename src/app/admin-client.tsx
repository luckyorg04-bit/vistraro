"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";
import { Activity, CalendarDays, ChevronDown, CreditCard, Eye, LayoutDashboard, LogOut, Menu, Search, ShieldCheck, Stethoscope } from "lucide-react";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "@/lib/supabase-config";

type Overview = {
  doctors: number; patients: number; appointments: number; pendingDoctors: number;
  bookingRevenuePaise: number; registrationRevenuePaise: number; totalRevenuePaise: number;
  weeklyAppointments?: Array<{date:string;count:number}>;
  recentActivity: Array<{id:number;action:string;target_table:string|null;target_id:string|null;created_at:string}>;
};
type RecordRow = Record<string, string | number | boolean | null>;

const sections = [
  { key:"dashboard", label:"Overview", icon:LayoutDashboard },
  { key:"doctors", label:"Doctors", icon:Stethoscope },
  { key:"appointments", label:"Appointments", icon:CalendarDays },
  { key:"payments", label:"Payments", icon:CreditCard },
  { key:"doctor-settlements", label:"Doctor settlements", icon:CreditCard },
  { key:"notifications", label:"Notifications", icon:Activity },
  { key:"settings", label:"Platform fees", icon:CreditCard }
] as const;

const money = (paise:number) => new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(paise/100);
const date = (value:unknown) => typeof value === "string" ? new Date(value).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short"}) : "—";

export default function AdminClient() {
  const [active,setActive]=useState<string>("dashboard");
  const [overview,setOverview]=useState<Overview|null>(null);
  const [records,setRecords]=useState<RecordRow[]>([]);
  const [query,setQuery]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [mobile,setMobile]=useState(false);
  const [hackerTheme,setHackerTheme]=useState(false);
  const [feeValue,setFeeValue]=useState("");
  const [savedFee,setSavedFee]=useState(0);
  const feeDraftRef=useRef({value:"",saved:0});
  const [savingFee,setSavingFee]=useState(false);
  const [doctorDetail,setDoctorDetail]=useState<any>(null);
  const [loadingDoctor,setLoadingDoctor]=useState(false);
  const [notificationCount,setNotificationCount]=useState(0);
  const [doctorFeeMode,setDoctorFeeMode]=useState<"percentage"|"fixed">("percentage");
  const [doctorFeeValue,setDoctorFeeValue]=useState("");
  const [savingDoctorFee,setSavingDoctorFee]=useState(false);
  const [settlementRefs,setSettlementRefs]=useState<Record<string,string>>({});
  const [settlementActionId,setSettlementActionId]=useState("");
  const [uploadingReceiptId,setUploadingReceiptId]=useState("");

  const loadOverview=useCallback(async()=>{
    const response=await fetch("/api/admin/overview",{cache:"no-store"});
    const body=await response.json();
    if(response.status===401){window.location.assign("/ghost/login?session=expired");return;} if(response.status===403){window.location.assign("/unauthorized");return;} if(!response.ok) throw new Error(body.error??"Dashboard load failed");
    setOverview(body);
  },[]);

  const loadRecords=useCallback(async(type:string,search:string)=>{
    const response=await fetch(`/api/admin/records?type=${encodeURIComponent(type)}&q=${encodeURIComponent(search)}`,{cache:"no-store"});
    const body=await response.json();
    if(response.status===401){window.location.assign("/ghost/login?session=expired");return;} if(response.status===403){window.location.assign("/unauthorized");return;} if(!response.ok) throw new Error(body.error??"Records load failed");
    setRecords(body.records??[]);
  },[]);

  const loadNotificationCount=useCallback(async()=>{
    const response=await fetch("/api/admin/records?type=doctor-settlements&limit=200",{cache:"no-store"});
    const body=await response.json();
    if(response.ok)setNotificationCount((body.records??[]).filter((item:RecordRow)=>item.status==="requested"||item.status==="processing").length);
  },[]);

  const loadSettings=useCallback(async(preserveDraft=false)=>{
    const response=await fetch("/api/admin/settings",{cache:"no-store"});
    const body=await response.json();
    if(response.status===401){window.location.assign("/ghost/login?session=expired");return;}
    if(response.status===403){window.location.assign("/unauthorized");return;}
    if(!response.ok) throw new Error(body.error??"Settings load failed");
    const amount=Number(body.bookingFeeRupees);
    if(!Number.isFinite(amount)) throw new Error("Platform booking fee is unavailable.");
    if(!preserveDraft || Number(feeDraftRef.current.value)===feeDraftRef.current.saved){
      const formatted=amount.toFixed(2).replace(/\\.00$/,"");
      feeDraftRef.current.value=formatted;
      setFeeValue(formatted);
    }
    feeDraftRef.current.saved=amount;
    setSavedFee(amount);
  },[]);

  const refresh=useCallback(async()=>{
    setBusy(true);setError("");
    try {
      if(active==="dashboard") await loadOverview();
      else if(active==="settings") await loadSettings();
      else await loadRecords(active,query);
    } catch(e) {setError(e instanceof Error?e.message:"Unable to load data");}
    finally {setBusy(false);}
  },[active,query,loadOverview,loadRecords,loadSettings]);

  useEffect(()=>{void refresh();void loadNotificationCount();const timer=window.setInterval(()=>{if(document.visibilityState!=="visible")return;void loadNotificationCount();if(active==="dashboard")void loadOverview().catch(()=>{});else if(active==="settings")void loadSettings(true).catch(()=>{});else void loadRecords(active,query).catch(()=>{});},5000);return()=>window.clearInterval(timer);},[refresh,loadNotificationCount,loadOverview,loadSettings,loadRecords,active,query]);

  async function changeStatus(row:RecordRow,status:string) {
    const id=String(row.id??"");
    if(!id) return;
    const endpoint=active==="doctors"?"doctors":"appointments";
    if(!["doctors","appointments"].includes(active)) return;
    setBusy(true);setError("");
    try {
      const response=await fetch(`/api/admin/${endpoint}/${id}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({status})});
      const body=await response.json();
      if(!response.ok) throw new Error(body.error??"Update failed");
      await loadRecords(active,query);
      await loadOverview();
    } catch(e) {setError(e instanceof Error?e.message:"Update failed");}
    finally {setBusy(false);}
  }

  async function openDoctor(id:string) {
    setLoadingDoctor(true);setError("");
    try { const [response,feeResponse]=await Promise.all([fetch(`/api/admin/doctors/${id}`,{cache:"no-store"}),fetch(`/api/admin/doctors/${id}/fee`,{cache:"no-store"})]); const body=await response.json(); const fee=await feeResponse.json(); if(!response.ok) throw new Error(body.error??"Doctor details could not be loaded"); if(!feeResponse.ok) throw new Error(fee.error??"Doctor fee could not be loaded"); setDoctorDetail(body);setDoctorFeeMode(fee.feeMode);setDoctorFeeValue(String(fee.feeValue??"")); }
    catch(e) {setError(e instanceof Error?e.message:"Doctor details could not be loaded");}
    finally {setLoadingDoctor(false);}
  }

  async function saveDoctorFee() {
    if(!doctorDetail?.doctor?.id)return;
    const amount=Number(doctorFeeValue);
    const max=doctorFeeMode==="percentage"?100:10000;
    if(!Number.isFinite(amount)||amount<0||amount>max||Math.round(amount*100)!==amount*100){setError("Enter a valid doctor fee with up to 2 decimal places.");return;}
    setSavingDoctorFee(true);setError("");
    try {const response=await fetch(`/api/admin/doctors/${doctorDetail.doctor.id}/fee`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({feeMode:doctorFeeMode,feeValue:amount})});const body=await response.json();if(!response.ok)throw new Error(body.error??"Doctor fee update failed");await Promise.all([openDoctor(String(doctorDetail.doctor.id)),loadRecords("doctors",query),loadOverview()]);}
    catch(e){setError(e instanceof Error?e.message:"Doctor fee update failed");}
    finally{setSavingDoctorFee(false);}
  }

  async function saveFee() {
    const amount=Number(feeValue);
    if(!Number.isFinite(amount)||amount<0||amount>1000||Math.round(amount*100)!==amount*100){setError("Enter a valid amount from ₹0 to ₹1,000 (maximum 2 decimal places).");return;}
    setSavingFee(true);setError("");
    try {
      const response=await fetch("/api/admin/settings",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({bookingFeeRupees:amount})});
      const body=await response.json();
      if(!response.ok) throw new Error(body.error??"Platform fee save failed");
      const saved=Number(body.bookingFeeRupees);feeDraftRef.current={value:String(saved),saved};setSavedFee(saved);setFeeValue(String(saved));
    } catch(e) {setError(e instanceof Error?e.message:"Platform fee save failed");}
    finally {setSavingFee(false);}
  }

  async function uploadSettlementReceipt(id:string,file:File) {
    if(!file)return;
    const form=new FormData();form.append("file",file);
    setUploadingReceiptId(id);setError("");
    try {const response=await fetch(`/api/admin/doctor-settlements/${id}/receipt`,{method:"POST",body:form});const body=await response.json();if(!response.ok)throw new Error(body.error??"Receipt upload failed");await loadRecords("doctor-settlements",query);}
    catch(e){setError(e instanceof Error?e.message:"Receipt upload failed");}
    finally{setUploadingReceiptId("");}
  }

  async function processSettlement(id:string,status:"processing"|"paid"|"rejected",hasReceipt:boolean) {
    const reference=(settlementRefs[id]??"").trim();
    if(status==="paid"&&!reference&&!hasReceipt){setError("Enter a UTR or upload the payment receipt before marking paid.");return;}
    setSettlementActionId(id);setError("");
    try {const response=await fetch(`/api/admin/doctor-settlements/${id}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({status,paymentReference:reference})});const body=await response.json();if(!response.ok)throw new Error(body.error??"Settlement update failed");await loadRecords("doctor-settlements",query);await loadNotificationCount();}
    catch(e){setError(e instanceof Error?e.message:"Settlement update failed");}
    finally{setSettlementActionId("");}
  }

  async function signOut() {
    const url=SUPABASE_URL;
    const key=SUPABASE_PUBLISHABLE_KEY;
    if(url&&key) await createBrowserClient(url,key).auth.signOut();
    window.location.href="/ghost/login";
  }

  function exportOverview() { if(!overview)return; const rows=[["Metric","Value"],["Doctors",overview.doctors],["Patients",overview.patients],["Appointments",overview.appointments],["Pending doctors",overview.pendingDoctors],["Booking revenue (paise)",overview.bookingRevenuePaise],["Registration revenue (paise)",overview.registrationRevenuePaise],["Total revenue (paise)",overview.totalRevenuePaise],...(overview.weeklyAppointments??[]).map(day=>["Appointments "+day.date,day.count])]; const csv=rows.map(row=>row.map(value=>`"${String(value??"").replaceAll('"','""')}"`).join(",")).join("\r\n"); const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));const link=document.createElement("a");link.href=url;link.download=`vistraro-dashboard-${new Date().toISOString().slice(0,10)}.csv`;link.click();URL.revokeObjectURL(url); }

  function exportRecords() { const rows=records; if(!rows.length){setError("There are no records to export.");return;} const cols=Array.from(new Set(rows.flatMap(row=>Object.keys(row)))); const quote=(v:unknown)=>`"${String(v??"").replaceAll('"','""')}"`; const csv=[cols.map(quote).join(","),...rows.map(row=>cols.map(col=>quote(row[col])).join(","))].join("\r\n"); const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"})); const link=document.createElement("a");link.href=url;link.download=`vistraro-${active}-${new Date().toISOString().slice(0,10)}.csv`;link.click();URL.revokeObjectURL(url); }

  const title=sections.find(s=>s.key===active)?.label??"Overview";
  const weeklyMax=Math.max(1,...(overview?.weeklyAppointments??[]).map(day=>day.count));
  const headers=records.length?Object.keys(records[0]):[];
  return <div className={"shell "+(hackerTheme?"hacker":"")}>
    {mobile&&<button className="mobile-scrim" aria-label="Close navigation" onClick={()=>setMobile(false)}/>}
    <aside className={"sidebar "+(mobile?"open":"")}>
      <div className="brand"><span className="brandmark"><svg viewBox="0 0 40 40" aria-hidden="true"><path d="M5 8h10l7 18 7-18h8L24 34h-5z" fill="currentColor"/><path d="M17 13h6v5h5v6h-5v5h-6v-5h-5v-6h5z" fill="#fff"/></svg></span><span>VISTRARO<small>ROOT CONTROL // ADMIN</small></span></div>
      <div className="workspace"><ShieldCheck size={16}/> SECURE WORKSPACE <ChevronDown size={14}/></div>
      <nav>{sections.map(s=><button key={s.key} className={"navlink "+(active===s.key?"selected":"")} onClick={()=>{setActive(s.key);setMobile(false);setQuery("");}}><s.icon size={17}/><span>{s.label}</span></button>)}</nav>
      <div className="sidebottom"><div className="secure"><ShieldCheck size={17}/><span><b>Owner-only access</b><small>Server verified</small></span></div><button className="navlink" onClick={signOut}><LogOut size={17}/>Sign out</button></div>
    </aside>
    <main>
      <header className="topbar"><button className="menubtn" onClick={()=>setMobile(!mobile)}><Menu/></button><div className="crumb">Vistraro <span>/</span> <b>{title}</b></div><div className="topright"><div className="search"><Search size={15}/><input placeholder="Search doctors, bookings, payments…" value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&active!=="dashboard")void loadRecords(active,query);}}/></div><button className="date" onClick={()=>setHackerTheme(v=>!v)} title="Switch dashboard theme">{hackerTheme?"Light theme":"Hacker theme"}</button><button className="bell" title="Settlement notifications" onClick={()=>setActive("notifications")} style={{position:"relative"}}><ShieldCheck size={18}/>{notificationCount>0&&<span style={{position:"absolute",top:-5,right:-5,minWidth:17,height:17,borderRadius:99,background:"#dc2626",color:"#fff",fontSize:10,fontWeight:700,display:"grid",placeItems:"center",padding:"0 4px"}}>{notificationCount}</span>}</button></div></header>
      <div className="content"><div className="system-strip"><span><i className="pulse-dot"/> SYSTEM ONLINE</span><span>VIStraro // SECURE CONTROL NODE</span><span>ENCRYPTED SESSION</span></div>
        <div className="heading"><div><label>◈ PLATFORM CONTROL CENTER / ROOT ACCESS</label><h1>{title}</h1><p>{active==="dashboard"?"Live platform data from the Vistraro database.":active==="payments"?"Track patient payments, consultation amounts and platform fees.":active==="doctor-settlements"?"Review manual UPI and bank settlement requests submitted by doctors.":active==="notifications"?"Admin alerts generated when doctors request settlement.":"Manage real platform records. Changes are recorded in the admin audit log."}</p></div><button className="date" onClick={()=>void refresh()}>{busy?"Refreshing…":"↻ Refresh data"}</button></div>
        {error&&<div className="notice"><b>Request error</b><p>{error}</p></div>}
        {active==="dashboard"&&overview&&<><div className="stats">
          {[[Stethoscope,"Total doctors",overview.doctors],[CalendarDays,"Appointments",overview.appointments],[CreditCard,"Total revenue",money(overview.totalRevenuePaise)]].map(([Icon,label,value]:any)=><div className="stat" key={label}><div className="stathead">{label}<span><Icon size={18}/></span></div><strong>{value}</strong><small className="growth">{label==="Total doctors"?overview.pendingDoctors+" pending verification":"Live database total"}</small></div>)}
        </div><section className="panel" style={{marginBottom:16}}><div className="panelhead"><h2>Appointment activity · last 7 days</h2><button onClick={exportOverview}>Export dashboard data</button></div><div style={{height:170,display:"flex",alignItems:"end",gap:10,padding:"8px 4px 0"}}>{(overview.weeklyAppointments??[]).map(day=><div key={day.date} style={{flex:1,height:"100%",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"end",gap:7}}><b style={{fontSize:10}}>{day.count}</b><div title={day.date+" · "+day.count+" appointments"} style={{width:"70%",height:Math.max(5,day.count/weeklyMax*115),background:"var(--accent)",borderRadius:"5px 5px 0 0",minHeight:5}}/><small style={{fontSize:9,color:"var(--muted)"}}>{new Date(day.date+"T12:00:00").toLocaleDateString("en-IN",{weekday:"short"})}</small></div>)}</div><p className="hint">Daily counts use appointment creation timestamps from the live database.</p></section><div className="dashgrid"><section className="panel revenue"><div className="panelhead"><h2>Revenue breakdown</h2></div><div className="revenueitem"><span>Booking fees collected</span><b>{money(overview.bookingRevenuePaise)}</b></div><div className="revenueitem"><span>Doctor registrations</span><b>{money(overview.registrationRevenuePaise)}</b></div><div className="revenueitem"><span>All-time revenue</span><b>{money(overview.totalRevenuePaise)}</b></div><p className="hint">Only payments marked paid are included. Values are read from the payments table.</p></section><section className="panel"><div className="panelhead"><h2>Recent admin activity</h2></div>{overview.recentActivity.map(log=><div className="doctorrow" key={log.id}><Activity size={17}/><span><b>{log.action}</b><small>{log.target_table??"Platform"} · {log.target_id??"—"} · {date(log.created_at)}</small></span></div>)}{overview.recentActivity.length===0&&<p className="hint">No admin actions recorded yet.</p>}</section></div></>}
        {active==="settings"&&<section className="panel" style={{maxWidth:720}}><div className="panelhead"><h2>Platform booking fee</h2><span className="muted">Global setting</span></div><p className="hint" style={{padding:0}}>This fee is charged to the patient separately from the doctor consultation fee. It is controlled only by the Super Admin and applies to new bookings across the web and QR booking flow.</p><label style={{display:"block",fontSize:11,margin:"18px 0 7px",color:"#9bd9d0"}}>Booking fee (INR)</label><div style={{display:"flex",gap:10,alignItems:"center",flexWrap:"wrap"}}><span style={{fontSize:22,color:"#00e5b0"}}>₹</span><input type="number" min="0" max="1000" step="0.01" value={feeValue} onChange={e=>{feeDraftRef.current.value=e.target.value;setFeeValue(e.target.value);}} style={{background:"#07121a",border:"1px solid #1b3b43",borderRadius:7,padding:"12px",color:"#eafff9",width:180}}/><button className="date" disabled={savingFee||!feeValue.trim()||Number(feeValue)===savedFee} onClick={()=>void saveFee()}>{savingFee?"Saving…":"Save platform fee"}</button></div><p className="hint" style={{padding:"12px 0 0"}}>Current saved fee: <b style={{color:"#00e5b0"}}>{money(Math.round(savedFee*100))}</b></p></section>}
        {active!=="dashboard"&&active!=="settings"&&active!=="doctor-settlements"&&<section className="panel tablepanel"><div className="panelhead"><h2>{active==="doctor-settlements"?"Manual doctor payout requests":active==="notifications"?"Doctor settlement alerts":title+" records"}</h2><span className="muted">{records.length} loaded</span><button className="date" onClick={exportRecords} disabled={!records.length}>Export CSV</button></div>{busy&&<p className="hint">Loading records…</p>}{!busy&&records.length===0&&<p className="hint">No records found. Confirm the database has been initialized and contains records.</p>}{records.length>0&&<div className="table-wrap"><table><thead><tr>{headers.map(h=><th key={h}>{h.replaceAll("_"," ").toUpperCase()}</th>)}{["doctors","appointments"].includes(active)&&<th>ACTIONS</th>}</tr></thead><tbody>{records.map((row,i)=><tr key={String(row.id??i)}>{headers.map(h=><td key={h}>{h==="created_at"||h==="starts_at"?date(row[h]):h==="amount_paise"||h==="booking_fee_paise"?money(Number(row[h]??0)):typeof row[h]==="boolean"?String(row[h]):String(row[h]??"—")}</td>)}{["doctors","appointments"].includes(active)&&<td><div className="quick">{(active==="doctors"?["verified","rejected","suspended"]:["confirmed","completed","cancelled"]).map(status=><button key={status} disabled={busy} onClick={()=>void changeStatus(row,status)}>{status}</button>)}{active==="doctors"&&<button disabled={loadingDoctor} onClick={()=>void openDoctor(String(row.id))}><Eye size={13}/> View docs</button>}</div></td>}</tr>)}</tbody></table></div>}</section>}
        {active==="doctor-settlements"&&<section className="panel tablepanel"><div className="panelhead"><h2>Doctor payout requests</h2><span className="muted">{records.length} loaded</span></div>{busy&&<p className="hint">Refreshing settlement requests…</p>}{!busy&&records.length===0&&<p className="hint">No doctor settlement requests found.</p>}<div style={{display:"grid",gap:14}}>{records.map((row,i)=>{const id=String(row.id??i);const doctor=(row.doctors??{}) as Record<string,any>;const payout=(row.payout_details_snapshot??{}) as Record<string,any>;const method=String(payout.payout_method??"upi");const status=String(row.status??"requested");const hasReceipt=Boolean(row.receipt_path);return <article key={id} className="review-field" style={{padding:16,border:"1px solid #1b3b43",borderRadius:12,display:"grid",gap:9}}><div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}><b>{doctor.full_name??"Doctor"} · {money(Number(row.amount_paise??0))}</b><span className="muted">{status.toUpperCase()}</span></div><small>{doctor.phone??"—"} · Requested {date(row.requested_at)}</small>{method==="bank"?<><div>Bank: <b>{payout.bank_name??"—"}</b> · Holder: {payout.account_holder_name??"—"}</div><div>A/C: <b>{payout.bank_account_number??"—"}</b> · IFSC: {payout.ifsc_code??"—"}</div><button className="date" style={{width:"fit-content"}} onClick={()=>void navigator.clipboard.writeText(String(payout.bank_account_number??""))}>Copy account number</button></>:<><div>UPI ID: <b>{payout.upi_vpa??payout.payout_upi_vpa??"—"}</b></div><button className="date" style={{width:"fit-content"}} onClick={()=>void navigator.clipboard.writeText(String(payout.upi_vpa??payout.payout_upi_vpa??""))}>Copy UPI ID</button></>}<div>PAN: <b>{payout.pan_number??"—"}</b></div>{row.receipt_url&&<a href={String(row.receipt_url)} target="_blank" rel="noreferrer">View uploaded payment receipt</a>}{status!=="paid"&&status!=="rejected"&&<><input type="text" placeholder="Bank / UPI UTR reference (optional if receipt uploaded)" value={settlementRefs[id]??String(row.payment_reference??"")} onChange={e=>setSettlementRefs(prev=>({...prev,[id]:e.target.value}))} style={{background:"#07121a",border:"1px solid #1b3b43",borderRadius:7,padding:11,color:"#eafff9",width:"100%"}}/><div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}><label className="date" style={{cursor:"pointer"}}>{uploadingReceiptId===id?"Uploading…":hasReceipt?"Replace receipt image":"Upload receipt image"}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploadingReceiptId===id} onChange={e=>{const file=e.target.files?.[0];if(file)void uploadSettlementReceipt(id,file);e.currentTarget.value="";}} style={{display:"none"}}/></label><button className="date" disabled={settlementActionId===id} onClick={()=>void processSettlement(id,"processing",hasReceipt)}>Mark processing</button><button className="date" disabled={settlementActionId===id} onClick={()=>void processSettlement(id,"rejected",hasReceipt)}>Reject</button><button className="date" disabled={settlementActionId===id||(!hasReceipt&&!String(settlementRefs[id]??row.payment_reference??"").trim())} onClick={()=>void processSettlement(id,"paid",hasReceipt)}>{settlementActionId===id?"Saving…":"Mark paid"}</button></div></>}{status==="paid"&&<b style={{color:"#00c18c"}}>Settlement completed · {String(row.payment_reference??"Receipt uploaded")}</b>}</article>})}</div></section>}
        {doctorDetail&&<div className="modal-backdrop" role="presentation" onClick={()=>setDoctorDetail(null)}><section className="review-modal" role="dialog" aria-modal="true" aria-label="Doctor application review" onClick={e=>e.stopPropagation()}><div className="panelhead"><h2>Doctor application review</h2><button onClick={()=>setDoctorDetail(null)}>Close ×</button></div><div className="review-grid">{Object.entries(doctorDetail.doctor??{}).filter(([k,v])=>v!==null&&v!==""&&!["auth_user_id"].includes(k)&&!k.startsWith("cashfree_")).map(([k,v])=><div className="review-field" key={k}><small>{k.replaceAll("_"," ")}</small><b>{String(v)}</b></div>)}</div><h3>Doctor platform fee</h3><div className="review-field"><small>{doctorFeeMode==="percentage"?"Percentage of consultation fee":"Fixed platform fee per booking (consultation fee is ₹0)"}</small><div style={{display:"flex",gap:10,alignItems:"center",flexWrap:"wrap"}}><select value={doctorFeeMode} disabled style={{background:"#07121a",border:"1px solid #1b3b43",borderRadius:7,padding:10,color:"#eafff9"}}><option value="percentage">Percentage</option><option value="fixed">Fixed ₹</option></select><input type="number" min="0" step="0.01" value={doctorFeeValue} onChange={e=>setDoctorFeeValue(e.target.value)} placeholder={doctorFeeMode==="percentage"?"e.g. 5":"e.g. 5"} style={{background:"#07121a",border:"1px solid #1b3b43",borderRadius:7,padding:10,color:"#eafff9",width:150}}/><button className="date" disabled={savingDoctorFee||!doctorFeeValue.trim()} onClick={()=>void saveDoctorFee()}>{savingDoctorFee?"Saving…":"Save doctor fee"}</button></div><small>Applies to new bookings for this doctor. Existing bookings are unchanged.</small></div><h3>Clinic details</h3>{(doctorDetail.clinics??[]).map((c:any)=><div className="review-field" key={c.id}><b>{c.name}</b><span>{[c.address,c.city,c.state,c.postal_code].filter(Boolean).join(", ")}</span><small>Consultation fee: {money(Number(c.consultation_fee_paise??0))} · {c.booking_mode==="queue"?"Live token queue":"Fixed appointment slots"} · {c.opening_time??"—"} to {c.closing_time??"—"} · Slot: {c.slot_minutes??"—"} min · QR: {c.qr_slug??"—"}</small></div>)}<h3>Verification documents</h3>{(doctorDetail.documents??[]).map((d:any)=><div className="review-field" key={d.id}><b>{d.document_type.replaceAll("_"," ")}</b><span>{d.original_file_name} · {d.review_status??"pending review"}</span>{d.signedUrl?<><a href={d.signedUrl} target="_blank" rel="noreferrer">View / download document</a>{/\\.(png|jpe?g|webp)$/i.test(d.original_file_name??"")&&<img src={d.signedUrl} alt={d.document_type} style={{display:"block",maxWidth:"100%",maxHeight:260,objectFit:"contain",borderRadius:10,marginTop:10,background:"#f5f7fa"}}/>}</>:<small>Document link unavailable</small>}</div>)}<h3>Clinic holidays</h3>{(doctorDetail.holidays??[]).map((h:any)=><div className="review-field" key={h.id}><b>{h.holiday_date}</b><span>{h.reason??"Clinic closed"}</span></div>)}<h3>Weekly schedules</h3>{(doctorDetail.schedules??[]).map((s:any)=><div className="review-field" key={s.id}><b>Weekday {s.weekday}</b><span>{s.start_time} – {s.end_time} · {s.slot_minutes} min · {s.is_available?"Available":"Unavailable"}</span></div>)}<h3>Upcoming / recent appointments</h3>{(doctorDetail.appointments??[]).map((a:any)=><div className="review-field" key={a.id}><b>{a.booking_code} · {a.status}</b><span>{date(a.starts_at)} · Consultation {money(Number(a.consultation_fee_paise??0))} · Platform {money(Number(a.booking_fee_paise??0))}</span></div>)}<div className="review-actions"><button onClick={async()=>{await changeStatus({id:doctorDetail.doctor.id},"verified");setDoctorDetail(null);}}>Approve application</button><button onClick={async()=>{await changeStatus({id:doctorDetail.doctor.id},"rejected");setDoctorDetail(null);}}>Reject application</button><button onClick={async()=>{await changeStatus({id:doctorDetail.doctor.id},"suspended");setDoctorDetail(null);}}>Suspend doctor</button></div></section></div>}
        <footer>© 2026 Vistraro <span>Owner Console · Secure Operations</span></footer>
      </div>
    </main>
  </div>;
}
