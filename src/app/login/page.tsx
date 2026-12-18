"use client";
import { FormEvent, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";
import { ShieldCheck } from "lucide-react";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "@/lib/supabase-config";

export default function LoginPage() {
 const [email,setEmail]=useState(""); const [password,setPassword]=useState("");
 const [error,setError]=useState(""); const [busy,setBusy]=useState(false);
 async function submit(e:FormEvent) {
  e.preventDefault(); setError(""); setBusy(true);
  const url=SUPABASE_URL;
  const key=SUPABASE_PUBLISHABLE_KEY;
  if(!url||!key){setError("Supabase is not configured. Add the project URL and publishable key to the deployment environment.");setBusy(false);return;}
  const supabase=createBrowserClient(url,key);
  const {error:authError}=await supabase.auth.signInWithPassword({email,password});
  if(authError){setError(authError.message);setBusy(false);return;}
  window.sessionStorage.setItem("vistraro_admin_tab_auth","verified");\n  window.sessionStorage.setItem("vistraro_admin_last_activity",String(Date.now()));\n  window.location.href="/admin";
 }
 return <main className="login-screen"><form className="login-card" onSubmit={submit}><div className="login-brand"><span className="brandmark">V</span><span>vistraro<small>SUPER ADMIN</small></span></div><div className="login-icon"><ShieldCheck/></div><h1>Admin sign in</h1><p>Sign in with your authorized platform administrator account. A fresh browser tab requires a new sign-in.</p><label>Email address<input type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="admin@example.com"/></label><label>Password<input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="Enter your password"/></label>{error&&<div className="login-error">{error}</div>}<button disabled={busy}>{busy?"Signing in…":"Sign in securely"}</button><small className="login-foot">Access is restricted to the Vistraro Super Admin account.</small></form></main>;
}
