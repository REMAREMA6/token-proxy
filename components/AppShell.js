"use client";
import {useState} from "react";
import Link from "next/link";
import {usePathname} from "next/navigation";
import LogoutButton from "@/components/LogoutButton";
import HelperPanel from "@/components/HelperPanel";

const links=[{href:"/",label:"Proxies"},{href:"/services",label:"Services"},{href:"/connections",label:"Connections"},{href:"/activity",label:"Activity"},{href:"/how",label:"How it works"},{href:"/settings/ai",label:"AI provider"}];

export default function AppShell({children}) {
 const [open,setOpen]=useState(false); const path=usePathname();
 const isActive=href=>href==="/"?path==="/"||path==="/new"||path.startsWith("/proxies/"):path===href||(href==="/services"&&path.startsWith("/services/"));
 return <>
  <a className="skip" href="#main">Skip to content</a>
  <header className="topbar">
   <Link className="logo" href="/"><i/>token proxy</Link>
   <nav className={"nav"+(open?" open":"")} aria-label="Main navigation">
    {links.map(l=><Link key={l.href} href={l.href} className={isActive(l.href)?"active":""} aria-current={isActive(l.href)?"page":undefined} onClick={()=>setOpen(false)}>{l.label}</Link>)}
    <LogoutButton className="logout"/>
   </nav>
   <div className="top-actions">
    <LogoutButton className="logout-top"/>
    <Link className="btn btn-primary" href="/new">+ Add token</Link>
    <button type="button" className="btn mobile-menu" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?"Close":"Menu"}</button>
   </div>
  </header>
  <main id="main" tabIndex={-1}>{children}</main>
  <HelperPanel/>
 </>;
}
