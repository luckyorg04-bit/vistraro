"use client";

import { useCallback, useEffect, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";
import { Activity, CalendarDays, ChevronDown, ClipboardList, CreditCard, Eye, LayoutDashboard, LogOut, Menu, Search, ShieldCheck, Stethoscope, Users } from "lucide-react";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "@/lib/supabase-config";

type Overview = {
  doctors: number; patients: number; appointments: number; pendingDoctors: number;
  bookingRevenuePaise: number; registrationRevenuePaise: number; totalRevenuePaise: number;
  recentActivity: Array<{id:number;action:string;target_table:string|null;target_id:string|null;created_at:string}>;
};
type RecordRow = Record<string, string | number | boolean | null>;

const sections = [
  { key:"dashboard", label:"Overview", icon:LayoutDashboard },
  { key:"doctors", label:"Doctors", icon:Stethoscope },
  { key:"patients", label:"Patients", icon:Users },
  { key:"appointments", label:"Appointments", icon:CalendarDays },
  { key:"clinics", label:"Clinics & Booking", icon:ClipboardList },
  { key:"payments", label:"Payments", icon:CreditCard },
  { key:"settlements", label:"Vendor settlements", icon:CreditCard },
  { key:"doctor_settlements", label:"Doctor settlements", icon:CreditCard },
  { key:"activity", label:"Activity logs", icon:Activity },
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
  const [feeValue,setFeeValue]=useState("");
  const [savedFee,setSavedFee]=useState(0);
  const [savingFee,setSavingFee]=useState(false);
  const [doctorDetail,setDoctorDetail]=useState<any>(null);
  const [clinicFeeInputs,setClinicFeeInputs]=useState<Record<string,string>>({});
  const [savingClinicFee,setSavingClinicFee]=useState<string>("");
  const [loadingDoctor,setLoadingDoctor]=useState(false);
  const [pendingSettlementCount,setPendingSettlementCount]=useState(0);

  const loadOverview=useCallback(async()=>{
    const response=await fetch("/api/admin/overview",{cache:"no-store"});
    const body=await response.json();
    if(response.status===401){window.location.assign("/admin/login?session=expired");return;} if(response.status===403){window.location.assign("/unauthorized");return;} if(!response.ok) throw new Error(body.error??"Dashboard load failed");
    setOverview(body);
  },[]);

  const loadRecords=useCallback(async(type:string,search:string)=>{
    const response=await fetch(`/api/admin/records?type=${encodeURIComponent(type)}&q=${encodeURIComponent(search)}`,{cache:"no-store"});
    const body=await response.json();
    if(response.status===401){window.location.assign("/admin/login?session=expired");return;} if(response.status===403){window.location.assign("/unauthorized");return;} if(!response.ok) throw new Error(body.error??"Records load failed");
    setRecords(body.records??[]);
  },[]);

  const loadSettings=useCallback(async()=>{
    const response=await fetch("/api/admin/settings",{cache:"no-store"});
    const body=await response.json();
    if(response.status===401){window.location.assign("/admin/login?session=expired");return;}
    if(response.status===403){window.location.assign("/unauthorized");return;}
    if(!response.ok) throw new Error(body.error??"Settings load failed");
    const amount=Number(body.bookingFeeRupees);
    if(!Number.isFinite(amount)) throw new Error("Platform booking fee is unavailable.");
    setFeeValue(amount.toFixed(2).replace(/\.00$/,""));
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

  useEffect(()=>{void refresh();},[refresh]);
  useEffect(()=>{
    const loadPending=async()=>{
      try{
        const response=await fetch("/api/admin/records?type=doctor_settlements&limit=100",{cache:"no-store"});
        if(!response.ok)return;
        const body=await response.json();
        setPendingSettlementCount((body.records??[]).filter((row:RecordRow)=>row.status==="requested"||row.status==="processing").length);
      }catch{/* keep the last known count */}
    };
    void loadPending();
    const timer=window.setInterval(()=>void loadPending(),10000);
    return()=>window.clearInterval(timer);
  },[]);

  useEffect(()=>{
    if(active!=="doctor_settlements")return;
    const timer=window.setInterval(()=>{void loadRecords("doctor_settlements",query);},10000);
    return()=>window.clearInterval(timer);
  },[active,query,loadRecords]);

  useEffect(()=>{
    if(active!=="doctors"&&active!=="clinics")return;
    const timer=window.setInterval(()=>{void loadRecords(active,query);},10000);
    return()=>window.clearInterval(timer);
  },[active,query,loadRecords]);

  async function changeStatus(row:RecordRow,status:string) {
    const id=String(row.id??"");
    if(!id) return;
    const endpoint=active==="doctors"?"doctors":active==="patients"?"patients":"appointments";
    if(!["doctors","patients","appointments"].includes(active)) return;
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
    try { const response=await fetch(`/api/admin/doctors/${id}`,{cache:"no-store"}); const body=await response.json(); if(!response.ok) throw new Error(body.error??"Doctor details could not be loaded"); setDoctorDetail(body); setClinicFeeInputs(Object.fromEntries((body.clinics??[]).map((c:any)=>[c.id,c.platform_fee_override_paise==null?"":String(Number(c.platform_fee_override_paise)/100)]))); }
    catch(e) {setError(e instanceof Error?e.message:"Doctor details could not be loaded");}
    finally {setLoadingDoctor(false);}
  }

  async function editClinicPlatformFee(row:RecordRow) {
    const id=String(row.id??"");if(!id)return;
    const current=row.platform_fee_override_paise==null?"":String(Number(row.platform_fee_override_paise)/100);
    const raw=window.prompt("Set fixed Vistraro platform fee for this clinic (₹0–₹1,000):",current);
    if(raw===null)return;
    const amount=Number(raw);
    if(!raw.trim()||!Number.isFinite(amount)||amount<0||amount>1000||Math.round(amount*100)!==amount*100){setError("Enter a valid clinic platform fee from ₹0 to ₹1,000.");return;}
    setBusy(true);setError("");
    try{
      const response=await fetch("/api/admin/clinics/"+encodeURIComponent(id),{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({platformFeeRupees:amount})});
      const body=await response.json();if(!response.ok)throw new Error(body.error??"Clinic fee update failed.");
      await loadRecords("clinics",query);
    }catch(e){setError(e instanceof Error?e.message:"Clinic fee update failed.");}
    finally{setBusy(false);}
  }

  async function saveClinicPlatformFee(clinicId:string) {
    const raw=clinicFeeInputs[clinicId]??"";
    const amount=Number(raw);
    if(!raw.trim()||!Number.isFinite(amount)||amount<0||amount>1000||Math.round(amount*100)!==amount*100){setError("Enter a clinic platform fee from ₹0 to ₹1,000, up to 2 decimal places.");return;}
    setSavingClinicFee(clinicId);setError("");
    try {
      const response=await fetch("/api/admin/clinics/"+encodeURIComponent(clinicId),{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({platformFeeRupees:amount})});
      const body=await response.json();if(!response.ok)throw new Error(body.error??"Clinic fee update failed.");
      setDoctorDetail((current:any)=>current?({...current,clinics:current.clinics.map((c:any)=>c.id===clinicId?({...c,platform_fee_override_paise:Math.round(amount*100)}):c)}):current);
    } catch(e){setError(e instanceof Error?e.message:"Clinic fee update failed.");}
    finally{setSavingClinicFee("");}
  }

  async function uploadSettlementReceipt(row:RecordRow,file:File|null) {
    const id=String(row.id??"");if(!id||!file)return;
    const form=new FormData();form.append("file",file);
    setBusy(true);setError("");
    try{
      const response=await fetch("/api/admin/doctor-settlements/"+encodeURIComponent(id)+"/receipt",{method:"POST",body:form});
      const body=await response.json();if(!response.ok)throw new Error(body.error??"Receipt upload failed");
      await loadRecords("doctor_settlements",query);
    }catch(e){setError(e instanceof Error?e.message:"Receipt upload failed");}
    finally{setBusy(false);}
  }

  async function processDoctorSettlement(row:RecordRow,status:"paid"|"rejected") {
    const id=String(row.id??"");
    if(!id)return;
    const paymentReference=status==="paid"?(window.prompt("Enter the UPI / bank transfer reference (UTR):","")??"").trim():"";
    if(status==="paid"&&!paymentReference)return;
    const adminNote=status==="rejected"?window.prompt("Reason for rejection (optional):","")??"": "";
    setBusy(true);setError("");
    try {
      const response=await fetch("/api/admin/doctor-settlements/"+encodeURIComponent(id),{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({status,paymentReference,adminNote})});
      const body=await response.json();
      if(!response.ok)throw new Error(body.error??"Settlement update failed");
      await loadRecords("doctor_settlements",query);
    } catch(e) {setError(e instanceof Error?e.message:"Settlement update failed");}
    finally {setBusy(false);}
  }

  async function saveFee() {
    const amount=Number(feeValue);
    if(!Number.isFinite(amount)||amount<0||amount>1000||Math.round(amount*100)!==amount*100){setError("Enter a valid amount from ₹0 to ₹1,000 (maximum 2 decimal places).");return;}
    setSavingFee(true);setError("");
    try {
      const response=await fetch("/api/admin/settings",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({bookingFeeRupees:amount})});
      const body=await response.json();
      if(!response.ok) throw new Error(body.error??"Platform fee save failed");
      const saved=Number(body.bookingFeeRupees);setSavedFee(saved);setFeeValue(String(saved));
    } catch(e) {setError(e instanceof Error?e.message:"Platform fee save failed");}
    finally {setSavingFee(false);}
  }

  async function signOut() {
    const url=SUPABASE_URL;
    const key=SUPABASE_PUBLISHABLE_KEY;
    if(url&&key) await createBrowserClient(url,key).auth.signOut();
    window.location.href="/admin/login";
  }

  const title=sections.find(s=>s.key===active)?.label??"Overview";
  const headers=records.length?Object.keys(records[0]):[];
  return <div className="shell">
    <aside className={"sidebar "+(mobile?"open":"")}>
      <div className="brand"><span className="brandmark"><svg viewBox="0 0 40 40" aria-hidden="true"><path d="M5 8h10l7 18 7-18h8L24 34h-5z" fill="currentColor"/><path d="M17 13h6v5h5v6h-5v5h-6v-5h-5v-6h5z" fill="#fff"/></svg></span><span>VISTRARO<small>ROOT CONTROL // ADMIN</small></span></div>
      <div className="workspace"><ShieldCheck size={16}/> SECURE WORKSPACE <ChevronDown size={14}/></div>
      <nav>{sections.map(s=><button key={s.key} className={"navlink "+(active===s.key?"selected":"")} onClick={()=>{setActive(s.key);setMobile(false);setQuery("");}}><s.icon size={17}/><span>{s.label}</span></button>)}</nav>
      <div className="sidebottom"><div className="secure"><ShieldCheck size={17}/><span><b>Owner-only access</b><small>Server verified</small></span></div><button className="navlink" onClick={signOut}><LogOut size={17}/>Sign out</button></div>
    </aside>
    <main>
      <header className="topbar"><button className="menubtn" onClick={()=>setMobile(!mobile)}><Menu/></button><div className="crumb">Vistraro <span>/</span> <b>{title}</b></div><div className="topright"><div className="search"><Search size={15}/><input placeholder="Search clinics, doctors, bookings…" value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&active!=="dashboard")void loadRecords(active,query);}}/></div><button className="bell" title="Doctor settlement requests" onClick={()=>setActive("doctor_settlements")}><ShieldCheck size={18}/>{pendingSettlementCount>0&&<span>{pendingSettlementCount}</span>}</button></div></header>
      <div className="content"><div className="system-strip"><span><i className="pulse-dot"/> SYSTEM ONLINE</span><span>VIStraro // SECURE CONTROL NODE</span><span>ENCRYPTED SESSION</span></div>
        <div className="heading"><div><label>◈ PLATFORM CONTROL CENTER / ROOT ACCESS</label><h1>{title}</h1><p>{active==="dashboard"?"Live platform data from the Vistraro database.":active==="payments"?"Track patient payments collected into the Vistraro merchant account.":active==="doctor_settlements"?"Urgent manual payout requests. Transfer funds from your merchant account and record the UTR here.":active==="settlements"?"Legacy Cashfree vendor settlement records.":"Manage real platform records. Changes are recorded in the admin audit log."}</p></div><button className="date" onClick={()=>void refresh()}>{busy?"Refreshing…":"↻ Refresh data"}</button></div>
        {error&&<div className="notice"><b>Request error</b><p>{error}</p></div>}
        {active==="dashboard"&&overview&&<><div className="stats">
          {[[Stethoscope,"Total doctors",overview.doctors],[Users,"Registered patients",overview.patients],[CalendarDays,"Appointments",overview.appointments],[CreditCard,"Total revenue",money(overview.totalRevenuePaise)]].map(([Icon,label,value]:any)=><div className="stat" key={label}><div className="stathead">{label}<span><Icon size={18}/></span></div><strong>{value}</strong><small className="growth">{label==="Total doctors"?overview.pendingDoctors+" pending verification":"Live database total"}</small></div>)}
        </div><div className="dashgrid"><section className="panel revenue"><div className="panelhead"><h2>Revenue breakdown</h2></div><div className="revenueitem"><span>Booking fees collected</span><b>{money(overview.bookingRevenuePaise)}</b></div><div className="revenueitem"><span>Doctor registrations</span><b>{money(overview.registrationRevenuePaise)}</b></div><div className="revenueitem"><span>All-time revenue</span><b>{money(overview.totalRevenuePaise)}</b></div><p className="hint">Only payments marked paid are included. Values are read from the payments table.</p></section><section className="panel"><div className="panelhead"><h2>Recent admin activity</h2></div>{overview.recentActivity.map(log=><div className="doctorrow" key={log.id}><Activity size={17}/><span><b>{log.action}</b><small>{log.target_table??"Platform"} · {log.target_id??"—"} · {date(log.created_at)}</small></span></div>)}{overview.recentActivity.length===0&&<p className="hint">No admin actions recorded yet.</p>}</section></div></>}
        {active==="settings"&&<section className="panel" style={{maxWidth:720}}><div className="panelhead"><h2>Platform booking fee</h2><span className="muted">Global setting</span></div><p className="hint" style={{padding:0}}>This fee is charged to the patient separately from the doctor consultation fee. It is controlled only by the Super Admin and applies to new bookings across the web and QR booking flow.</p><label style={{display:"block",fontSize:11,margin:"18px 0 7px",color:"#9bd9d0"}}>Booking fee (INR)</label><div style={{display:"flex",gap:10,alignItems:"center",flexWrap:"wrap"}}><span style={{fontSize:22,color:"#00e5b0"}}>₹</span><input type="number" min="0" max="1000" step="0.01" value={feeValue} onChange={e=>setFeeValue(e.target.value)} style={{background:"#07121a",border:"1px solid #1b3b43",borderRadius:7,padding:"12px",color:"#eafff9",width:180}}/><button className="date" disabled={savingFee||!feeValue.trim()||Number(feeValue)===savedFee} onClick={()=>void saveFee()}>{savingFee?"Saving…":"Save platform fee"}</button></div><p className="hint" style={{padding:"12px 0 0"}}>Current saved fee: <b style={{color:"#00e5b0"}}>{money(Math.round(savedFee*100))}</b></p></section>}
        {active!=="dashboard"&&active!=="settings"&&<section className="panel tablepanel"><div className="panelhead"><h2>{title} records</h2><span className="muted">{records.length} loaded</span></div>{busy&&<p className="hint">Loading records…</p>}{!busy&&records.length===0&&<p className="hint">No records found. Confirm the database has been initialized and contains records.</p>}{records.length>0&&<div className="table-wrap"><table><thead><tr>{headers.map(h=><th key={h}>{h.replaceAll("_"," ").toUpperCase()}</th>)}{["doctors","patients","appointments","doctor_settlements","clinics"].includes(active)&&<th>ACTIONS</th>}</tr></thead><tbody>{records.map((row,i)=><tr key={String(row.id??i)}>{headers.map(h=><td key={h}>{h==="created_at"||h==="starts_at"||h==="requested_at"?date(row[h]):h==="amount_paise"||h==="booking_fee_paise"||h==="consultation_fee_paise"||h==="platform_fee_override_paise"?money(Number(row[h]??0)):h==="doctors"?String((row[h] as any)?.full_name??"—")+" · "+String((row[h] as any)?.phone??""):h==="payout_details_snapshot"?<div style={{display:"grid",gap:5,minWidth:180}}>{(row[h] as any)?.payout_method==="bank"?<><span>Bank: {String((row[h] as any)?.bank_name??"—")}</span><span>A/C: {String((row[h] as any)?.bank_account_number??"—")}</span><span>IFSC: {String((row[h] as any)?.ifsc_code??"—")}</span><button type="button" onClick={()=>void navigator.clipboard.writeText(String((row[h] as any)?.bank_account_number??""))}>Copy account</button><button type="button" onClick={()=>void navigator.clipboard.writeText(String((row[h] as any)?.ifsc_code??""))}>Copy IFSC</button></>:<><span>UPI: {String((row[h] as any)?.upi_vpa??"—")}</span><button type="button" onClick={()=>void navigator.clipboard.writeText(String((row[h] as any)?.upi_vpa??""))}>Copy UPI</button></>}</div>:typeof row[h]==="boolean"?String(row[h]):String(row[h]??"—")}</td>)}{["doctors","patients","appointments","doctor_settlements","clinics"].includes(active)&&<td><div className="quick">{active==="clinics"?<button disabled={busy} onClick={()=>void editClinicPlatformFee(row)}>Edit platform fee</button>:active==="doctor_settlements"?<><label style={{display:"inline-flex",alignItems:"center",gap:6,cursor:"pointer"}}>Upload receipt<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} style={{maxWidth:150}} onChange={e=>{void uploadSettlementReceipt(row,e.target.files?.[0]??null);e.currentTarget.value="";}}/></label>{row.receiptUrl&&<a href={String(row.receiptUrl)} target="_blank" rel="noreferrer">View receipt</a>}{row.status!=="paid"&&row.status!=="rejected"&&<><button disabled={busy} onClick={()=>void processDoctorSettlement(row,"paid")}>Mark paid</button><button disabled={busy} onClick={()=>void processDoctorSettlement(row,"rejected")}>Reject</button></>}</>:<>{(active==="doctors"?["verified","rejected","suspended"]:active==="patients"?["active","suspended","blocked"]:["confirmed","completed","cancelled"]).map(status=><button key={status} disabled={busy} onClick={()=>void changeStatus(row,status)}>{status}</button>)}{active==="doctors"&&<button disabled={loadingDoctor} onClick={()=>void openDoctor(String(row.id))}><Eye size={13}/> View docs</button>}</>}</div></td>}</tr>)}</tbody></table></div>}</section>}
        {doctorDetail&&<div className="modal-backdrop" role="presentation" onClick={()=>setDoctorDetail(null)}><section className="review-modal" role="dialog" aria-modal="true" aria-label="Doctor application review" onClick={e=>e.stopPropagation()}><div className="panelhead"><h2>Doctor application review</h2><button onClick={()=>setDoctorDetail(null)}>Close ×</button></div><div className="review-grid">{Object.entries(doctorDetail.doctor??{}).filter(([k,v])=>v!==null&&v!==""&&!["auth_user_id"].includes(k)).map(([k,v])=><div className="review-field" key={k}><small>{k.replaceAll("_"," ")}</small><b>{String(v)}</b></div>)}</div><h3>Clinic pricing & booking settings</h3>{(doctorDetail.clinics??[]).map((c:any)=><div className="review-field" key={c.id}><b>{c.name}</b><span>{[c.address,c.city,c.state,c.postal_code].filter(Boolean).join(", ")}</span><small>Consultation fee: {money(Number(c.consultation_fee_paise??0))} · Current platform override: {c.platform_fee_override_paise==null?"Global default":money(Number(c.platform_fee_override_paise))}</small><div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap",marginTop:8}}><label style={{fontSize:12}}>Platform fee ₹</label><input aria-label={"Platform fee for "+c.name} type="number" min="0" max="1000" step="0.01" value={clinicFeeInputs[c.id]??""} onChange={e=>setClinicFeeInputs(v=>({...v,[c.id]:e.target.value}))} placeholder="Set fixed fee" style={{width:130,padding:9,borderRadius:8,border:"1px solid #355",background:"#07121a",color:"#fff"}}/><button className="date" disabled={savingClinicFee===c.id||!(clinicFeeInputs[c.id]??"").trim()} onClick={()=>void saveClinicPlatformFee(c.id)}>{savingClinicFee===c.id?"Saving…":"Save clinic fee"}</button></div><small>{c.booking_mode==="queue"?"Live token queue":"Fixed appointment slots"} · {c.opening_time??"—"} to {c.closing_time??"—"} · Slot: {c.slot_minutes??"—"} min · QR: {c.qr_slug??"—"}</small></div>)}<h3>Verification documents</h3>{(doctorDetail.documents??[]).map((d:any)=><div className="review-field" key={d.id}><b>{d.document_type.replaceAll("_"," ")}</b><span>{d.original_file_name} · {d.review_status??"pending review"}</span>{d.signedUrl?<><a href={d.signedUrl} target="_blank" rel="noreferrer">View / download document</a>{/\\.(png|jpe?g|webp)$/i.test(d.original_file_name??"")&&<img src={d.signedUrl} alt={d.document_type} style={{display:"block",maxWidth:"100%",maxHeight:260,objectFit:"contain",borderRadius:10,marginTop:10,background:"#f5f7fa"}}/>}</>:<small>Document link unavailable</small>}</div>)}<h3>Clinic holidays</h3>{(doctorDetail.holidays??[]).map((h:any)=><div className="review-field" key={h.id}><b>{h.holiday_date}</b><span>{h.reason??"Clinic closed"}</span></div>)}<h3>Weekly schedules</h3>{(doctorDetail.schedules??[]).map((s:any)=><div className="review-field" key={s.id}><b>Weekday {s.weekday}</b><span>{s.start_time} – {s.end_time} · {s.slot_minutes} min · {s.is_available?"Available":"Unavailable"}</span></div>)}<h3>Upcoming / recent appointments</h3>{(doctorDetail.appointments??[]).map((a:any)=><div className="review-field" key={a.id}><b>{a.booking_code} · {a.status}</b><span>{date(a.starts_at)} · Consultation {money(Number(a.consultation_fee_paise??0))} · Platform {money(Number(a.booking_fee_paise??0))}</span></div>)}<div className="review-actions"><button onClick={async()=>{await changeStatus({id:doctorDetail.doctor.id},"verified");setDoctorDetail(null);}}>Approve application</button><button onClick={async()=>{await changeStatus({id:doctorDetail.doctor.id},"rejected");setDoctorDetail(null);}}>Reject application</button><button onClick={async()=>{await changeStatus({id:doctorDetail.doctor.id},"suspended");setDoctorDetail(null);}}>Suspend doctor</button></div></section></div>}
        <footer>© 2026 Vistraro <span>Owner Console · Secure Operations</span></footer>
      </div>
    </main>
  </div>;
}
