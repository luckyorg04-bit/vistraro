"use client";
import { useEffect, useState, type FormEvent } from "react";
import { createBrowserClient } from "@supabase/ssr";
import { CalendarDays, ClipboardList, Home, LogOut, Save, UserRound, Camera, RefreshCw, ShieldCheck } from "lucide-react";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "@/lib/supabase-config";

type Row = Record<string, any>;
const supabase=createBrowserClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY);
const tabs=[["Overview",Home],["Appointments",CalendarDays],["Clinic & QR",ClipboardList],["Profile",UserRound]] as const;
const money=(p:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format((p||0)/100);
const fieldLabels:Record<string,string>={full_name:"Full name",email:"Email address",phone:"Mobile number",date_of_birth:"Date of birth",gender:"Gender",specialty:"Specialization",registration_number:"Medical registration number",qualification:"Qualification",experience_years:"Experience (years)",bio:"Professional bio",clinic_address:"Clinic address",city:"City",state:"State"};

export default function DoctorPortal(){
 const [session,setSession]=useState<any>(null),[doctor,setDoctor]=useState<Row|null>(null),[clinic,setClinic]=useState<Row|null>(null),[appointments,setAppointments]=useState<Row[]>([]);
 const [tab,setTab]=useState<string>("Overview"),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [loginEmail,setLoginEmail]=useState(""),[password,setPassword]=useState("");
 const [profile,setProfile]=useState<Row>({}),[clinicForm,setClinicForm]=useState<Row>({});
 const [photo,setPhoto]=useState<File|null>(null);
 const [walletSummary,setWalletSummary]=useState<Row>({available_paise:0,earned_paise:0,reserved_paise:0});
 async function load(){
  setLoading(true);setError("");
  try{
   const {data:{session:s}}=await supabase.auth.getSession();setSession(s);
   if(!s){setDoctor(null);setClinic(null);setAppointments([]);return;}
   const {data:d,error:de}=await supabase.from("doctors").select("*").eq("auth_user_id",s.user.id).maybeSingle();
   if(de)throw de;if(!d){setDoctor(null);return;}
   setDoctor(d);setProfile(d);
   const [{data:cs,error:ce},{data:ap,error:ae},{data:walletData,error:walletError}]=await Promise.all([
    supabase.from("clinics").select("*").eq("doctor_id",d.id).order("created_at").limit(1),
    supabase.from("appointments").select("id,booking_code,starts_at,status,token_number,patient_name_snapshot,patient_phone_snapshot,consultation_fee_paise,booking_fee_paise").eq("doctor_id",d.id).order("starts_at",{ascending:false}).limit(100),
    supabase.rpc("get_doctor_wallet_summary")
   ]);
   if(ce)throw ce;if(ae)throw ae;if(walletError)throw walletError;setClinic(cs?.[0]??null);setClinicForm(cs?.[0]??{});setAppointments(ap??[]);setWalletSummary(walletData??{available_paise:0,earned_paise:0,reserved_paise:0});
  }catch(e:any){setError(e?.message??"Unable to load doctor workspace");}
  finally{setLoading(false);}
 }
 useEffect(()=>{void load();const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,s)=>{setSession(s);if(!s){setDoctor(null);setClinic(null)}});return()=>subscription.unsubscribe();},[]);
 async function signIn(e:FormEvent){e.preventDefault();setBusy(true);setError("");try{const {error}=await supabase.auth.signInWithPassword({email:loginEmail,password});if(error)throw error;await load()}catch(x:any){setError(x.message??"Sign in failed")}finally{setBusy(false)}}
 async function saveProfile(){
  if(!doctor)return;setBusy(true);setError("");setNotice("");
  try{
   let imageUrl=profile.profile_image_url??null;
   if(photo){
    const ext=photo.type==="image/png"?"png":photo.type==="image/webp"?"webp":"jpg";
    const path=doctor.id+"/profile."+ext;
    const {error:up}=await supabase.storage.from("doctor-profile-images").upload(path,photo,{upsert:true,contentType:photo.type});
    if(up)throw up;
    imageUrl=supabase.storage.from("doctor-profile-images").getPublicUrl(path).data.publicUrl+"?v="+Date.now();
   }
   const updates={full_name:profile.full_name,email:profile.email,phone:profile.phone,date_of_birth:profile.date_of_birth||null,gender:profile.gender,specialty:profile.specialty,registration_number:profile.registration_number,qualification:profile.qualification,experience_years:Number(profile.experience_years)||0,bio:profile.bio,clinic_address:profile.clinic_address,city:profile.city,state:profile.state,profile_image_url:imageUrl};
   const {error}=await supabase.from("doctors").update(updates).eq("id",doctor.id);if(error)throw error;
   setPhoto(null);setNotice("Doctor profile saved successfully.");await load();
  }catch(e:any){setError(e.message??"Profile could not be saved")}finally{setBusy(false)}
 }
 async function saveClinic(){
  if(!clinic)return;setBusy(true);setError("");setNotice("");
  try{
   const updates={name:clinicForm.name,address:clinicForm.address,city:clinicForm.city,state:clinicForm.state,postal_code:clinicForm.postal_code,phone:clinicForm.phone,consultation_fee_paise:Math.round((Number(clinicForm.consultation_fee_rupees??(clinic.consultation_fee_paise/100))||0)*100),opening_time:clinicForm.opening_time,closing_time:clinicForm.closing_time,slot_minutes:Number(clinicForm.slot_minutes)||15,booking_mode:clinicForm.booking_mode??"queue",payment_collection_mode:"platform"};
   const {error}=await supabase.from("clinics").update(updates).eq("id",clinic.id);if(error)throw error;setNotice("Clinic details updated.");await load();
  }catch(e:any){setError(e.message??"Clinic details could not be saved")}finally{setBusy(false)}
 }
 async function requestSettlement(){
  setBusy(true);setError("");setNotice("");
  try{const {data,error}=await supabase.rpc("request_doctor_settlement");if(error)throw error;setNotice("Settlement request received. Please allow up to 10 minutes for review and processing.");await load();}
  catch(e:any){setError(e?.message??"Settlement request could not be submitted.");}
  finally{setBusy(false);}
 }
 async function signOut(){await supabase.auth.signOut();setSession(null);setDoctor(null);setClinic(null);setTab("Overview")}
 const pending=doctor?.status==="pending";
 const approved=["active","verified"].includes(doctor?.status??"");
 const qr=clinic?.qr_slug?"/book/"+clinic.qr_slug:"";
 if(loading)return <main className="doctor-loading"> <div className="v-mark">V</div><b>Vistraro</b><span>Loading your secure workspace…</span></main>;
 if(!session)return <main className="doctor-login"><form onSubmit={signIn} className="doctor-login-card"><div className="v-brand"><div className="v-mark">V</div><div><b>Vistraro</b><small>DOCTOR WORKSPACE</small></div></div><div className="doctor-kicker">HEALTHCARE PROFESSIONAL PORTAL</div><h1>Welcome back, Doctor</h1><p>Sign in to manage your appointments, clinic details and professional profile.</p><label>Email address<input type="email" required autoComplete="username" value={loginEmail} onChange={e=>setLoginEmail(e.target.value)}/></label><label>Password<input type="password" required autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/></label>{error&&<div className="doctor-error">{error}</div>}<button className="doctor-primary" disabled={busy}>{busy?"Signing in…":"Sign in securely"}</button><small className="doctor-muted">Use the email and password from your Vistraro Doctor account.</small></form></main>;
 if(!doctor)return <main className="doctor-login"><section className="doctor-login-card"><div className="v-brand"><div className="v-mark">V</div><b>Vistraro</b></div><h1>Doctor profile not found</h1><p>This login does not have a doctor profile yet. Complete doctor registration in the Vistraro Doctor app, then sign in here.</p><button className="doctor-primary" onClick={signOut}>Back to sign in</button></section></main>;
 return <main className="doctor-shell">
  <aside className="doctor-sidebar"><div className="v-brand"><div className="v-mark">V</div><div><b>Vistraro</b><small>DOCTOR WORKSPACE</small></div></div><div className="doctor-side-profile">{doctor.profile_image_url?<img src={doctor.profile_image_url} alt="Doctor profile"/>:<div className="doctor-avatar">{String(doctor.full_name??"D").slice(0,1)}</div>}<b>Dr. {doctor.full_name}</b><small>{doctor.specialty??"Medical professional"}</small><span className={"status "+doctor.status}>{doctor.status}</span></div><nav>{tabs.map(([name,Icon])=><button key={name} className={tab===name?"active":""} onClick={()=>setTab(name)}><Icon size={17}/>{name}</button>)}</nav><div className="doctor-sidebar-foot"><ShieldCheck size={16}/> Secure doctor account</div></aside>
  <section className="doctor-main"><header className="doctor-topbar"><div><span>Vistraro</span> / <b>{tab}</b></div><button onClick={()=>void load()}><RefreshCw size={16}/> Refresh</button></header><div className="doctor-content"><div className="doctor-welcome"><div><div className="doctor-kicker">DOCTOR PORTAL / {doctor.status.toUpperCase()}</div><h1>{tab==="Overview"?"Good day, Dr. "+doctor.full_name:tab}</h1><p>Manage your clinic and patient appointments from one secure workspace.</p></div></div>{error&&<div className="doctor-error">{error}</div>}{notice&&<div className="doctor-notice">{notice}</div>}
  {pending&&<div className="doctor-notice">Your profile is awaiting Super Admin verification. You can review and update your details while approval is pending.</div>}
  {!approved&&!pending&&<div className="doctor-error">Your account is {doctor.status}. Contact Vistraro support if you believe this is incorrect.</div>}
  {tab==="Overview"&&<><div className="doctor-stats"><article><span>Appointments</span><b>{appointments.length}</b></article><article><span>Upcoming</span><b>{appointments.filter(a=>new Date(a.starts_at)>=new Date()&&a.status!=="cancelled").length}</b></article><article><span>Consultation fee</span><b>{money(clinic?.consultation_fee_paise??0)}</b></article><article><span>Account status</span><b className="small-status">{doctor.status}</b></article></div><div className="doctor-grid"><article className="doctor-panel"><h2>Clinic profile</h2><b>{clinic?.name??"Clinic not configured"}</b><p>{[clinic?.address,clinic?.city,clinic?.state].filter(Boolean).join(", ")||"Add your clinic address in Clinic & QR."}</p><button className="doctor-secondary" onClick={()=>setTab("Clinic & QR")}>Manage clinic details</button></article><article className="doctor-panel"><h2>Patient booking QR</h2>{qr?<><div className="doctor-qr-link">{qr}</div><a href={qr} target="_blank" rel="noreferrer">Open patient booking page ↗</a></>:<p>Clinic QR link will appear after clinic setup.</p>}</article><article className="doctor-panel"><h2>Available settlement</h2><b>{money(Number(walletSummary.available_paise??0))}</b><p>All patient payments are collected by Vistraro. Request a manual transfer when funds are available.</p><button className="doctor-secondary" disabled={!approved||Number(walletSummary.available_paise??0)<=0||busy} onClick={()=>void requestSettlement()}>Request settlement</button></article></div></>}
  {tab==="Appointments"&&<section className="doctor-panel"><h2>Appointments</h2>{appointments.length===0?<p>No appointments yet.</p>:<div className="doctor-table-wrap"><table><thead><tr><th>Booking</th><th>Patient</th><th>Mobile</th><th>Date & time</th><th>Token</th><th>Status</th><th>Fee</th><th>Doctor payout</th></tr></thead><tbody>{appointments.map(a=><tr key={a.id}><td>{a.booking_code}</td><td>{a.patient_name_snapshot??"Patient"}</td><td>{a.patient_phone_snapshot??"—"}</td><td>{new Date(a.starts_at).toLocaleString("en-IN")}</td><td>#{a.token_number??"—"}</td><td><span className={"status "+a.status}>{a.status}</span></td><td>{money((a.consultation_fee_paise??0)+(a.booking_fee_paise??0))}</td><td>{(Array.isArray(a.payments)?a.payments[0]:a.payments)?.split_status??"—"}{(Array.isArray(a.payments)?a.payments[0]:a.payments)?.split_vendor_amount_paise? " · "+money((Array.isArray(a.payments)?a.payments[0]:a.payments).split_vendor_amount_paise):""}</td></tr>)}</tbody></table></div>}</section>}
  {tab==="Clinic & QR"&&<section className="doctor-panel"><h2>Clinic details</h2>{!clinic?<p>No clinic record is connected to this doctor. Complete clinic registration in the Doctor app.</p>:<><div className="doctor-form-grid">{[["name","Clinic / hospital name"],["address","Street / locality"],["city","City"],["state","State"],["postal_code","PIN code"],["phone","Clinic contact number"],["consultation_fee_rupees","Consultation fee (₹)"],["opening_time","Opening time"],["closing_time","Closing time"],["slot_minutes","Slot duration (minutes)"]].map(([key,label])=><label key={key}>{label}<input value={clinicForm[key]??(key==="consultation_fee_rupees"?(clinic.consultation_fee_paise/100):"")} onChange={e=>setClinicForm((p:Row)=>({...p,[key]:e.target.value}))}/></label>)}<label>Booking mode<select value={clinicForm.booking_mode??"queue"} onChange={e=>setClinicForm((p:Row)=>({...p,booking_mode:e.target.value}))}><option value="queue">Live queue — patient joins token queue</option><option value="fixed">Fixed slots — patient selects an available time</option></select><small>{(clinicForm.booking_mode??"queue")==="queue"?"No fixed visit time is shown. Use NEXT in the Doctor app to call the next patient.":"Patients can only select free slots generated from your schedule."}</small></label><div className="doctor-muted"><b>Payment collection:</b> All patient payments are collected by Vistraro. Doctor payouts are manual settlement requests.</div></div><button className="doctor-primary" disabled={busy} onClick={()=>void saveClinic()}><Save size={16}/> Save clinic details</button><div className="doctor-panel" style={{marginTop:18}}><h2>Doctor wallet & settlement</h2><p>Total earned: <b>{money(Number(walletSummary.earned_paise??0))}</b></p><p>Pending requests: <b>{money(Number(walletSummary.reserved_paise??0))}</b></p><p>Available to settle: <b>{money(Number(walletSummary.available_paise??0))}</b></p><button className="doctor-primary" disabled={busy||!approved||Number(walletSummary.available_paise??0)<=0} onClick={()=>void requestSettlement()}>Request manual settlement</button><p className="doctor-muted">An urgent notification is sent to Vistraro Super Admin. The transfer is made manually and marked Paid after the transfer reference is recorded.</p></div>{qr&&<div className="doctor-qr-row"><div><b>Patient QR booking link</b><p>{qr}</p></div><button className="doctor-secondary" onClick={()=>navigator.clipboard.writeText(qr)}>Copy link</button></div>}</>}</section>}
  {tab==="Profile"&&<section className="doctor-panel"><h2>Professional profile</h2><div className="doctor-photo-row">{doctor.profile_image_url?<img src={doctor.profile_image_url} alt="Doctor profile"/>:<div className="doctor-avatar large">{String(doctor.full_name??"D").slice(0,1)}</div>}<label className="doctor-upload"><Camera size={16}/> Change profile photo<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setPhoto(e.target.files?.[0]??null)}/></label>{photo&&<small>{photo.name} selected</small>}</div><div className="doctor-form-grid">{Object.entries(fieldLabels).map(([key,label])=><label key={key}>{label}{key==="bio"?<textarea rows={4} value={profile[key]??""} onChange={e=>setProfile((p:Row)=>({...p,[key]:e.target.value}))}/>:<input type={key==="date_of_birth"?"date":"text"} value={profile[key]??""} onChange={e=>setProfile((p:Row)=>({...p,[key]:e.target.value}))}/>}</label>)}</div><button className="doctor-primary" disabled={busy} onClick={()=>void saveProfile()}><Save size={16}/> Save profile</button><div className="doctor-logout"><div><b>Account security</b><small>Sign out only when you want to end this session on this device.</small></div><button onClick={signOut}><LogOut size={16}/> Sign out</button></div></section>}
  <footer className="doctor-footer">© 2026 Vistraro · Your Health. Our Priority.</footer></div></section>
 </main>;
}