"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";

// Where Google sends you back to. The connection itself is started from the
// "Connect Google" button on the Add token page.
export default function ConnectGoogleResultPage(){
 const [error,setError]=useState("");
 const [connected,setConnected]=useState("");
 const [proxy,setProxy]=useState("");

 useEffect(()=>{
  const q=new URLSearchParams(window.location.search);
  setError(q.get("error")||"");
  setConnected(q.get("connected")||"");
  setProxy(q.get("proxy")||"");
 },[]);

 if(connected)return <AppShell><div className="page narrow">
  <div className="hero"><h1>Google is <em>connected.</em></h1><p>{connected} is saved as the proxy “{proxy||"Google"}”. The token is encrypted on the server and agents never see it.</p></div>
  <div className="card"><div className="card-body" style={{paddingTop:26}}>
   <p className="muted" style={{margin:"0 0 18px"}}>Next, create a service that uses this proxy and list the Google hosts the agent may reach. Drive and Calendar requests go to www.googleapis.com. Other Google apps have their own host, shown in Google’s API reference for that app.</p>
   <div className="actions"><Link href="/" className="btn">All proxies</Link><Link href="/services/new" className="btn btn-primary">Create a service</Link></div>
  </div></div>
 </div></AppShell>;

 return <AppShell><div className="page narrow">
  <div className="hero"><h1>Google was <em>not connected.</em></h1><p>{error||"Nothing was saved. Start again from the Add token page."}</p></div>
  <div className="card"><div className="card-body" style={{paddingTop:26}}>
   <div className="actions"><Link href="/" className="btn">All proxies</Link><Link href="/new" className="btn btn-primary">Try again</Link></div>
  </div></div>
 </div></AppShell>;
}
