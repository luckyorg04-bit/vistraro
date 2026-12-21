"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";
import { Activity, CalendarDays, ChevronDown, CreditCard, Eye, LayoutDashboard, LogOut, Menu, Search, ShieldCheck, Stethoscope, Users } from "lucide-react";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "@/lib/supabase-config";

type Overview = {
  doctors: number; patients: number; appointments: number; pendingDoctors: number;
  bookingRevenuePaise: number; registrationRevenuePaise: number; totalRevenuePaise: number;
  appointmentStatusCounts?: Record<string,number>;
  topDoctors?: Array<{name:string;count:number}>;
  topCities?: Array<{name:string;count:number}>;
  dailyBookings?: Array<{date:string;count:number}>;
  recentActivity: Array<{id:number;action:string;target_table:string|null;target_id:string|null;created_at:string}>;
};
type RecordRow = Record<string, string | number | boolean | null>;

const sections = [
  { key:"dashboard", label:"Overview", icon:LayoutDashboard },
  { key:"doctors", label:"Doctors", icon:Stethoscope },
  { key:"patients", label:"Patients", icon:Users },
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
  const [appointmentDate,setAppointmentDate]=useState("");
  const [appointmentDoctor,setAppointmentDoctor]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [mobile,setMobile]=useState(false);
  const [darkTheme,setDarkTheme]=useState(false);
  useEffect(()=>{setDarkTheme(localStorage.getItem("vistraro-admin-theme")==="dark");},[]);
  useEffect(()=>{document.documentElement.dataset.adminTheme=darkTheme?"dark":"light";localStorage.setItem("vistraro-admin-theme",darkTheme?"dark":"light");},[darkTheme]);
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
  const [sortKey,setSortKey]=useState("");
  const [sortDirection,setSortDirection]=useState<"asc"|"desc">("desc");
  const [page,setPage]=useState(1);
  const [pageSize,setPageSize]=useState(25);
  const [hiddenColumns,setHiddenColumns]=useState<string[]>([]);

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

  const title=sections.find(s=>s.key===active)?.label??"Overview";
  const visibleRecords=active==="appointments"?records.filter(row=>(!appointmentDate||String(row.service_date??row.starts_at??"").slice(0,10)===appointmentDate)&&(!appointmentDoctor||String((row.doctors as any)?.full_name??"").toLowerCase().includes(appointmentDoctor.toLowerCase()))):records;
  const headers=visibleRecords.length?Object.keys(visibleRecords[0]).filter(h=>h!=="doctors"):[];
  const orderedRecords=[...visibleRecords].sort((a,b)=>{
    if(!sortKey)return 0;
    const av=a[sortKey],bv=b[sortKey];
    const an=typeof av==="number"?av:Number.NaN,bn=typeof bv==="number"?bv:Number.NaN;
    const cmp=Number.isFinite(an)&&Number.isFinite(bn)?an-bn:String(av??"").localeCompare(String(bv??""),undefined,{numeric:true,sensitivity:"base"});
    return sortDirection==="asc"?cmp:-cmp;
  });
  const pageCount=Math.max(1,Math.ceil(orderedRecords.length/pageSize));
  const pageRecords=orderedRecords.slice((page-1)*pageSize,page*pageSize);
  function exportRecords(){
    if(!visibleRecords.length)return;
    const csv=[headers.join(","),...visibleRecords.map(row=>headers.map(h=>{const v=row[h];const raw=v===null||v===undefined?"":typeof v==="object"?JSON.stringify(v):String(v);return '"'+raw.replaceAll('"','""')+'"';}).join(","))].join("\\r\\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
    const link=document.createElement("a");link.href=url;link.download="vistraro-"+active+"-"+new Date().toISOString().slice(0,10)+".csv";link.click();URL.revokeObjectURL(url);
  }
  return <div className="shell">
    {mobile&&<button className="mobile-scrim" aria-label="Close navigation" onClick={()=>setMobile(false)}/>}
    <aside className={"sidebar "+(mobile?"open":"")}>
      <div className="brand"><span className="brandmark"><svg viewBox="0 0 40 40" aria-hidden="true"><path d="M5 8h10l7 18 7-18h8L24 34h-5z" fill="currentColor"/><path d="M17 13h6v5h5v6h-5v5h-6v-5h-5v-6h5z" fill="#fff"/></svg></span><span>VISTRARO<small>ROOT CONTROL // ADMIN</small></span></div>
      <div className="workspace"><ShieldCheck size={16}/> SECURE WORKSPACE <ChevronDown size={14}/></div>
      <nav>{sections.map(s=><button key={s.key} className={"navlink "+(active===s.key?"selected":"")} onClick={()=>{setActive(s.key);setMobile(false);setQuery("");}}><s.icon size={17}/><span>{s.label}</span></button>)}</nav>
      <div className="sidebottom"><div className="secure"><ShieldCheck size={17}/><span><b>Owner-only access</b><small>Server verified</small></span></div><button className="navlink" onClick={signOut}><LogOut size={17}/>Sign out</button></div>
    </aside>
    <main>
      <header className="topbar"><button className="menubtn" onClick={()=>setMobile(!mobile)}><Menu/></button><div className="crumb">Vistraro <span>/</span> <b>{title}</b></div><div className="topright"><div className="search"><Search size={15}/><input placeholder="Search doctors, bookings, payments…" value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&active!=="dashboard")void loadRecords(active,query);}}/></div><button className="date" type="button" aria-label={darkTheme?"Switch to light theme":"Switch to dark theme"} onClick={()=>setDarkTheme(v=>!v)}>{darkTheme?"☀ Light":"☾ Dark"}</button><button className="bell" title="Settlement notifications" onClick={()=>setActive("notifications")} style={{position:"relative"}}><ShieldCheck size={18}/>{notificationCount>0&&<span style={{position:"absolute",top:-5,right:-5,minWidth:17,height:17,borderRadius:99,background:"#dc2626",color:"#fff",fontSize:10,fontWeight:700,display:"grid",placeItems:"center",padding:"0 4px"}}>{notificationCount}</span>}</button></div></header>
      <div className="content"><div className="system-strip"><span><i className="pulse-dot"/> SYSTEM ONLINE</span><span>VIStraro // SECURE CONTROL NODE</span><span>ENCRYPTED SESSION</span></div>
        <div className="heading"><div><label>◈ PLATFORM CONTROL CENTER / ROOT ACCESS</label><h1>{title}</h1><p>{active==="dashboard"?"Live platform data from the Vistraro database.":active==="payments"?"Track patient payments, consultation amounts and platform fees.":active==="doctor-settlements"?"Review manual UPI and bank settlement requests submitted by doctors.":active==="notifications"?"Admin alerts generated when doctors request settlement.":"Manage real platform records. Changes are recorded in the admin audit log."}</p></div><button className="date" onClick={()=>void refresh()}>{busy?"Refreshing…":"↻ Refresh data"}</button></div>
        {error&&<div className="notice"><b>Request error</b><p>{error}</p></div>}
        {active==="dashboard"&&overview&&<><div className="stats">
          {[[Stethoscope,"Total doctors",overview.doctors],[CalendarDays,"Appointments",overview.appointments],[Activity,"Unique patients",overview.patients??0],[CreditCard,"Total revenue",money(overview.totalRevenuePaise)]].map(([Icon,label,value]:any)=><div className="stat" key={label}><div className="stathead">{label}<span><Icon size={18}/></span></div><strong>{value}</strong><small className="growth">{label==="Total doctors"?overview.pendingDoctors+" pending verification":"Live database total"}</small></div>)}
        </div><section className="panel" style={{marginBottom:16}}>
          <div className="panelhead"><h2>Operational analytics</h2><span className="muted">Derived from latest 5,000 appointments</span></div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:18}}>
            <div><b>Bookings · recent days</b><div style={{display:"flex",alignItems:"end",gap:8,height:120,paddingTop:12}}>{(overview.dailyBookings??[]).map(item=>(<div key={item.date} title={item.date+": "+item.count} style={{flex:1,display:"grid",gap:5,justifyItems:"center"}}><span style={{fontSize:10,color:"var(--muted)"}}>{item.count}</span><div style={{width:"100%",height:Math.max(5,item.count/Math.max(1,...(overview.dailyBookings??[]).map(x=>x.count))*82),background:"linear-gradient(180deg,#20b99a,#2563eb)",borderRadius:"5px 5px 0 0"}}/><small className="muted">{item.date.slice(5)}</small></div>))}{(overview.dailyBookings??[]).length===0&&<span className="muted">No booking history available.</span>}</div></div>
            <div><b>Appointment status</b><div style={{display:"grid",gap:8,marginTop:12}}>{Object.entries(overview.appointmentStatusCounts??{}).map(([status,count])=>(<div key={status} style={{display:"flex",justifyContent:"space-between",gap:8}}><span>{status.replaceAll("_"," ")}</span><b>{count}</b></div>))}{Object.keys(overview.appointmentStatusCounts??{}).length===0&&<span className="muted">No status data.</span>}</div></div>
            <div><b>Top doctors by bookings</b><div style={{display:"grid",gap:8,marginTop:12}}>{(overview.topDoctors??[]).map(item=>(<div key={item.name} style={{display:"flex",justifyContent:"space-between",gap:8}}><span>{item.name}</span><b>{item.count}</b></div>))}{(overview.topDoctors??[]).length===0&&<span className="muted">No doctor activity yet.</span>}</div></div>
            <div><b>Top cities</b><div style={{display:"grid",gap:8,marginTop:12}}>{(overview.topCities??[]).map(item=>(<div key={item.name} style={{display:"flex",justifyContent:"space-between",gap:8}}><span>{item.name}</span><b>{item.count}</b></div>))}{(overview.topCities??[]).length===0&&<span className="muted">No city data.</span>}</div></div>
          </div>
        </section><div className="dashgrid"><section className="panel revenue"><div className="panelhead"><h2>Revenue breakdown</h2></div><div className="revenueitem"><span>Booking fees collected</span><b>{money(overview.bookingRevenuePaise)}</b></div><div className="revenueitem"><span>Doctor registrations</span><b>{money(overview.registrationRevenuePaise)}</b></div><div className="revenueitem"><span>All-time revenue</span><b>{money(overview.totalRevenuePaise)}</b></div><p className="hint">Only payments marked paid are included. Values are read from the payments table.</p></section><section className="panel"><div className="panelhead"><h2>Recent admin activity</h2></div>{overview.recentActivity.map(log=><div className="doctorrow" key={log.id}><Activity size={17}/><span><b>{log.action}</b><small>{log.target_table??"Platform"} · {log.target_id??"—"} · {date(log.created_at)}</small></span></div>)}{overview.recentActivity.length===0&&<p className="hint">No admin actions recorded yet.</p>}</section></div></>}
        {active==="settings"&&<section className="panel" style={{maxWidth:720}}><div className="panelhead"><h2>Platform booking fee</h2><span className="muted">Global setting</span></div><p className="hint" style={{padding:0}}>This fee is charged to the patient separately from the doctor consultation fee. It is controlled only by the Super Admin and applies to new bookings across the web and QR booking flow.</p><label style={{display:"block",fontSize:11,margin:"18px 0 7px",color:"#9bd9d0"}}>Booking fee (INR)</label><div style={{display:"flex",gap:10,alignItems:"center",flexWrap:"wrap"}}><span style={{fontSize:22,color:"#00e5b0"}}>₹</span><input type="number" min="0" max="1000" step="0.01" value={feeValue} onChange={e=>{feeDraftRef.current.value=e.target.value;setFeeValue(e.target.value);}} style={{background:"#07121a",border:"1px solid #1b3b43",borderRadius:7,padding:"12px",color:"#eafff9",width:180}}/><button className="date" disabled={savingFee||!feeValue.trim()||Number(feeValue)===savedFee} onClick={()=>void saveFee()}>{savingFee?"Saving…":"Save platform fee"}</button></div><p className="hint" style={{padding:"12px 0 0"}}>Current saved fee: <b style={{color:"#00e5b0"}}>{money(Math.round(savedFee*100))}</b></p></section>}
        {active!=="dashboard"&&active!=="settings"&&active!=="doctor-settlements"&&<section className="panel tablepanel"><div className="panelhead"><h2>{active==="doctor-settlements"?"Manual doctor payout requests":active==="notifications"?"Doctor settlement alerts":title+" records"}</h2><span className="muted">{visibleRecords.length} loaded</span></div>
          {active!=="doctor-settlements"&&<div className="table-tools" style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap",marginBottom:12}}>
            <button className="date" type="button" onClick={exportRecords} disabled={!visibleRecords.length}>Export CSV</button>
            <label className="muted">Rows <select value={pageSize} onChange={e=>{setPageSize(Number(e.target.value));setPage(1);}}><option value={10}>10</option><option value={25}>25</option><option value={50}>50</option><option value={100}>100</option></select></label>
            <label className="muted">Sort <select value={sortKey} onChange={e=>{setSortKey(e.target.value);setPage(1);}}><option value="">Default order</option>{headers.map(h=><option key={h} value={h}>{h.replaceAll("_"," ")}</option>)}</select></label>
            <button className="date" type="button" onClick={()=>setSortDirection(v=>v==="asc"?"desc":"asc")}>{sortDirection==="asc"?"Ascending ↑":"Descending ↓"}</button>
            <details><summary className="date" style={{cursor:"pointer"}}>Columns</summary><div style={{display:"grid",gap:6,padding:10,background:"var(--panel)",border:"1px solid var(--line)",borderRadius:8}}>{headers.map(h=><label key={h} style={{display:"flex",gap:6,alignItems:"center"}}><input type="checkbox" checked={!hiddenColumns.includes(h)} onChange={e=>setHiddenColumns(v=>e.target.checked?v.filter(x=>x!==h):[...v,h])}/>{h.replaceAll("_"," ")}</label>)}</div></details>
          </div>}{active==="appointments"&&<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:10,marginBottom:16}}><label style={{display:"grid",gap:6,fontSize:11,color:"var(--muted)"}}>Service date<input type="date" value={appointmentDate} onChange={e=>setAppointmentDate(e.target.value)} style={{padding:10,border:"1px solid var(--line)",borderRadius:8,color:"var(--ink)",background:"#fff"}}/></label><label style={{display:"grid",gap:6,fontSize:11,color:"var(--muted)"}}>Doctor filter<input value={appointmentDoctor} onChange={e=>setAppointmentDoctor(e.target.value)} placeholder="Search doctor name" style={{padding:10,border:"1px solid var(--line)",borderRadius:8,color:"var(--ink)",background:"#fff"}}/></label><button className="date" onClick={()=>{setAppointmentDate("");setAppointmentDoctor("");}}>Clear filters</button></div>}{busy&&<p className="hint">Loading records…</p>}{!busy&&records.length===0&&<p className="hint">No records found. Confirm the database has been initialized and contains records.</p>}{visibleRecords.length>0&&<div className="table-wrap"><table><thead><tr>{headers.filter(h=>!hiddenColumns.includes(h)).map(h=><th key={h} onClick={()=>{setSortKey(h);setSortDirection(v=>sortKey===h&&v==="asc"?"desc":"asc");}} style={{cursor:"pointer"}}>{h.replaceAll("_"," ").toUpperCase()} {sortKey===h?(sortDirection==="asc"?"↑":"↓"):"↕"}</th>)}{active==="appointments"&&<th>DOCTOR</th>}{["doctors","patients","appointments"].includes(active)&&<th>ACTIONS</th>}</tr></thead><tbody>{pageRecords.map((row,i)=><tr key={String(row.id??i)}>{headers.filter(h=>!hiddenColumns.includes(h)).map(h=><td key={h}>{h==="created_at"||h==="starts_at"?date(row[h]):h==="amount_paise"||h==="booking_fee_paise"?money(Number(row[h]??0)):typeof row[h]==="boolean"?String(row[h]):String(row[h]??"—")}</td>)}{active==="appointments"&&<td>{String((row.doctors as any)?.full_name??"—")}</td>}{["doctors","appointments"].includes(active)&&<td><div className="quick">{(active==="doctors"?["verified","rejected","suspended"]:active==="patients"?["active","suspended","blocked"]:["confirmed","completed","cancelled"]).map(status=><button key={status} disabled={busy} onClick={()=>void changeStatus(row,status)}>{status}</button>)}{active==="doctors"&&<button disabled={loadingDoctor} onClick={()=>void openDoctor(String(row.id))}><Eye size={13}/> View docs</button> }</div></td>}</tr>)}</tbody></table></div>}
          {active!=="doctor-settlements"&&visibleRecords.length>0&&<div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap",paddingTop:14}}><span className="muted">Page {page} of {pageCount} · Showing {Math.min(visibleRecords.length,(page-1)*pageSize+1)}–{Math.min(visibleRecords.length,page*pageSize)} of {visibleRecords.length}</span><div style={{display:"flex",gap:8}}><button className="date" disabled={page<=1} onClick={()=>setPage(v=>Math.max(1,v-1))}>Previous</button><button className="date" disabled={page>=pageCount} onClick={()=>setPage(v=>Math.min(pageCount,v+1))}>Next</button></div></div>}
        </section>}
        {active==="doctor-settlements"&&<section className="panel tablepanel"><div className="panelhead"><h2>Doctor payout requests</h2><span className="muted">{records.length} loaded</span></div>{busy&&<p className="hint">Refreshing settlement requests…</p>}{!busy&&records.length===0&&<p className="hint">No doctor settlement requests found.</p>}<div style={{display:"grid",gap:14}}>{records.map((row,i)=>{const id=String(row.id??i);const doctor=(row.doctors??{}) as Record<string,any>;const payout=(row.payout_details_snapshot??{}) as Record<string,any>;const method=String(payout.payout_method??"upi");const status=String(row.status??"requested");const hasReceipt=Boolean(row.receipt_path);return <article key={id} className="review-field" style={{padding:16,border:"1px solid #1b3b43",borderRadius:12,display:"grid",gap:9}}><div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}><b>{doctor.full_name??"Doctor"} · {money(Number(row.amount_paise??0))}</b><span className="muted">{status.toUpperCase()}</span></div><small>{doctor.phone??"—"} · Requested {date(row.requested_at)}</small>{method==="bank"?<><div>Bank: <b>{payout.bank_name??"—"}</b> · Holder: {payout.account_holder_name??"—"}</div><div>A/C: <b>{payout.bank_account_number??"—"}</b> · IFSC: {payout.ifsc_code??"—"}</div><button className="date" style={{width:"fit-content"}} onClick={()=>void navigator.clipboard.writeText(String(payout.bank_account_number??""))}>Copy account number</button></>:<><div>UPI ID: <b>{payout.upi_vpa??payout.payout_upi_vpa??"—"}</b></div><button className="date" style={{width:"fit-content"}} onClick={()=>void navigator.clipboard.writeText(String(payout.upi_vpa??payout.payout_upi_vpa??""))}>Copy UPI ID</button></>}<div>PAN: <b>{payout.pan_number??"—"}</b></div>{row.receipt_url&&<a href={String(row.receipt_url)} target="_blank" rel="noreferrer">View uploaded payment receipt</a>}{status!=="paid"&&status!=="rejected"&&<><input type="text" placeholder="Bank / UPI UTR reference (optional if receipt uploaded)" value={settlementRefs[id]??String(row.payment_reference??"")} onChange={e=>setSettlementRefs(prev=>({...prev,[id]:e.target.value}))} style={{background:"#07121a",border:"1px solid #1b3b43",borderRadius:7,padding:11,color:"#eafff9",width:"100%"}}/><div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}><label className="date" style={{cursor:"pointer"}}>{uploadingReceiptId===id?"Uploading…":hasReceipt?"Replace receipt image":"Upload receipt image"}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploadingReceiptId===id} onChange={e=>{const file=e.target.files?.[0];if(file)void uploadSettlementReceipt(id,file);e.currentTarget.value="";}} style={{display:"none"}}/></label><button className="date" disabled={settlementActionId===id} onClick={()=>void processSettlement(id,"processing",hasReceipt)}>Mark processing</button><button className="date" disabled={settlementActionId===id} onClick={()=>void processSettlement(id,"rejected",hasReceipt)}>Reject</button><button className="date" disabled={settlementActionId===id||(!hasReceipt&&!String(settlementRefs[id]??row.payment_reference??"").trim())} onClick={()=>void processSettlement(id,"paid",hasReceipt)}>{settlementActionId===id?"Saving…":"Mark paid"}</button></div></>}{status==="paid"&&<b style={{color:"#00c18c"}}>Settlement completed · {String(row.payment_reference??"Receipt uploaded")}</b>}</article>})}</div></section>}
        {doctorDetail&&<div className="modal-backdrop" role="presentation" onClick={()=>setDoctorDetail(null)}><section className="review-modal" role="dialog" aria-modal="true" aria-label="Doctor application review" onClick={e=>e.stopPropagation()}><div className="panelhead"><h2>Doctor application review</h2><button onClick={()=>setDoctorDetail(null)}>Close ×</button></div><div className="review-grid">{Object.entries(doctorDetail.doctor??{}).filter(([k,v])=>v!==null&&v!==""&&!["auth_user_id"].includes(k)&&!k.startsWith("cashfree_")).map(([k,v])=><div className="review-field" key={k}><small>{k.replaceAll("_"," ")}</small><b>{String(v)}</b></div>)}</div><h3>Doctor platform fee</h3><div className="review-field"><small>{doctorFeeMode==="percentage"?"Percentage of consultation fee":"Fixed platform fee per booking (consultation fee is ₹0)"}</small><div style={{display:"flex",gap:10,alignItems:"center",flexWrap:"wrap"}}><select value={doctorFeeMode} disabled style={{background:"#07121a",border:"1px solid #1b3b43",borderRadius:7,padding:10,color:"#eafff9"}}><option value="percentage">Percentage</option><option value="fixed">Fixed ₹</option></select><input type="number" min="0" step="0.01" value={doctorFeeValue} onChange={e=>setDoctorFeeValue(e.target.value)} placeholder={doctorFeeMode==="percentage"?"e.g. 5":"e.g. 5"} style={{background:"#07121a",border:"1px solid #1b3b43",borderRadius:7,padding:10,color:"#eafff9",width:150}}/><button className="date" disabled={savingDoctorFee||!doctorFeeValue.trim()} onClick={()=>void saveDoctorFee()}>{savingDoctorFee?"Saving…":"Save doctor fee"}</button></div><small>Applies to new bookings for this doctor. Existing bookings are unchanged.</small></div><h3>Clinic details</h3>{(doctorDetail.clinics??[]).map((c:any)=><div className="review-field" key={c.id}><b>{c.name}</b><span>{[c.address,c.city,c.state,c.postal_code].filter(Boolean).join(", ")}</span><small>Consultation fee: {money(Number(c.consultation_fee_paise??0))} · {c.booking_mode==="queue"?"Live token queue":"Fixed appointment slots"} · {c.opening_time??"—"} to {c.closing_time??"—"} · Slot: {c.slot_minutes??"—"} min · QR: {c.qr_slug??"—"}</small></div>)}<h3>Verification documents</h3>{(doctorDetail.documents??[]).map((d:any)=><div className="review-field" key={d.id}><b>{d.document_type.replaceAll("_"," ")}</b><span>{d.original_file_name} · {d.review_status??"pending review"}</span>{d.signedUrl?<><a href={d.signedUrl} target="_blank" rel="noreferrer">View / download document</a>{/\\.(png|jpe?g|webp)$/i.test(d.original_file_name??"")&&<img src={d.signedUrl} alt={d.document_type} style={{display:"block",maxWidth:"100%",maxHeight:260,objectFit:"contain",borderRadius:10,marginTop:10,background:"#f5f7fa"}}/>}</>:<small>Document link unavailable</small>}</div>)}<h3>Clinic holidays</h3>{(doctorDetail.holidays??[]).map((h:any)=><div className="review-field" key={h.id}><b>{h.holiday_date}</b><span>{h.reason??"Clinic closed"}</span></div>)}<h3>Weekly schedules</h3>{(doctorDetail.schedules??[]).map((s:any)=><div className="review-field" key={s.id}><b>Weekday {s.weekday}</b><span>{s.start_time} – {s.end_time} · {s.slot_minutes} min · {s.is_available?"Available":"Unavailable"}</span></div>)}<h3>Upcoming / recent appointments</h3>{(doctorDetail.appointments??[]).map((a:any)=><div className="review-field" key={a.id}><b>{a.booking_code} · {a.status}</b><span>{date(a.starts_at)} · Consultation {money(Number(a.consultation_fee_paise??0))} · Platform {money(Number(a.booking_fee_paise??0))}</span></div>)}<div className="review-actions"><button onClick={async()=>{await changeStatus({id:doctorDetail.doctor.id},"verified");setDoctorDetail(null);}}>Approve application</button><button onClick={async()=>{await changeStatus({id:doctorDetail.doctor.id},"rejected");setDoctorDetail(null);}}>Reject application</button><button onClick={async()=>{await changeStatus({id:doctorDetail.doctor.id},"suspended");setDoctorDetail(null);}}>Suspend doctor</button></div></section></div>}
        <footer>© 2026 Vistraro <span>Owner Console · Secure Operations</span></footer>
      </div>
    </main>
  </div>;
}
