"use client";
// Shared feature controls are managed through the protected platform_features table.

import { useCallback, useEffect, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";
import { Activity, CalendarDays, ChevronDown, ClipboardList, CreditCard, Eye, LayoutDashboard, LogOut, Menu, Search, ShieldCheck, Stethoscope, Users, Puzzle } from "lucide-react";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "@/lib/supabase-config";

type Overview = {
  doctors: number; businesses: number; pendingBusinesses: number; patients: number; appointments: number; pendingDoctors: number;
  bookingRevenuePaise: number; registrationRevenuePaise: number; totalRevenuePaise: number;
  recentActivity: Array<{id:number;action:string;target_table:string|null;target_id:string|null;created_at:string}>;
};
type RecordRow = Record<string, string | number | boolean | null>;

const sections = [
  { key:"dashboard", label:"Overview", icon:LayoutDashboard },
  { key:"professionals", label:"Professionals", icon:Stethoscope },
  { key:"patients", label:"Patients", icon:Users },
  { key:"appointments", label:"Appointments", icon:CalendarDays },
  { key:"clinics", label:"Clinics & Booking", icon:ClipboardList },
  { key:"payments", label:"Payments", icon:CreditCard },
  { key:"settlements", label:"Vendor settlements", icon:CreditCard },
  { key:"activity", label:"Activity logs", icon:Activity },
  { key:"features", label:"Feature panel", icon:Puzzle },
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
  const [lightTheme,setLightTheme]=useState(false);
  useEffect(()=>{setLightTheme(localStorage.getItem("vistraro_admin_theme")==="light");},[]);
  function toggleTheme(){setLightTheme(value=>{const next=!value;localStorage.setItem("vistraro_admin_theme",next?"light":"hacker");return next;});}
  const [feeValue,setFeeValue]=useState("");
  const [savedFee,setSavedFee]=useState(0);
  const [savingFee,setSavingFee]=useState(false);
  const [features,setFeatures]=useState<Array<{feature_key:string;title:string;description:string;enabled:boolean;sort_order:number}>>([]);
  const [doctorDetail,setDoctorDetail]=useState<any>(null);
  const [loadingDoctor,setLoadingDoctor]=useState(false);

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

  const loadFeatures=useCallback(async()=>{
    const response=await fetch("/api/admin/features",{cache:"no-store"});
    const body=await response.json();
    if(response.status===401){window.location.assign("/admin/login?session=expired");return;}
    if(response.status===403){window.location.assign("/unauthorized");return;}
    if(!response.ok) throw new Error(body.error??"Feature controls load failed");
    setFeatures(body.features??[]);
  },[]);

  const refresh=useCallback(async()=>{
    setBusy(true);setError("");
    try {
      if(active==="dashboard") await loadOverview();
      else if(active==="settings") await loadSettings();
      else if(active==="features") await loadFeatures();
      else await loadRecords(active,query);
    } catch(e) {setError(e instanceof Error?e.message:"Unable to load data");}
    finally {setBusy(false);}
  },[active,query,loadOverview,loadRecords,loadSettings,loadFeatures]);

  useEffect(()=>{void refresh();},[refresh]);
  useEffect(() => {
    const marker = "vistraro_admin_tab_auth";
    if (sessionStorage.getItem(marker) !== "1") {
      createBrowserClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY).auth.signOut().finally(() => {
        window.location.replace("/admin/login?session=new-tab");
      });
      return;
    }
    const idleLimit = 15 * 60 * 1000;
    let lastActivity = Date.now();
    let locked = false;
    const lockSession = async () => {
      if (locked) return;
      locked = true;
      sessionStorage.removeItem(marker);
      await createBrowserClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY).auth.signOut();
      window.location.replace("/admin/login?session=locked");
    };
    const recordActivity = () => {
      if (Date.now() - lastActivity >= idleLimit) void lockSession();
      else lastActivity = Date.now();
    };
    const events = ["pointerdown", "keydown", "touchstart", "click"];
    events.forEach(event => window.addEventListener(event, recordActivity, { passive: true }));
    const timer = window.setInterval(() => {
      if (Date.now() - lastActivity >= idleLimit) void lockSession();
    }, 5000);
    return () => {
      events.forEach(event => window.removeEventListener(event, recordActivity));
      window.clearInterval(timer);
    };
  }, []);


  async function changeStatus(row:RecordRow,status:string) {
    const id=String(row.id??"");
    if(!id) return;
    const endpoint=active==="professionals"?(row.record_type==="business"?"business-accounts":"doctors"):active==="patients"?"patients":"appointments";
    if(!["professionals","patients","appointments"].includes(active)) return;
    setBusy(true);setError("");
    try {
      const response=endpoint==="business-accounts"?await fetch("/api/admin/business-accounts",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,action:status==="verified"?"approve_business":status==="rejected"?"reject_business":"suspend_business"})}):await fetch(`/api/admin/${endpoint}/${id}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({status})});
      const body=await response.json();
      if(!response.ok) throw new Error(body.error??"Update failed");
      await loadRecords(active,query);
      await loadOverview();
    } catch(e) {setError(e instanceof Error?e.message:"Update failed");}
    finally {setBusy(false);}
  }

  async function openDoctor(id:string) {
    setLoadingDoctor(true);setError("");
    try { const response=await fetch(`/api/admin/doctors/${id}`,{cache:"no-store"}); const body=await response.json(); if(!response.ok) throw new Error(body.error??"Doctor details could not be loaded"); setDoctorDetail(body); }
    catch(e) {setError(e instanceof Error?e.message:"Doctor details could not be loaded");}
    finally {setLoadingDoctor(false);}
  }

  async function toggleFeature(feature_key:string,enabled:boolean) {
    setBusy(true);setError("");
    try {
      const response=await fetch("/api/admin/features",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({feature_key,enabled})});
      const body=await response.json();
      if(!response.ok) throw new Error(body.error??"Feature setting update failed");
      setFeatures(current=>current.map(item=>item.feature_key===feature_key?body.feature:item));
    } catch(e) {setError(e instanceof Error?e.message:"Feature setting update failed");}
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
    sessionStorage.removeItem("vistraro_admin_tab_auth");
    const url=SUPABASE_URL;
    const key=SUPABASE_PUBLISHABLE_KEY;
    if(url&&key) await createBrowserClient(url,key).auth.signOut();
    window.location.href="/admin/login";
  }

  const title=sections.find(s=>s.key===active)?.label??"Overview";
  const headers=records.length?Object.keys(records[0]):[];
  return <div className={"shell "+(lightTheme?"light":"hacker")}>
    <aside className={"sidebar "+(mobile?"open":"")}>
      <div className="brand"><span className="brandmark"><svg viewBox="0 0 40 40" aria-hidden="true"><path d="M5 8h10l7 18 7-18h8L24 34h-5z" fill="currentColor"/><path d="M17 13h6v5h5v6h-5v5h-6v-5h-5v-6h5z" fill="#fff"/></svg></span><span>VISTRARO<small>ROOT CONTROL // ADMIN</small></span></div>
      <div className="workspace"><ShieldCheck size={16}/> SECURE WORKSPACE <ChevronDown size={14}/></div>
      <nav>{[
        { label: "Workspace", keys: ["dashboard"] },
        { label: "People & Approvals", keys: ["professionals", "patients"] },
        { label: "Clinic Operations", keys: ["appointments", "clinics"] },
        { label: "Finance", keys: ["payments", "settlements"] },
        { label: "Platform Controls", keys: ["features", "settings"] }
      ].map(group => <section key={group.label}><label>{group.label}</label>{sections.filter(s => group.keys.includes(s.key)).map(s=><button key={s.key} className={"navlink "+(active===s.key?"selected":"")} onClick={()=>{setActive(s.key);setMobile(false);setQuery("");}}><s.icon size={17}/><span>{s.label}</span></button>)}</section>)}</nav>
      <div className="sidebottom"><div className="secure"><ShieldCheck size={17}/><span><b>Owner-only access</b><small>Server verified</small></span></div><button className="navlink" onClick={signOut}><LogOut size={17}/>Sign out</button></div>
    </aside>
    <main>
      <header className="topbar"><button className="menubtn" onClick={()=>setMobile(!mobile)}><Menu/></button><div className="crumb">Vistraro <span>/</span> <b>{title}</b></div><div className="topright"><div className="search"><Search size={15}/><input placeholder="Search professionals, bookings…" value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&active!=="dashboard"&&active!=="features")void loadRecords(active,query);}}/></div><button className="theme-toggle" onClick={toggleTheme} aria-label="Switch admin theme">{lightTheme?"HACKER THEME":"LIGHT THEME"}</button><button className="bell" title="Owner verified"><ShieldCheck size={18}/></button></div></header>
      <div className="content"><div className="system-strip"><span><i className="pulse-dot"/> SYSTEM ONLINE</span><span>VIStraro // SECURE CONTROL NODE</span><span>ENCRYPTED SESSION</span></div>
        <div className="heading"><div><label>◈ PLATFORM CONTROL CENTER / ROOT ACCESS</label><h1>{title}</h1><p>{active==="dashboard"?"Live platform data from the Vistraro database.":active==="payments"?"Track Cashfree collections, professional settlements and platform share.":active==="settlements"?"Track Cashfree vendor settlement batches, UTR references, settlement amounts and final success/failure events.":"Manage real platform records. Changes are recorded in the admin audit log."}</p></div><div style={{display:"flex",gap:8,flexWrap:"wrap"}}><a className="date" href="/admin/categories" style={{textDecoration:"none"}}>Categories</a><a className="date" href="/admin/business-accounts" style={{textDecoration:"none"}}>Business accounts</a><a className="date" href="/admin/fees" style={{textDecoration:"none"}}>Commission & fees</a><a className="date" href="/admin/notifications" style={{textDecoration:"none"}}>Notifications</a><button className="date" onClick={()=>void refresh()}>{busy?"Refreshing…":"↻ Refresh data"}</button></div></div>
        {error&&<div className="notice"><b>Request error</b><p>{error}</p></div>}
        {active==="dashboard"&&overview&&<><div className="stats">
          {[[Stethoscope,"Total professionals",overview.doctors+overview.businesses],[Users,"Registered customers",overview.patients],[CalendarDays,"Appointments",overview.appointments],[CreditCard,"Total revenue",money(overview.totalRevenuePaise)]].map(([Icon,label,value]:any)=><div className="stat" key={label}><div className="stathead">{label}<span><Icon size={18}/></span></div><strong>{value}</strong><small className="growth">{label==="Total professionals"?overview.pendingDoctors+overview.pendingBusinesses+" pending review":"Live database total"}</small></div>)}
        </div><div className="dashgrid"><section className="panel revenue"><div className="panelhead"><h2>Revenue breakdown</h2></div><div className="revenueitem"><span>Booking fees collected</span><b>{money(overview.bookingRevenuePaise)}</b></div><div className="revenueitem"><span>Doctor registrations</span><b>{money(overview.registrationRevenuePaise)}</b></div><div className="revenueitem"><span>All-time revenue</span><b>{money(overview.totalRevenuePaise)}</b></div><p className="hint">Only payments marked paid are included. Values are read from the payments table.</p></section><section className="panel"><div className="panelhead"><h2>Recent admin activity</h2></div>{overview.recentActivity.map(log=><div className="doctorrow" key={log.id}><Activity size={17}/><span><b>{log.action}</b><small>{log.target_table??"Platform"} · {log.target_id??"—"} · {date(log.created_at)}</small></span></div>)}{overview.recentActivity.length===0&&<p className="hint">No admin actions recorded yet.</p>}</section></div></>}
        {active==="features"&&<section className="panel" style={{maxWidth:980}}><div className="panelhead"><h2>Platform feature controls</h2><span className="muted">{features.filter(x=>x.enabled).length} enabled / {features.length} total</span></div><p className="hint" style={{padding:0}}>Control availability of Vistraro modules from one place. These settings are stored in Supabase and are shared by the admin web panel and native Admin App.</p><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(260px,1fr))",gap:12,marginTop:18}}>{features.map(feature=><article key={feature.feature_key} style={{background:"#08151c",border:"1px solid #1b3b43",borderRadius:12,padding:16,display:"flex",gap:14,alignItems:"center",justifyContent:"space-between"}}><div><b style={{display:"block",color:"#eafff9",fontSize:14}}>{feature.title}</b><span style={{display:"block",color:"#91aaa8",fontSize:12,marginTop:6,lineHeight:1.5}}>{feature.description}</span><small style={{display:"block",color:feature.enabled?"#00e5b0":"#f2b66d",marginTop:8,fontWeight:700}}>{feature.enabled?"ENABLED":"PAUSED"}</small></div><button className="date" disabled={busy} onClick={()=>void toggleFeature(feature.feature_key,!feature.enabled)}>{feature.enabled?"Pause":"Enable"}</button></article>)}</div>{features.length===0&&!busy&&<p className="hint">No feature controls found. Apply the platform feature migration to initialize the panel.</p>}</section>}
        {active==="settings"&&<section className="panel" style={{maxWidth:720}}><div className="panelhead"><h2>Platform booking fee</h2><span className="muted">Global setting</span></div><p className="hint" style={{padding:0}}>This fee is controlled by the Super Admin and applies to new QR bookings across all active professional categories.</p><label style={{display:"block",fontSize:11,margin:"18px 0 7px",color:"#9bd9d0"}}>Booking fee (INR)</label><div style={{display:"flex",gap:10,alignItems:"center",flexWrap:"wrap"}}><span style={{fontSize:22,color:"#00e5b0"}}>₹</span><input type="number" min="0" max="1000" step="0.01" value={feeValue} onChange={e=>setFeeValue(e.target.value)} style={{background:"#07121a",border:"1px solid #1b3b43",borderRadius:7,padding:"12px",color:"#eafff9",width:180}}/><button className="date" disabled={savingFee||!feeValue.trim()||Number(feeValue)===savedFee} onClick={()=>void saveFee()}>{savingFee?"Saving…":"Save platform fee"}</button></div><p className="hint" style={{padding:"12px 0 0"}}>Current saved fee: <b style={{color:"#00e5b0"}}>{money(Math.round(savedFee*100))}</b></p></section>}
        {active!=="dashboard"&&active!=="settings"&&active!=="features"&&<section className="panel tablepanel"><div className="panelhead"><h2>{title} records</h2><span className="muted">{records.length} loaded</span></div>{busy&&<p className="hint">Loading records…</p>}{!busy&&records.length===0&&<p className="hint">No records found. Confirm the database has been initialized and contains records.</p>}{records.length>0&&<div className="table-wrap"><table><thead><tr>{headers.map(h=><th key={h}>{h.replaceAll("_"," ").toUpperCase()}</th>)}{["professionals","patients","appointments"].includes(active)&&<th>ACTIONS</th>}</tr></thead><tbody>{records.map((row,i)=><tr key={String(row.id??i)}>{headers.map(h=><td key={h}>{h==="created_at"||h==="starts_at"?date(row[h]):h==="amount_paise"||h==="booking_fee_paise"?money(Number(row[h]??0)):typeof row[h]==="boolean"?String(row[h]):String(row[h]??"—")}</td>)}{["professionals","patients","appointments"].includes(active)&&<td><div className="quick">{(active==="professionals"?(row.record_type==="business"?["verified","rejected","suspended"]:["verified","rejected","suspended"]):active==="patients"?["active","suspended","blocked"]:["confirmed","completed","cancelled"]).map(status=><button key={status} disabled={busy} onClick={()=>void changeStatus(row,status)}>{status==="verified"&&row.record_type==="business"?"approve":status}</button>)}{active==="professionals"&&row.record_type==="medical"&&<button disabled={loadingDoctor} onClick={()=>void openDoctor(String(row.id))}><Eye size={13}/> Documents</button>}{active==="professionals"&&row.record_type==="business"&&<a href="/admin/business-accounts">Full review</a>}</div></td>}</tr>)}</tbody></table></div>}</section>}
        {doctorDetail&&<div className="modal-backdrop" role="presentation" onClick={()=>setDoctorDetail(null)}><section className="review-modal" role="dialog" aria-modal="true" aria-label="Professional verification review" onClick={e=>e.stopPropagation()}><div className="panelhead"><h2>Doctor application review</h2><button onClick={()=>setDoctorDetail(null)}>Close ×</button></div><div className="review-grid">{Object.entries(doctorDetail.doctor??{}).filter(([k,v])=>v!==null&&v!==""&&!["auth_user_id"].includes(k)).map(([k,v])=><div className="review-field" key={k}><small>{k.replaceAll("_"," ")}</small><b>{String(v)}</b></div>)}</div><h3>Clinic details</h3>{(doctorDetail.clinics??[]).map((c:any)=><div className="review-field" key={c.id}><b>{c.name}</b><span>{[c.address,c.city,c.state,c.postal_code].filter(Boolean).join(", ")}</span><small>Consultation fee: {money(Number(c.consultation_fee_paise??0))} · {c.booking_mode==="queue"?"Live token queue":"Fixed appointment slots"} · {c.opening_time??"—"} to {c.closing_time??"—"} · Slot: {c.slot_minutes??"—"} min · QR: {c.qr_slug??"—"}</small></div>)}<h3>Verification documents</h3>{(doctorDetail.documents??[]).map((d:any)=><div className="review-field" key={d.id}><b>{d.document_type.replaceAll("_"," ")}</b><span>{d.original_file_name} · {d.review_status??"pending review"}</span>{d.signedUrl?<><a href={d.signedUrl} target="_blank" rel="noreferrer">View / download document</a>{/\\.(png|jpe?g|webp)$/i.test(d.original_file_name??"")&&<img src={d.signedUrl} alt={d.document_type} style={{display:"block",maxWidth:"100%",maxHeight:260,objectFit:"contain",borderRadius:10,marginTop:10,background:"#f5f7fa"}}/>}</>:<small>Document link unavailable</small>}</div>)}<h3>Clinic holidays</h3>{(doctorDetail.holidays??[]).map((h:any)=><div className="review-field" key={h.id}><b>{h.holiday_date}</b><span>{h.reason??"Clinic closed"}</span></div>)}<h3>Weekly schedules</h3>{(doctorDetail.schedules??[]).map((s:any)=><div className="review-field" key={s.id}><b>Weekday {s.weekday}</b><span>{s.start_time} – {s.end_time} · {s.slot_minutes} min · {s.is_available?"Available":"Unavailable"}</span></div>)}<h3>Upcoming / recent appointments</h3>{(doctorDetail.appointments??[]).map((a:any)=><div className="review-field" key={a.id}><b>{a.booking_code} · {a.status}</b><span>{date(a.starts_at)} · Consultation {money(Number(a.consultation_fee_paise??0))} · Platform {money(Number(a.booking_fee_paise??0))}</span></div>)}<div className="review-actions"><button onClick={async()=>{await changeStatus({id:doctorDetail.doctor.id},"verified");setDoctorDetail(null);}}>Approve application</button><button onClick={async()=>{await changeStatus({id:doctorDetail.doctor.id},"rejected");setDoctorDetail(null);}}>Reject application</button><button onClick={async()=>{await changeStatus({id:doctorDetail.doctor.id},"suspended");setDoctorDetail(null);}}>Suspend professional</button></div></section></div>}
        <footer>© 2026 Vistraro <span>Owner Console · Secure Operations</span></footer>
      </div>
    </main>
  </div>;
}
