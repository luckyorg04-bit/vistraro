"use client";
import {useEffect,useMemo,useState} from "react";
import {createBrowserClient} from "@supabase/ssr";
import {SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY} from "@/lib/supabase-config";
type Category={id:string;slug:string;name:string;profile_fields:string[];required_documents:string[]};
type Account=any;
let db: ReturnType<typeof createBrowserClient> | null = null;
function getDb(){if(!SUPABASE_URL||!SUPABASE_PUBLISHABLE_KEY)return null;if(!db)db=createBrowserClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY);return db;}
const socialKeys=["instagram","facebook","website","email","whatsapp"];
export default function BusinessWorkspace(){
 const [session,setSession]=useState<any>(null),[categories,setCategories]=useState<Category[]>([]),[account,setAccount]=useState<Account>(null),[location,setLocation]=useState<any>(null);
 const [categoryId,setCategoryId]=useState(""),[kind,setKind]=useState("individual"),[displayName,setDisplayName]=useState(""),[phone,setPhone]=useState(""),[email,setEmail]=useState(""),[profileData,setProfileData]=useState<Record<string,string>>({});
 const [social,setSocial]=useState<Record<string,string>>({}),[locationName,setLocationName]=useState(""),[slug,setSlug]=useState(""),[address,setAddress]=useState(""),[city,setCity]=useState(""),[state,setState]=useState(""),[collects,setCollects]=useState(false),[fee,setFee]=useState("0"),[mode,setMode]=useState("queue");
 const [loginEmail,setLoginEmail]=useState(""),[password,setPassword]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const selected=useMemo(()=>categories.find(c=>c.id===categoryId),[categories,categoryId]);
 async function load(){
  const client=getDb();if(!client){setError("Supabase is not configured. Add the project URL and publishable key.");return;}
  setBusy(true);setError("");
  try{
   const [{data:{session:s},error:se},{data:cats,error:ce}]=await Promise.all([client.auth.getSession(),client.from("business_categories").select("id,slug,name,profile_fields,required_documents").eq("is_active",true).order("sort_order")]);
   if(se)throw se;if(ce)throw ce;setSession(s);setCategories(cats??[]);
   if(!s)return;
   const {data:a,error:ae}=await client.from("business_accounts").select("*").eq("owner_auth_user_id",s.user.id).order("created_at",{ascending:false}).limit(1).maybeSingle();
   if(ae)throw ae;
   if(a){setAccount(a);setCategoryId(a.category_id);setDisplayName(a.display_name);setPhone(a.phone??"");setEmail(a.email??"");setProfileData(Object.fromEntries(Object.entries(a.profile_data??{}).map(([k,v])=>[k,String(v??"")])));setSocial(a.social_links??{});
    const {data:l,error:le}=await client.from("business_locations").select("*").eq("business_account_id",a.id).order("created_at").limit(1).maybeSingle();if(le)throw le;
    if(l){setLocation(l);setLocationName(l.name);setSlug(l.slug);setAddress(l.address??"");setCity(l.city??"");setState(l.state??"");setCollects(l.collects_customer_fee);setFee(String((l.customer_fee_paise??0)/100));setMode(l.booking_mode);}
   }
  }catch(e:any){setError(e?.message??"Workspace load failed")}finally{setBusy(false)}
 }
 useEffect(()=>{void load()},[]);
 async function signIn(e:React.FormEvent){e.preventDefault();const client=getDb();if(!client){setError("Supabase is not configured.");return;}setBusy(true);setError("");try{const {error}=await client.auth.signInWithPassword({email:loginEmail,password});if(error)throw error;await load()}catch(e:any){setError(e.message??"Sign in failed")}finally{setBusy(false)}}
 async function signOut(){const client=getDb();if(client)await client.auth.signOut();setSession(null);setAccount(null);setLocation(null)}
 async function save(){
  const client=getDb();if(!client){setError("Supabase is not configured.");return;}
  if(!session)return;if(!categoryId||displayName.trim().length<2||phone.replace(/\D/g,"").length<10){setError("Select a category and enter a valid business name and phone.");return}
  setBusy(true);setError("");setNotice("");
  try{
   let accountId=account?.id;
   const payload={category_id:categoryId,account_kind:kind,display_name:displayName.trim(),phone:phone.trim(),email:email.trim()||null,profile_data:profileData,social_links:social,updated_at:new Date().toISOString()};
   if(accountId){const {error}=await client.from("business_accounts").update(payload).eq("id",accountId);if(error)throw error}
   else{const {data,error}=await client.from("business_accounts").insert({...payload,owner_auth_user_id:session.user.id}).select("id").single();if(error)throw error;accountId=data.id}
   const locationPayload={business_account_id:accountId,name:(locationName||displayName).trim(),slug:(slug||displayName).toLowerCase().trim().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,""),address,address_city:city,city,state,collects_customer_fee:collects,customer_fee_paise:collects?Math.max(0,Math.round(Number(fee)*100)):0,booking_mode:mode,social_links:social,updated_at:new Date().toISOString()};
   const normalized={...locationPayload,city};
   delete (normalized as any).address_city;
   if(location?.id){const {error}=await client.from("business_locations").update(normalized).eq("id",location.id);if(error)throw error}
   else{const {error}=await client.from("business_locations").insert(normalized);if(error)throw error}
   setNotice("Business profile saved. Verification is pending Admin review.");await load();
  }catch(e:any){setError(e?.message??"Could not save business profile")}finally{setBusy(false)}
 }
 if(!session)return <main style={shell}><form onSubmit={signIn} style={card}><h1>Vistraro</h1><p>Global business workspace</p><label>Email<input required type="email" value={loginEmail} onChange={e=>setLoginEmail(e.target.value)} style={input}/></label><label>Password<input required type="password" value={password} onChange={e=>setPassword(e.target.value)} style={input}/></label>{error&&<p style={err}>{error}</p>}<button disabled={busy} style={button}>{busy?"Signing in…":"Sign in"}</button><small>Use your existing Vistraro login credentials.</small></form></main>;
 return <main style={shell}><header style={{...card,display:"flex",justifyContent:"space-between",alignItems:"center"}}><div><b style={{fontSize:24}}>VISTRARO</b><div style={{color:"#9bb5a8"}}>Business workspace · {account?.verification_status??"New account"}</div></div><button onClick={signOut} style={button}>Sign out</button></header><section style={card}><h2>Business profile</h2><p style={muted}>Select your category. The profile fields below adapt to that category.</p><div style={grid}><label>Business category<select value={categoryId} onChange={e=>setCategoryId(e.target.value)} style={input}><option value="">Select category</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>Account type<select value={kind} onChange={e=>setKind(e.target.value)} style={input}><option value="individual">Individual</option><option value="business">Business</option><option value="group">Group</option><option value="institution">Institution</option><option value="organization">Organization</option></select></label><label>Display name<input value={displayName} onChange={e=>setDisplayName(e.target.value)} style={input} required/></label><label>Phone<input value={phone} onChange={e=>setPhone(e.target.value)} style={input} required/></label><label>Email<input value={email} onChange={e=>setEmail(e.target.value)} style={input}/></label></div>{(selected?.profile_fields?.length ?? 0)>0&&<><h3>Category-specific details</h3><div style={grid}>{(selected?.profile_fields ?? []).map(key=><label key={key}>{key.replaceAll("_"," ")}<input value={profileData[key]??""} onChange={e=>setProfileData(p=>({...p,[key]:e.target.value}))} style={input}/></label>)}</div></>}<h3>Social links (optional)</h3><div style={grid}>{socialKeys.map(key=><label key={key}>{key}<input placeholder={key==="website"?"https://…":key==="email"?"contact@example.com":key==="whatsapp"?"https://wa.me/…":"https://…"} value={social[key]??""} onChange={e=>setSocial(p=>({...p,[key]:e.target.value}))} style={input}/></label>)}</div></section><section style={card}><h2>Booking location / service point</h2><div style={grid}><label>Location name<input value={locationName} onChange={e=>setLocationName(e.target.value)} style={input}/></label><label>Public QR slug<input value={slug} onChange={e=>setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g,"-"))} placeholder="your-business-name" style={input}/></label><label>Address<input value={address} onChange={e=>setAddress(e.target.value)} style={input}/></label><label>City<input value={city} onChange={e=>setCity(e.target.value)} style={input}/></label><label>State<input value={state} onChange={e=>setState(e.target.value)} style={input}/></label><label>Booking mode<select value={mode} onChange={e=>setMode(e.target.value)} style={input}><option value="queue">Live token queue</option><option value="fixed">Fixed time slots</option><option value="request">Booking request</option></select></label></div><label style={{display:"flex",gap:10,alignItems:"center",marginTop:18}}><input type="checkbox" checked={collects} onChange={e=>setCollects(e.target.checked)}/> I collect a consultation / service fee from customers</label>{collects&&<label style={{display:"block",maxWidth:320,marginTop:12}}>My customer fee (₹)<input type="number" min="0" step="0.01" value={fee} onChange={e=>setFee(e.target.value)} style={input}/></label>}<p style={muted}>Platform commission and fixed booking fee are configured by Vistraro Admin. These are not displayed on the customer booking screen.</p></section>{error&&<p style={err}>{error}</p>}{notice&&<p style={{color:"#76e6a7"}}>{notice}</p>}<button disabled={busy} onClick={()=>void save()} style={{...button,width:"100%",padding:16}}>{busy?"Saving…":"Save business profile"}</button></main>
}
const shell:React.CSSProperties={minHeight:"100vh",background:"#07100c",color:"#eafff3",padding:24,fontFamily:"Arial,sans-serif",maxWidth:1000,margin:"0 auto"};
const card:React.CSSProperties={background:"#0e1e15",border:"1px solid #234a34",borderRadius:16,padding:24,marginBottom:18};
const input:React.CSSProperties={display:"block",width:"100%",padding:12,marginTop:6,borderRadius:8,border:"1px solid #315b42",background:"#07130d",color:"#eafff3"};
const grid:React.CSSProperties={display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:16};
const button:React.CSSProperties={padding:"12px 18px",borderRadius:9,border:0,background:"#087a4b",color:"white",fontWeight:700,cursor:"pointer"};
const muted:React.CSSProperties={color:"#91b6a1",fontSize:14};
const err:React.CSSProperties={color:"#ff9a9a"};