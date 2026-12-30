"use client";
import {useEffect,useMemo,useSyncExternalStore,useState} from "react";
import Link from "next/link";
import {usePathname} from "next/navigation";

type WorkspaceSearchPayload = {
 results?: Array<{
  id: string;
  label: string;
  description: string;
  href: string;
  kind: "shipment"|"document";
 }>;
 error?: string;
 partial?: boolean;
};

function getThemeSnapshot(): "dark"|"light" { return document.documentElement.dataset.theme==="light"?"light":"dark"; }
function getThemeServerSnapshot(): "dark"|"light" { return "dark"; }
function subscribeTheme(callback:()=>void) { window.addEventListener("kyrqen-theme-change",callback); window.addEventListener("storage",callback); return ()=>{ window.removeEventListener("kyrqen-theme-change",callback); window.removeEventListener("storage",callback); }; }

const destinations=[
 {label:"Overview",href:"/dashboard",description:"Workspace summary"},
 {label:"Intake inbox",href:"/workspace/inbox",description:"Inbound packet notices"},
 {label:"Needs review",href:"/workspace/queue",description:"Pending source documents"},
 {label:"Shipment archive",href:"/workspace/vault",description:"Approved records and audit activity"},
 {label:"Supplier ledger",href:"/workspace/suppliers",description:"Source-derived counterparty activity"},
 {label:"Financial protection",href:"/workspace/protection",description:"Trade-risk and free-time controls"},
 {label:"Carrier invoice audit",href:"/workspace/invoice-audit",description:"Recorded quote and vendor charge comparisons"},
 {label:"Supplier evidence",href:"/workspace/supplier-risk",description:"Source-derived supplier signals"},
 {label:"Integrations",href:"/workspace/integrations",description:"Connected intake and webhook settings"},
 {label:"Workspace settings",href:"/workspace/settings",description:"Organization access overview"},
 {label:"Security",href:"/security",description:"Platform safeguards"},
 {label:"Pricing & packet plans",href:"/pricing",description:"Compare packet tiers and estimate monthly cost"}
];

export default function WorkspaceNavigation() {
 const pathname=usePathname();
 const [open,setOpen]=useState(false);
 const [query,setQuery]=useState("");
 const [remoteResults,setRemoteResults]=useState<Array<{id:string;label:string;description:string;href:string;group:string}>>([]);
 const [searchError,setSearchError]=useState("");
 const [partial,setPartial]=useState(false);
 const [loading,setLoading]=useState(false);
 const theme=useSyncExternalStore(subscribeTheme,getThemeSnapshot,getThemeServerSnapshot);
 const isWorkspace=pathname==="/dashboard"||pathname.startsWith("/workspace");
 useEffect(()=>{
  const stored=window.localStorage.getItem("kyrqen-theme");
  const initial=stored==="light"?"light":"dark";
  document.documentElement.dataset.theme=initial;
  window.dispatchEvent(new Event("kyrqen-theme-change"));
 },[]);
 useEffect(()=>{
  function handleKeyDown(event:KeyboardEvent) {
   if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==="k"){
    event.preventDefault();
    setQuery("");
    setRemoteResults([]);
    setSearchError("");
    setPartial(false);
    setLoading(false);
    setOpen(true);
   }
   else if(event.key==="Escape"){setOpen(false);setLoading(false);}
  }
  window.addEventListener("keydown",handleKeyDown);
  return ()=>window.removeEventListener("keydown",handleKeyDown);
 },[]);
 useEffect(()=>{
  if(!open||query.trim().length<2) return;
  const controller=new AbortController();
  const timer=window.setTimeout(async()=>{
   setLoading(true);
   setSearchError("");
   try{
    const response=await fetch("/api/workspace/search?q="+encodeURIComponent(query.trim()),{
     method:"GET",cache:"no-store",credentials:"same-origin",signal:controller.signal
    });
    const payload=await response.json() as WorkspaceSearchPayload;
    if(!response.ok) throw new Error(payload.error||"Workspace search failed.");
    setRemoteResults((payload.results??[]).map(item=>({
     id:item.id,label:item.label,description:item.description,href:item.href,
     group:item.kind==="shipment"?"SHIPMENT":"DOCUMENT"
    })));
    setPartial(Boolean(payload.partial));
   }catch(error){
    if(error instanceof Error&&error.name==="AbortError") return;
    setRemoteResults([]);
    setSearchError(error instanceof Error?error.message:"Workspace search failed.");
   }finally{
    if(!controller.signal.aborted) setLoading(false);
   }
  },180);
  return ()=>{window.clearTimeout(timer);controller.abort();};
 },[open,query]);
 function toggleTheme(){
  const next=theme==="dark"?"light":"dark";
  document.documentElement.dataset.theme=next;
  window.localStorage.setItem("kyrqen-theme",next);
  window.dispatchEvent(new Event("kyrqen-theme-change"));
 }
 const visibleDestinations=useMemo(()=>{
  const available=isWorkspace
   ? destinations
   : destinations.filter(item=>item.href==="/pricing"||item.href==="/security");
  const needle=query.trim().toLowerCase();
  const pages=needle?available.filter(item=>(item.label+" "+item.description).toLowerCase().includes(needle)):available;
  return [
   ...pages.map(item=>({...item,key:"page-"+item.href,group:"PAGE"})),
   ...remoteResults.map(item=>({...item,key:item.id}))
  ];
 },[query,isWorkspace,remoteResults]);
 return <>
  {isWorkspace ? <aside className="workspace-sidebar" aria-label="Workspace navigation">
   <Link className="brand sidebar-brand" href="/dashboard"><span className="brand-mark" aria-hidden="true"><i/><i/><i/></span><span>Kyrqen</span></Link>
   <div className="workspace-switcher"><span className="workspace-avatar">K</span><span><strong>Current workspace</strong><small>Organization access</small></span><span className="switcher-chevron" aria-hidden="true">⌄</span></div>
   <p className="sidebar-label">Workspace</p>
   <nav className="sidebar-links">{destinations.map(item=><Link className={pathname===item.href||(item.href!=="/dashboard"&&pathname.startsWith(item.href))?"sidebar-link is-active":"sidebar-link"} href={item.href} key={item.href}><span className="sidebar-link-dot" aria-hidden="true"/>{item.label}</Link>)}</nav>
   <div className="sidebar-bottom"><button className="quick-search-button" type="button" onClick={()=>{setQuery("");setRemoteResults([]);setSearchError("");setPartial(false);setLoading(false);setOpen(true);}}><span>Search workspace</span><kbd>Ctrl K</kbd></button><button className="theme-toggle-button" type="button" onClick={toggleTheme} aria-pressed={theme==="dark"}><span>{theme==="dark"?"Dark control mode":"Daylight office mode"}</span><kbd>{theme==="dark"?"Switch to light":"Switch to dark"}</kbd></button><span className="sidebar-version">Kyrqen · Operations workspace</span></div>
  </aside> : null}
  {open?<div className="command-overlay" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget){setOpen(false);setLoading(false);}}}>
   <section className="command-dialog" role="dialog" aria-modal="true" aria-labelledby="command-title">
    <div className="command-heading"><h2 id="command-title">Go to</h2><button type="button" aria-label="Close quick search" onClick={()=>{setOpen(false);setLoading(false);}}>Esc</button></div>
    <input autoFocus value={query} onChange={event=>{
      const value=event.target.value;
      setQuery(value);
      setRemoteResults([]);
      setSearchError("");
      setPartial(false);
      setLoading(false);
     }} placeholder="Search B/L, container, booking, shipper or filename…" aria-label="Search workspace records and pages"/>
    <nav className="command-results" aria-label="Search results">
     {visibleDestinations.map(item=><Link href={item.href} key={item.key} onClick={()=>{setOpen(false);setLoading(false);}}><span><strong>{item.label}</strong><small>{item.description}</small></span><kbd>{item.group}</kbd></Link>)}
     {!visibleDestinations.length&&!loading&&!searchError?<p>No matching pages or shipment records.</p>:null}
     {loading?<p role="status">Searching your workspace…</p>:null}
     {searchError?<p role="alert">{searchError}</p>:null}
     {partial?<p>Some container or workspace metadata could not be searched. Other results are shown.</p>:null}
    </nav>
    <p className="command-hint">Press Ctrl K or Cmd K to open this search. Results respect your workspace access.</p>
   </section>
  </div>:null}
 </>;
}
