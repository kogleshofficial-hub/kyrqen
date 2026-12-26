import {NextResponse,type NextRequest} from "next/server";
import {createClient} from "@/lib/supabase/server";
function safeNextPath(value:string|null):string {
  return value?.startsWith("/")&&!value.startsWith("//")?value:"/dashboard";
}
export async function GET(request:NextRequest) {
  const code=request.nextUrl.searchParams.get("code");
  const tokenHash=request.nextUrl.searchParams.get("token_hash");
  const type=request.nextUrl.searchParams.get("type");
  const nextPath=safeNextPath(request.nextUrl.searchParams.get("next"));
  const supabase=await createClient();
  let verified=false;
  if(code) {
    const {error}=await supabase.auth.exchangeCodeForSession(code);
    verified=!error;
  } else if(tokenHash&&type==="recovery") {
    const {error}=await supabase.auth.verifyOtp({token_hash:tokenHash,type:"recovery"});
    verified=!error;
  }
  if(verified) return NextResponse.redirect(new URL(nextPath,request.url));
  return NextResponse.redirect(new URL("/login?error=auth-callback",request.url));
}
