"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Props = { userId: string; email: string; emailVerified?: boolean; fullName: string; organizationId: string; organizationName: string; role: string; initialPreferences?: Partial<Preferences> };
type Preferences = { homePort: string; weightUnit: "KG" | "LB" | "MT"; language: "en" | "ms" | "zh" | "es"; strictContainer: boolean; strictWeight: boolean; weightTolerance: number; incoterms: boolean; localOcr: boolean };

export default function WorkspaceSettingsForm(props: Props) {
  const [fullName, setFullName] = useState(props.fullName);
  const [company, setCompany] = useState(props.organizationName);
  const [prefs, setPrefs] = useState<Preferences>({ homePort:props.initialPreferences?.homePort || "MYPKG", weightUnit:props.initialPreferences?.weightUnit || "KG", language:props.initialPreferences?.language || "en", strictContainer:props.initialPreferences?.strictContainer ?? true, strictWeight:props.initialPreferences?.strictWeight ?? true, weightTolerance:props.initialPreferences?.weightTolerance ?? 2, incoterms:props.initialPreferences?.incoterms ?? true, localOcr:props.initialPreferences?.localOcr ?? true });
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const firstPreferenceRender = useRef(true);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (firstPreferenceRender.current) {
      firstPreferenceRender.current = false;
      return;
    }
    if (saveTimer.current) clearTimeout(saveTimer.current);
    window.localStorage.setItem("kyrqen-workspace-preferences", JSON.stringify(prefs));
    saveTimer.current = setTimeout(async () => {
      try {
        const supabase = createClient();
        const { error } = await supabase.auth.updateUser({ data: { kyrqen_preferences: prefs } });
        if (error) throw error;
        setNotice("Preferences updated ✓");
      } catch {
        setNotice("Preferences are saved on this device. Sign in again and retry if they do not sync.");
      }
    }, 550);
    return () => { if (saveTimer.current) clearTimeout(saveTimer.current); };
  }, [prefs]);
  function change<K extends keyof Preferences>(key: K, value: Preferences[K]) { setPrefs(current => ({ ...current, [key]: value })); }
  async function save() {
    setBusy(true); setNotice("");
    if (!fullName.trim() || !company.trim()) { setNotice("Enter your name and company name before saving."); setBusy(false); return; }
    if (prefs.homePort && !/^[A-Z]{5}$/.test(prefs.homePort)) { setNotice("Enter a five-letter port code, such as MYPKG."); setBusy(false); return; }
    try {
      const supabase = createClient();
      const { error: profileError } = await supabase.auth.updateUser({ data: { full_name: fullName, kyrqen_preferences: prefs } });
      if (profileError) throw profileError;
      const { error: workspaceError } = await supabase.from("organizations").update({ name: company.trim() }).eq("id", props.organizationId);
      if (workspaceError) throw workspaceError;
      setNotice("Saved ✓");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not save settings."); }
    finally { setBusy(false); }
  }
  async function resetPassword() {
    const supabase = createClient();
    const { error } = await supabase.auth.resetPasswordForEmail(props.email, { redirectTo: window.location.origin + "/auth/callback?next=/reset-password" });
    setNotice(error ? error.message : "Password reset link sent to your email.");
  }
  async function downloadData() {
    setNotice("");
    try {
      const response = await fetch("/api/workspace/export", { credentials: "same-origin", cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Workspace data could not be exported.");
      const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "kyrqen-workspace-data.json";
      anchor.click();
      URL.revokeObjectURL(url);
      setNotice("Workspace data exported ✓");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Workspace data could not be exported.");
    }
  }
  const field = "grid gap-1 text-sm font-semibold text-slate-700";
  const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900";
  return <div className="grid gap-5">
    <section className="panel p-5"><h2 className="text-lg font-bold text-slate-900">My account</h2><div className="mt-4 grid gap-3"><label className={field}>Full name<input className={input} value={fullName} onChange={e=>setFullName(e.target.value)} maxLength={120}/></label><label className={field}>Email<input className={input+" bg-slate-100"} value={props.email} readOnly/>{props.emailVerified ? <span className="text-xs font-semibold text-emerald-700">Verified ✓</span> : <span className="text-xs text-slate-500">Email status not confirmed</span>}</label><div className="flex flex-wrap gap-2"><button type="button" className="button button-primary" disabled={busy} onClick={save}>Save Profile</button><button type="button" className="button button-secondary" onClick={resetPassword}>Send Password Reset Email</button></div></div></section>
    <section className="panel p-5"><h2 className="text-lg font-bold text-slate-900">Company and trade defaults</h2><div className="mt-4 grid gap-3 sm:grid-cols-2"><label className={field}>Workspace / Company Name<input className={input} value={company} onChange={e=>setCompany(e.target.value)} maxLength={150}/></label><label className={field}>Default home port<input className={input} value={prefs.homePort} onChange={e=>change("homePort",e.target.value.toUpperCase())} maxLength={5}/><small className="font-normal text-slate-500">e.g. MYPKG, SGSIN, CNSHA, NLRTM</small></label><label className={field}>Default weight unit<select className={input} value={prefs.weightUnit} onChange={e=>change("weightUnit",e.target.value as Preferences["weightUnit"])}><option>KG</option><option>LB</option><option>MT</option></select></label><label className={field}>Default Supplier Message Language<select className={input} value={prefs.language} onChange={e=>change("language",e.target.value as Preferences["language"])}><option value="en">English</option><option value="ms">Bahasa Melayu</option><option value="zh">Mandarin</option><option value="es">Spanish</option></select></label></div><button type="button" className="button button-primary mt-4" disabled={busy} onClick={save}>Save Workspace Defaults</button></section>
    <section className="panel p-5"><h2 className="text-lg font-bold text-slate-900">Document Check Rules</h2><div className="mt-4 grid gap-4">
      <label className="flex items-center justify-between gap-4 text-sm font-semibold text-slate-700">Strict ISO 6346 Container Check<input type="checkbox" checked={prefs.strictContainer} onChange={e=>change("strictContainer",e.target.checked)}/></label>
      <label className="flex items-center justify-between gap-4 text-sm font-semibold text-slate-700">Use weight mismatch checks<input type="checkbox" checked={prefs.strictWeight} onChange={e=>change("strictWeight",e.target.checked)}/></label>
      <label className={field}>Weight Mismatch Tolerance: {prefs.weightTolerance}%<div className="grid gap-1"><input type="range" min="0" max="5" step="0.5" value={prefs.weightTolerance} onChange={e=>change("weightTolerance",Number(e.target.value))}/><div className="flex justify-between text-xs font-normal text-slate-500"><span>0% (Exact Match)</span><span>5% (VGM Tolerance)</span></div></div></label>
      <label className="flex items-center justify-between gap-4 text-sm font-semibold text-slate-700">Incoterms vs. Freight Prepaid / Collect Check<input type="checkbox" checked={prefs.incoterms} onChange={e=>change("incoterms",e.target.checked)}/></label>
      <label className="flex items-center justify-between gap-4 text-sm font-semibold text-slate-700">Auto-Run Local OCR on Scanned PDFs<input type="checkbox" checked={prefs.localOcr} onChange={e=>change("localOcr",e.target.checked)}/></label>
    </div><button type="button" className="button button-primary mt-5" disabled={busy} onClick={save}>Save settings</button></section>
    <section className="panel p-5"><h2 className="text-lg font-bold text-slate-900">Plan, Security &amp; Data Export</h2><dl className="mt-3 grid gap-2 text-sm text-slate-700"><div><dt className="inline font-semibold">Role: </dt><dd className="inline">{props.role.toLowerCase() === "owner" ? "Workspace Owner" : props.role.charAt(0).toUpperCase() + props.role.slice(1)}</dd></div><div><dt className="inline font-semibold">Workspace ID: </dt><dd className="inline break-all">{props.organizationId}</dd></div><div><dt className="inline font-semibold">Plan: </dt><dd className="inline">Global Beta · Free</dd></div><div><dt className="inline font-semibold">RLS isolation: </dt><dd className="inline">Active</dd></div></dl><button type="button" className="button button-secondary mt-4" onClick={downloadData}>Download Workspace Backup (JSON)</button></section>
    {notice ? <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm font-semibold text-emerald-800" role="status">{notice}</p> : null}
  </div>;
}
