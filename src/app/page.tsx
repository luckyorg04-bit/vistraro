"use client";
import { useMemo, useState } from "react";
import { Activity, Bell, CalendarDays, ChartNoAxesCombined, ChevronDown, CircleHelp, CreditCard, LayoutDashboard, Menu, QrCode, Search, Settings, ShieldCheck, Stethoscope, Users, UserRound, IndianRupee, ArrowUpRight, MoreHorizontal, Building2, FileBarChart2 } from "lucide-react";

const navigation = [
  { group:"OVERVIEW", links:[["Dashboard","dashboard",LayoutDashboard],["Appointments","appointments",CalendarDays]] },
  { group:"PEOPLE & OPERATIONS", links:[["Doctors","doctors",Stethoscope],["Patients","patients",Users],["Clinics","clinics",Building2],["QR Management","qr",QrCode]] },
  { group:"FINANCE", links:[["Payments","payments",CreditCard],["Reports & Analytics","reports",ChartNoAxesCombined]] },
  { group:"PLATFORM", links:[["Notifications","notifications",Bell],["Support","support",CircleHelp],["Settings","settings",Settings]] }
] as const;
const bookings = [
 {id:"VIS-5012",patient:"Aarav Gupta",doctor:"Dr. Ananya Sharma",clinic:"HeartCare Clinic",date:"15 Dec 2026",time:"10:30 AM",token:"A-12",status:"Confirmed",fee:"₹5"},
 {id:"VIS-5011",patient:"Isha Jain",doctor:"Dr. Meera Patel",clinic:"Little Steps",date:"15 Dec 2026",time:"11:00 AM",token:"P-08",status:"Completed",fee:"₹5"},
 {id:"VIS-5010",patient:"Kabir Sahu",doctor:"Dr. Rohan Verma",clinic:"Skin First",date:"15 Dec 2026",time:"11:30 AM",token:"S-04",status:"Pending",fee:"₹5"},
 {id:"VIS-5009",patient:"Riya Das",doctor:"Dr. Ananya Sharma",clinic:"HeartCare Clinic",date:"14 Dec 2026",time:"04:00 PM",token:"A-11",status:"Cancelled",fee:"₹0"}
];
const doctors = [
 {id:"DOC-1001",name:"Dr. Ananya Sharma",specialty:"Cardiologist",clinic:"HeartCare Clinic",city:"Raipur",status:"Verified"},
 {id:"DOC-1002",name:"Dr. Rohan Verma",specialty:"Dermatologist",clinic:"Skin First",city:"Durg",status:"Pending"},
 {id:"DOC-1003",name:"Dr. Meera Patel",specialty:"Pediatrician",clinic:"Little Steps",city:"Bhilai",status:"Verified"},
 {id:"DOC-1004",name:"Dr. Arjun Singh",specialty:"Orthopedic",clinic:"MoveWell Centre",city:"Raipur",status:"Suspended"}
];
const patients = [
 {id:"PAT-2001",name:"Aarav Gupta",phone:"+91 98XXXX1201",city:"Raipur",bookings:4},
 {id:"PAT-2002",name:"Isha Jain",phone:"+91 98XXXX1202",city:"Durg",bookings:2},
 {id:"PAT-2003",name:"Kabir Sahu",phone:"+91 98XXXX1203",city:"Bhilai",bookings:1}
];
const modules:Record<string,{title:string;desc:string;items:string[]}> = {
 clinics:{title:"Clinics",desc:"Manage clinic profiles, branches and operating details.",items:["Clinic directory","Branch approvals","Operating hours","Clinic status"]},
 qr:{title:"QR Management",desc:"Manage doctor QR codes used for patient appointment entry.",items:["Doctor QR directory","QR activation status","Regenerate QR","Download QR"]},
 payments:{title:"Payments",desc:"Monitor booking fee collections, refunds and registration payments.",items:["Booking fee ledger","Doctor registration fees","Refund tracking","Payment reconciliation"]},
 reports:{title:"Reports & Analytics",desc:"Analyze platform growth, booking activity and collections.",items:["Booking trends","Revenue reports","Doctor growth","Patient acquisition"]},
 notifications:{title:"Notifications",desc:"Create and review platform-wide announcements.",items:["Send announcement","Booking alerts","Doctor notices","Delivery history"]},
 support:{title:"Support",desc:"Manage patient and doctor complaints and support requests.",items:["Open tickets","Doctor disputes","Patient complaints","Resolution history"]},
 settings:{title:"Settings",desc:"Configure platform fees, access policies and system preferences.",items:["Booking fee configuration","Doctor registration fee","Admin roles and permissions","Security and audit logs"]}
};
function Badge({value}:{value:string}) { return <span className={"badge "+value.toLowerCase()}>{value}</span>; }
function Table({kind}:{kind:string}) {
 if(kind==="doctors") return <div className="table-wrap"><table><thead><tr><th>DOCTOR ID</th><th>DOCTOR</th><th>SPECIALTY</th><th>CLINIC</th><th>CITY</th><th>STATUS</th></tr></thead><tbody>{doctors.map(d=><tr key={d.id}><td className="id">{d.id}</td><td><b>{d.name}</b></td><td>{d.specialty}</td><td>{d.clinic}</td><td>{d.city}</td><td><Badge value={d.status}/></td></tr>)}</tbody></table></div>;
 if(kind==="patients") return <div className="table-wrap"><table><thead><tr><th>PATIENT ID</th><th>NAME</th><th>PHONE</th><th>CITY</th><th>BOOKINGS</th></tr></thead><tbody>{patients.map(p=><tr key={p.id}><td className="id">{p.id}</td><td><b>{p.name}</b></td><td>{p.phone}</td><td>{p.city}</td><td>{p.bookings}</td></tr>)}</tbody></table></div>;
 return <div className="table-wrap"><table><thead><tr><th>BOOKING ID</th><th>PATIENT</th><th>DOCTOR</th><th>DATE & TIME</th><th>TOKEN</th><th>STATUS</th><th>FEE</th></tr></thead><tbody>{bookings.map(b=><tr key={b.id}><td className="id">{b.id}</td><td>{b.patient}</td><td>{b.doctor}</td><td>{b.date}<small>{b.time}</small></td><td><b>{b.token}</b></td><td><Badge value={b.status}/></td><td>{b.fee}</td></tr>)}</tbody></table></div>;
}
export default function Home() {
 const [active,setActive]=useState("dashboard"),[mobile,setMobile]=useState(false),[query,setQuery]=useState("");
 const title = useMemo(()=>navigation.flatMap(g=>g.links).find(x=>x[1]===active)?.[0] ?? modules[active]?.title ?? "Dashboard",[active]);
 const filteredBookings=bookings.filter(b=>(b.id+b.patient+b.doctor).toLowerCase().includes(query.toLowerCase()));
 return <div className="shell">
  <aside className={"sidebar "+(mobile?"open":"")}><div className="brand"><span className="brandmark">V</span><span>vistraro<small>SUPER ADMIN</small></span></div><div className="workspace"><i/>Platform workspace<ChevronDown size={14}/></div>
   <nav>{navigation.map(g=><section key={g.group}><label>{g.group}</label>{g.links.map(([name,key,Icon])=><button key={key} className={"navlink "+(active===key?"selected":"")} onClick={()=>{setActive(key);setMobile(false)}}><Icon size={17}/><span>{name}</span>{key==="appointments"&&<b className="count">8</b>}</button>)}</section>)}</nav>
   <div className="sidebottom"><div className="secure"><ShieldCheck size={17}/><span><b>Secure workspace</b><small>Protected admin access</small></span></div><div className="user"><div className="avatar">LD</div><span><b>Super Admin</b><small>Platform Owner</small></span><ChevronDown size={15}/></div></div>
  </aside>
  <main><header className="topbar"><button className="menubtn" onClick={()=>setMobile(!mobile)}><Menu/></button><div className="crumb">Vistraro <span>/</span> <b>{title}</b></div><div className="topright"><div className="search"><Search size={15}/><input placeholder="Search bookings..." value={query} onChange={e=>setQuery(e.target.value)}/></div><button className="bell"><Bell size={18}/><i/></button><div className="avatar">LD</div></div></header>
   <div className="content"><div className="heading"><div><label>PLATFORM CONTROL CENTER</label><h1>{title}</h1><p>{active==="dashboard"?"Monitor appointments, platform activity and revenue at a glance.":modules[active]?.desc??"Review and manage platform records and operations."}</p></div><span className="date">Tuesday, 15 December 2026</span></div>
   {active==="dashboard"?<>
    <div className="stats">{[[Stethoscope,"Total Doctors","1,284","+12.8%"],[Users,"Registered Patients","18,492","+18.2%"],[CalendarDays,"Appointments","6,840","+9.4%"],[IndianRupee,"Booking Revenue","₹34,200","+14.6%"]].map(([Icon,label,value,change]:any)=><div className="stat" key={label}><div className="stathead">{label}<span><Icon size={18}/></span></div><strong>{value}</strong><small className="growth">↗ {change} <em>vs last month</em></small></div>)}</div>
    <div className="dashgrid"><section className="panel chartpanel"><div className="panelhead"><h2>Booking activity</h2><button>Last 7 days⌄</button></div><div className="legend"><span/>Appointments <i/>Completed</div><div className="chart"><div className="axis"><span>800</span><span>600</span><span>400</span><span>200</span><span>0</span></div><div className="plot"><div className="lines"><i/><i/><i/><i/><i/></div><div className="bars">{[["Mon",42,26],["Tue",62,39],["Wed",48,33],["Thu",75,50],["Fri",57,38],["Sat",88,61],["Sun",68,45]].map(([d,a,b]:any)=><div className="barcol" key={d}><div className="barpair"><i style={{height:a+"%"}}/><i style={{height:b+"%"}}/></div><small>{d}</small></div>)}</div></div></div></section>
    <section className="panel revenue"><div className="panelhead"><h2>Revenue overview</h2><MoreHorizontal size={18}/></div><strong>₹34,200</strong><p>Total booking fees collected</p><div className="progress"><i/></div><div className="revenueitem"><span>Successful bookings</span><b>6,840</b></div><div className="revenueitem"><span>Platform fee per booking</span><b>₹5</b></div><div className="revenueitem"><span>Doctor registrations</span><b>₹12,400</b></div><div className="target"><span>Monthly target</span><b>72% achieved</b></div></section></div>
    <section className="panel tablepanel"><div className="panelhead"><h2>Recent appointments</h2><button onClick={()=>setActive("appointments")}>View all appointments →</button></div><Table kind="appointments"/><div className="hint">Sample preview data · Connect Supabase to load live platform records.</div></section>
    <div className="lower"><section className="panel"><div className="panelhead"><h2>Doctor verification queue</h2><button onClick={()=>setActive("doctors")}>Manage doctors →</button></div>{doctors.filter(d=>d.status==="Pending").map(d=><div className="doctorrow" key={d.id}><div className="avatar pale">RV</div><span><b>{d.name}</b><small>{d.specialty} · {d.city}</small></span><Badge value="Pending"/></div>)}</section><section className="panel"><div className="panelhead"><h2>Quick actions</h2></div><div className="quick"><button onClick={()=>setActive("doctors")}><Stethoscope/>Review doctors</button><button onClick={()=>setActive("payments")}><IndianRupee/>Check payments</button><button onClick={()=>setActive("reports")}><FileBarChart2/>View reports</button></div></section></div>
   </>:active==="appointments"||active==="doctors"||active==="patients"?<section className="panel tablepanel"><div className="panelhead"><h2>{title} directory</h2><span className="muted">Search using the top bar</span></div><Table kind={active}/><div className="hint">Sample preview data · Live database integration is the next milestone.</div></section>:<><div className="modulegrid">{(modules[active]?.items??[]).map((item,i)=><section className="panel module" key={item}><span>0{i+1}</span><h3>{item}</h3><p>Module scaffold ready for database integration and operational workflows.</p><button>Configure module ↗</button></section>)}</div><div className="notice"><b>Implementation note</b><p>This module is currently a structured UI scaffold. Live data, permissions and write actions will be connected after Supabase configuration.</p></div></>}
   <footer>© 2026 Vistraro <span>Admin Console · Secure Operations</span></footer></div>
  </main>
 </div>;
}