"use client";
import { useEffect, useState, type FormEvent } from "react";
import { createBrowserClient } from "@supabase/ssr";
import { CalendarDays, ClipboardList, Home, LogOut, Save, UserRound, Camera, RefreshCw, ShieldCheck, Wallet } from "lucide-react";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "@/lib/supabase-config";

type Row = Record<string, any>;
const supabase=createBrowserClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY);
const tabs=[["Overview",Home],["Appointments",CalendarDays],["Clinic & QR",ClipboardList],["Settlement",Wallet],["Profile",UserRound]] as const;
const money=(p:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format((p||0)/100);
const safeDoctorError=(e:any,fallback:string)=>{const m=typeof e?.message==="string"?e.message.trim():"";return !m||/(pgrst|sqlstate|postgrest|schema cache|permission denied for function|rest\/v1\/|functions\/v1\/|relation public\.|column public\.)/i.test(m)?fallback:m.slice(0,180)};
const fieldLabels:Record<string,string>={full_name:"Full name",email:"Email address",phone:"Mobile number",date_of_birth:"Date of birth",gender:"Gender",specialty:"Specialization",registration_number:"Medical registration number",qualification:"Qualification",experience_years:"Experience (years)",bio:"Professional bio",clinic_address:"Clinic address",city:"City",state:"State"};

export default function DoctorPortal(){
 const [session,setSession]=useState<any>(null),[doctor,setDoctor]=useState<Row|null>(null),[clinic,setClinic]=useState<Row|null>(null),[appointments,setAppointments]=useState<Row[]>([]);
 const [tab,setTab]=useState<string>("Overview"),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [loginEmail,setLoginEmail]=useState(""),[password,setPassword]=useState("");
 const [profile,setProfile]=useState<Row>({}),[clinicForm,setClinicForm]=useState<Row>({});
 const [photo,setPhoto]=useState<File|null>(null);
 const [payout,setPayout]=useState<Row>({payout_method:"upi",payout_upi_vpa:"",account_holder_name:"",bank_account_number:"",ifsc_code:"",bank_name:"",pan_number:""});
 const [wallet,setWallet]=useState<Row>({});
 const [settlementHistory,setSettlementHistory]=useState<Row[]>([]);
 const [termsAccepted,setTermsAccepted]=useState(false);
 const [payoutConfigured,setPayoutConfigured]=useState(false);
 const [settlementBusy,setSettlementBusy]=useState(false);
 async function load(){
  setLoading(true);setError("");
  try{
   const {data:{session:s}}=await supabase.auth.getSession();setSession(s);
   if(!s){setDoctor(null);setClinic(null);setAppointments([]);return;}
   const {data:d,error:de}=await supabase.from("doctors").select("*").eq("auth_user_id",s.user.id).maybeSingle();
   if(de)throw de;if(!d){setDoctor(null);return;}
   setDoctor(d);setProfile(d);
   const [{data:cs,error:ce},{data:ap,error:ae},{data:pref,error:pe},{data:walletData,error:we},{data:history,error:he}]=await Promise.all([
    supabase.from("clinics").select("*").eq("doctor_id",d.id).order("created_at").limit(1),
    supabase.from("appointments").select("id,booking_code,starts_at,status,token_number,patient_name_snapshot,patient_phone_snapshot,consultation_fee_paise,booking_fee_paise,payments(status,split_status,split_vendor_amount_paise)").eq("doctor_id",d.id).order("starts_at",{ascending:false}).limit(100),
    supabase.from("doctor_settlement_preferences").select("payout_method,payout_upi_vpa,account_holder_name,bank_account_number,ifsc_code,bank_name,pan_number,terms_accepted,terms_version,terms_accepted_at").eq("doctor_id",d.id).maybeSingle(),
    supabase.rpc("get_doctor_wallet_summary"),
    supabase.from("doctor_settlement_requests").select("id,amount_paise,status,payment_reference,admin_note,receipt_path,requested_at,processed_at").eq("doctor_id",d.id).order("requested_at",{ascending:false}).limit(50)
   ]);
   if(ce)throw ce;if(ae)throw ae;if(pe)throw pe;if(we)throw we;if(he)throw he;
   setClinic(cs?.[0]??null);setClinicForm(cs?.[0]??{});setAppointments(ap??[]);
   setPayout({payout_method:pref?.payout_method??"upi",payout_upi_vpa:pref?.payout_upi_vpa??"",account_holder_name:pref?.account_holder_name??"",bank_account_number:pref?.bank_account_number??"",ifsc_code:pref?.ifsc_code??"",bank_name:pref?.bank_name??"",pan_number:pref?.pan_number??""});
   setTermsAccepted(Boolean(pref?.terms_accepted));setPayoutConfigured(Boolean(pref?.terms_accepted&&pref?.terms_accepted_at&&pref?.pan_number&&((pref?.payout_method==="upi"&&pref?.payout_upi_vpa)||(pref?.payout_method==="bank"&&pref?.account_holder_name&&pref?.bank_account_number&&pref?.ifsc_code&&pref?.bank_name))));setWallet(walletData??{});
   const historyWithReceipts=await Promise.all((history??[]).map(async(row:Row)=>{if(!row.receipt_path)return {...row,receipt_url:null};const {data:signed}=await supabase.storage.from("doctor-settlement-receipts").createSignedUrl(row.receipt_path,3600);return {...row,receipt_url:signed?.signedUrl??null};}));
   setSettlementHistory(historyWithReceipts);
  }catch(e:any){setError(safeDoctorError(e,"Unable to load doctor workspace."));}
  finally{setLoading(false);}
 }
 useEffect(()=>{void load();const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,s)=>{setSession(s);if(!s){setDoctor(null);setClinic(null)}});return()=>subscription.unsubscribe();},[]);
 async function signIn(e:FormEvent){e.preventDefault();setBusy(true);setError("");try{const {error}=await supabase.auth.signInWithPassword({email:loginEmail,password});if(error)throw error;await load()}catch(x:any){setError(safeDoctorError(x,"Sign in failed."))}finally{setBusy(false)}}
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
  }catch(e:any){setError(safeDoctorError(e,"Profile could not be saved."))}finally{setBusy(false)}
 }
 async function saveClinic(){
  if(!clinic)return;setBusy(true);setError("");setNotice("");
  try{
   const updates={name:clinicForm.name,address:clinicForm.address,city:clinicForm.city,state:clinicForm.state,postal_code:clinicForm.postal_code,phone:clinicForm.phone,consultation_fee_paise:Math.round((Number(clinicForm.consultation_fee_rupees??(clinic.consultation_fee_paise/100))||0)*100),opening_time:clinicForm.opening_time,closing_time:clinicForm.closing_time,slot_minutes:Number(clinicForm.slot_minutes)||15,booking_mode:clinicForm.booking_mode??"queue",payment_collection_mode:"platform"};
   const {error}=await supabase.from("clinics").update(updates).eq("id",clinic.id);if(error)throw error;setNotice("Clinic details updated.");await load();
  }catch(e:any){setError(safeDoctorError(e,"Clinic details could not be saved."))}finally{setBusy(false)}
 }
 async function saveSettlementPreference(){
  if(!doctor)return;
  const method=String(payout.payout_method??"upi"),panNumber=String(payout.pan_number??"").trim().toUpperCase();
  if(!termsAccepted){setError("Accept the settlement terms before saving payout details.");return;}
  if(!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(panNumber)){setError("Enter a valid PAN number.");return;}
  if(method==="upi"&&!/^[A-Za-z0-9._-]{1,50}@[A-Za-z0-9.-]{2,50}$/.test(String(payout.payout_upi_vpa??"").trim())){setError("Enter a valid UPI ID.");return;}
  if(method==="bank"&&(!String(payout.account_holder_name??"").trim()||!/^[0-9]{8,24}$/.test(String(payout.bank_account_number??"").trim())||!String(payout.bank_name??"").trim()||!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(String(payout.ifsc_code??"").trim().toUpperCase()))){setError("Enter valid bank account holder, account number, bank name and IFSC.");return;}
  setSettlementBusy(true);setError("");setNotice("");
  try{
   const now=new Date().toISOString();
   const payload={doctor_id:doctor.id,settlement_mode:"platform_managed",payout_method:method,payout_upi_vpa:method==="upi"?String(payout.payout_upi_vpa).trim():null,account_holder_name:method==="bank"?String(payout.account_holder_name).trim():null,bank_account_number:method==="bank"?String(payout.bank_account_number).trim():null,ifsc_code:method==="bank"?String(payout.ifsc_code).trim().toUpperCase():null,bank_name:method==="bank"?String(payout.bank_name).trim():null,pan_number:panNumber,terms_accepted:true,terms_version:"2026-12-17",terms_accepted_at:now,consent_at:now};
   const {error}=await supabase.from("doctor_settlement_preferences").upsert(payload,{onConflict:"doctor_id"});if(error)throw error;
   setNotice("Payout details and settlement consent saved.");await load();setPayoutConfigured(true);
  }catch(e:any){setError(safeDoctorError(e,"Payout details could not be saved."));}
  finally{setSettlementBusy(false);}
 }
 async function requestSettlement(){
  if(!doctor||!approved)return;
  setSettlementBusy(true);setError("");setNotice("");
  try{
   const {data,error}=await supabase.rpc("request_doctor_settlement");if(error)throw error;
   setNotice("Settlement request submitted. The Vistraro Admin team has been notified.");
   await load();
  }catch(e:any){setError(safeDoctorError(e,"Settlement request could not be submitted."));}
  finally{setSettlementBusy(false);}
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
  {tab==="Overview"&&<><div className="doctor-stats"><article><span>Appointments</span><b>{appointments.length}</b></article><article><span>Upcoming</span><b>{appointments.filter(a=>new Date(a.starts_at)>=new Date()&&a.status!=="cancelled").length}</b></article><article><span>Consultation fee</span><b>{money(clinic?.consultation_fee_paise??0)}</b></article><article><span>Account status</span><b className="small-status">{doctor.status}</b></article></div><div className="doctor-grid"><article className="doctor-panel"><h2>Clinic profile</h2><b>{clinic?.name??"Clinic not configured"}</b><p>{[clinic?.address,clinic?.city,clinic?.state].filter(Boolean).join(", ")||"Add your clinic address in Clinic & QR."}</p><button className="doctor-secondary" onClick={()=>setTab("Clinic & QR")}>Manage clinic details</button></article><article className="doctor-panel"><h2>Patient booking QR</h2>{qr?<><div className="doctor-qr-link">{qr}</div><a href={qr} target="_blank" rel="noreferrer">Open patient booking page ↗</a></>:<p>Clinic QR link will appear after clinic setup.</p>}</article></div></>}
  {tab==="Appointments"&&<section className="doctor-panel"><h2>Appointments</h2>{appointments.length===0?<p>No appointments yet.</p>:<div className="doctor-table-wrap"><table><thead><tr><th>Booking</th><th>Patient</th><th>Mobile</th><th>Date & time</th><th>Token</th><th>Status</th><th>Fee</th><th>Payment status</th></tr></thead><tbody>{appointments.map(a=><tr key={a.id}><td>{a.booking_code}</td><td>{a.patient_name_snapshot??"Patient"}</td><td>{a.patient_phone_snapshot??"—"}</td><td>{new Date(a.starts_at).toLocaleString("en-IN")}</td><td>#{a.token_number??"—"}</td><td><span className={"status "+a.status}>{a.status}</span></td><td>{money((a.consultation_fee_paise??0)+(a.booking_fee_paise??0))}</td><td>{(Array.isArray(a.payments)?a.payments[0]:a.payments)?.status??"—"}</td></tr>)}</tbody></table></div>}</section>}
  {tab==="Clinic & QR"&&<section className="doctor-panel"><h2>Clinic details</h2>{!clinic?<p>No clinic record is connected to this doctor. Complete clinic registration in the Doctor app.</p>:<><div className="doctor-form-grid">{[["name","Clinic / hospital name"],["address","Street / locality"],["city","City"],["state","State"],["postal_code","PIN code"],["phone","Clinic contact number"],["consultation_fee_rupees","Consultation fee (₹)"],["opening_time","Opening time"],["closing_time","Closing time"],["slot_minutes","Slot duration (minutes)"]].map(([key,label])=><label key={key}>{label}<input value={clinicForm[key]??(key==="consultation_fee_rupees"?(clinic.consultation_fee_paise/100):"")} onChange={e=>setClinicForm((p:Row)=>({...p,[key]:e.target.value}))}/></label>)}<label>Booking mode<select value={clinicForm.booking_mode??"queue"} onChange={e=>setClinicForm((p:Row)=>({...p,booking_mode:e.target.value}))}><option value="queue">Live queue — patient joins token queue</option><option value="fixed">Fixed slots — patient selects an available time</option></select><small>{(clinicForm.booking_mode??"queue")==="queue"?"No fixed visit time is shown. Use NEXT in the Doctor app to call the next patient.":"Patients can only select free slots generated from your schedule."}</small></label></div><p className="doctor-muted">Patient payments are collected by Vistraro. Doctor payouts are processed manually from the Settlement section.</p><button className="doctor-primary" disabled={busy} onClick={()=>void saveClinic()}><Save size={16}/> Save clinic details</button>{qr&&<div className="doctor-qr-row"><div><b>Patient QR booking link</b><p>{qr}</p></div><button className="doctor-secondary" onClick={()=>navigator.clipboard.writeText(qr)}>Copy link</button></div>}</>}</section>}
  {tab==="Settlement"&&<section className="doctor-panel"><h2>Doctor settlements</h2><p>View your available consultation earnings, save your UPI or bank payout details, and request a manual settlement from Vistraro Admin.</p>{Number(clinic?.consultation_fee_paise??doctor.consultation_fee_paise??0)<=0?<div className="doctor-notice"><b>Consultation fee is not set.</b><p>Set your consultation fee before earnings and settlement details become available.</p><button className="doctor-secondary" onClick={()=>setTab("Clinic & QR")}>Set consultation fee</button></div>:<><div className="doctor-stats"><article><span>Total earned</span><b>{money(Number(wallet.earned_paise??0))}</b></article><article><span>Reserved</span><b>{money(Number(wallet.reserved_paise??0))}</b></article><article><span>Available to settle</span><b>{money(Number(wallet.available_paise??0))}</b></article></div><h3>Payout account</h3><div className="doctor-form-grid"><label>Payout method<select value={payout.payout_method??"upi"} onChange={e=>{setPayoutConfigured(false);setPayout((p:Row)=>({...p,payout_method:e.target.value}))}}><option value="upi">UPI ID</option><option value="bank">Bank account</option></select></label>{payout.payout_method==="upi"?<label>UPI ID<input placeholder="doctor@upi" value={payout.payout_upi_vpa??""} onChange={e=>{setPayoutConfigured(false);setPayout((p:Row)=>({...p,payout_upi_vpa:e.target.value}))}}/></label>:<><label>Account holder name<input value={payout.account_holder_name??""} onChange={e=>{setPayoutConfigured(false);setPayout((p:Row)=>({...p,account_holder_name:e.target.value}))}}/></label><label>Bank account number<input inputMode="numeric" value={payout.bank_account_number??""} onChange={e=>{setPayoutConfigured(false);setPayout((p:Row)=>({...p,bank_account_number:e.target.value.replace(/\D/g,"").slice(0,24)}))}}/></label><label>IFSC code<input value={payout.ifsc_code??""} maxLength={11} onChange={e=>{setPayoutConfigured(false);setPayout((p:Row)=>({...p,ifsc_code:e.target.value.toUpperCase()}))}}/></label><label>Bank name<input value={payout.bank_name??""} onChange={e=>{setPayoutConfigured(false);setPayout((p:Row)=>({...p,bank_name:e.target.value}))}}/></label></>}<label>PAN number<input value={payout.pan_number??""} maxLength={10} onChange={e=>{setPayoutConfigured(false);setPayout((p:Row)=>({...p,pan_number:e.target.value.toUpperCase()}))}}/></label></div><label className="doctor-settlement-terms"><input type="checkbox" checked={termsAccepted} onChange={e=>{setPayoutConfigured(false);setTermsAccepted(e.target.checked)}}/> I confirm these payout details belong to me, are accurate, and I accept Vistraro's manual settlement terms.</label><div className="doctor-actions"><button className="doctor-primary" disabled={settlementBusy||!approved} onClick={()=>void saveSettlementPreference()}>{settlementBusy?"Saving…":"Save payout details"}</button><button className="doctor-primary" disabled={settlementBusy||!approved||Number(wallet.available_paise??0)<=0||!termsAccepted||!payoutConfigured} onClick={()=>void requestSettlement()}>{settlementBusy?"Processing…":"Request settlement"}</button></div><p className="doctor-muted">A request is not a completed payment. Admin will transfer the available amount and mark it successful after recording a UTR or receipt.</p><h3>Settlement history</h3>{settlementHistory.length===0?<p>No settlement requests yet.</p>:<div className="doctor-settlement-list">{settlementHistory.map(row=><article key={row.id}><div><b>{money(Number(row.amount_paise??0))}</b><span className={"status "+String(row.status??"")}>{String(row.status??"requested").replaceAll("_"," ")}</span></div><small>Requested: {new Date(row.requested_at).toLocaleString("en-IN")}</small>{row.payment_reference&&<small>UTR: {row.payment_reference}</small>}{row.processed_at&&<small>Processed: {new Date(row.processed_at).toLocaleString("en-IN")}</small>}{row.admin_note&&<small>Admin note: {row.admin_note}</small>}{row.receipt_url&&<a href={row.receipt_url} target="_blank" rel="noreferrer">View payment receipt</a>}</article>)}</div>}</>}</section>}
  {tab==="Profile"&&<section className="doctor-panel"><h2>Professional profile</h2><div className="doctor-photo-row">{doctor.profile_image_url?<img src={doctor.profile_image_url} alt="Doctor profile"/>:<div className="doctor-avatar large">{String(doctor.full_name??"D").slice(0,1)}</div>}<label className="doctor-upload"><Camera size={16}/> Change profile photo<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setPhoto(e.target.files?.[0]??null)}/></label>{photo&&<small>{photo.name} selected</small>}</div><div className="doctor-form-grid">{Object.entries(fieldLabels).map(([key,label])=><label key={key}>{label}{key==="bio"?<textarea rows={4} value={profile[key]??""} onChange={e=>setProfile((p:Row)=>({...p,[key]:e.target.value}))}/>:<input type={key==="date_of_birth"?"date":"text"} value={profile[key]??""} onChange={e=>setProfile((p:Row)=>({...p,[key]:e.target.value}))}/>}</label>)}</div><button className="doctor-primary" disabled={busy} onClick={()=>void saveProfile()}><Save size={16}/> Save profile</button><div className="doctor-logout"><div><b>Account security</b><small>Sign out only when you want to end this session on this device.</small></div><button onClick={signOut}><LogOut size={16}/> Sign out</button></div></section>}
  <footer className="doctor-footer">© 2026 Vistraro · Your Health. Our Priority.</footer></div></section>
 </main>;
}