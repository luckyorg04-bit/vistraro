"use client";
import { FormEvent, useState } from "react";
import Link from "next/link";
import { createBrowserClient } from "@supabase/ssr";
import { ShieldCheck } from "lucide-react";

export default function LoginPage() {
 const [email,setEmail]=useState(""); const [password,setPassword]=useState("");
 const [error,setError]=useState(""); const [busy,setBusy]=useState(false);
 async function submit(e:FormEvent) {
  e.preventDefault(); setError(""); setBusy(true);
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY??process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if(!url||!key){setError("Supabase is not configured. Add the project URL and publishable key to the deployment environment.");setBusy(false);return;}
  const supabase=createBrowserClient(url,key);
  const {error:authError}=await supabase.auth.signInWithPassword({email,password});
  if(authError){setError(authError.message);setBusy(false);return;}
  window.location.href="/";
 }
 return <main className="login-screen"><form className="login-card" onSubmit={submit}><div className="login-brand"><span className="brandmark">V</span><span>vistraro<small>SUPER ADMIN</small></span></div><div className="login-icon"><ShieldCheck/></div><h1>Admin sign in</h1><p>Sign in with your authorized platform administrator account.</p><label>Email address<input type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="admin@example.com"/></label><label>Password<input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="Enter your password"/></label>{error&&<div className="login-error">{error}</div>}<button disabled={busy}>{busy?"Signing in…":"Sign in securely"}</button><small className="login-foot">Access is restricted to users assigned the super_admin role.</small><p><Link href="/setup">First-time owner setup</Link></p></form></main>;
}
