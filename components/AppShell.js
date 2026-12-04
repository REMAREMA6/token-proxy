"use client";
import {useState} from "react";
import Link from "next/link";
import {usePathname} from "next/navigation";
import LogoutButton from "@/components/LogoutButton";

function Glyph({name}) {
 const paths={grid:<><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>,key:<><circle cx="8" cy="15" r="4"/><path d="m11 12 8-8 2 2-2 2 2 2-3 3-2-2-2 2"/></>,activity:<><path d="M3 12h4l3-8 4 16 3-8h4"/></>,shield:<><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/></>,menu:<><path d="M4 6h16M4 12h16M4 18h16"/></>};
 return <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}
export default function AppShell({children,section="overview"}) {
 const [open,setOpen]=useState(false); const path=usePathname();
 const links=[{href:"/",label:"Overview",icon:"grid",key:"overview"},{href:"/#proxies",label:"Proxies",icon:"key",key:"proxies"},{href:"/#activity",label:"Request activity",icon:"activity",key:"activity"}];
 const active=path==="/new"?"proxies":path.startsWith("/proxies/")?"proxies":section;
 return <div className="app-frame">
  {open?<button className="sidebar-backdrop" aria-label="Close navigation" onClick={()=>setOpen(false)}/>:null}
  <aside className={"sidebar"+(open?" open":"")}>
   <Link className="brand" href="/"><span className="brand-mark">t</span><span>token proxy<small>credential gateway</small></span></Link>
   <button className="icon-button sidebar-close" aria-label="Close navigation" onClick={()=>setOpen(false)}>×</button>\n   <button className="icon-button sidebar-close" aria-label="Close navigation" onClick={()=>setOpen(false)}>×</button>
   <div className="nav-label">Workspace</div>
   <nav className="nav-list" aria-label="Main navigation">{links.map(x=><Link key={x.key} className={"nav-link"+(active===x.key?" active":"")} href={x.href} onClick={()=>setOpen(false)}><span className="nav-icon"><Glyph name={x.icon}/></span>{x.label}</Link>)}</nav>
   <div className="sidebar-bottom">
    <div className="secure-note"><span style={{color:"var(--accent)"}}><Glyph name="shield"/></span><strong>Your secrets stay yours</strong><p>Upstream tokens are encrypted and never exposed to connected agents.</p></div>
    <div className="profile-row"><div className="avatar">TP</div><div><strong>Your workspace</strong><span>Personal account</span></div><LogoutButton/></div>
   </div>
  </aside>
  <main className="main-area">
   <header className="topbar"><div style={{display:"flex",alignItems:"center",gap:13}}><button className="icon-button mobile-menu" aria-label="Open navigation" onClick={()=>setOpen(!open)}><Glyph name="menu"/></button><div className="crumb">Workspace <span style={{color:"var(--subtle)"}}>/</span> <strong>{active==="overview"?"Overview":active==="proxies"?"Proxies":"Request activity"}</strong></div></div><div className="topbar-right"><div className="system-status"><i/> Private workspace</div><div className="avatar">TP</div></div></header>
   {children}
  </main>
 </div>;
}