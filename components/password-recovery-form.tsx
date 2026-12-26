"use client";
import { useState,type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function PasswordRecoveryForm({mode}:{mode:"forgot"|"reset"}) {
  const router=useRouter();
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const [confirmPassword,setConfirmPassword]=useState("");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState<string|null>(null);
  const [error,setError]=useState<string|null>(null);
  async function handleSubmit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(null); setMessage(null);
    try {
      const supabase=createClient();
      if(mode==="forgot") {
        const appUrl=process.env.NEXT_PUBLIC_APP_URL||window.location.origin;
        const {error:resetError}=await supabase.auth.resetPasswordForEmail(email.trim(),{redirectTo:appUrl+"/auth/callback?next=/reset-password"});
        if(resetError) throw resetError;
        setMessage("If an account exists for that address, a password reset link will be sent.");
      } else {
        if(password!==confirmPassword) {setError("The passwords do not match.");return;}
        const {error:updateError}=await supabase.auth.updateUser({password});
        if(updateError) throw updateError;
        setMessage("Your password has been updated. Redirecting to sign in.");
        window.setTimeout(()=>router.replace("/login?password=updated"),900);
      }
    } catch(cause) {setError(cause instanceof Error?cause.message:"The request could not be completed. Please try again.");}
    finally {setBusy(false);}
  }
  return <form className="auth-form" onSubmit={handleSubmit}>
    {mode==="forgot"?<>
      <label className="field-label" htmlFor="recovery-email">Work email</label>
      <input id="recovery-email" type="email" required maxLength={254} autoComplete="email" value={email} onChange={event=>setEmail(event.target.value)} placeholder="name@company.com"/>
    </>:<>
      <label className="field-label" htmlFor="new-password">New password</label>
      <input id="new-password" type="password" required minLength={8} maxLength={128} autoComplete="new-password" value={password} onChange={event=>setPassword(event.target.value)} placeholder="At least 8 characters"/>
      <label className="field-label" htmlFor="confirm-password">Confirm new password</label>
      <input id="confirm-password" type="password" required minLength={8} maxLength={128} autoComplete="new-password" value={confirmPassword} onChange={event=>setConfirmPassword(event.target.value)} placeholder="Re-enter your password"/>
    </>}
    {error?<p className="form-error" role="alert">{error}</p>:null}
    {message?<p className="form-success" role="status">{message}</p>:null}
    <button className="button button-primary button-full" type="submit" disabled={busy}>{busy?"Please wait…":mode==="forgot"?"Send reset link":"Update password"}</button>
  </form>;
}
