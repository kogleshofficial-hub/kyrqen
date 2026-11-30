import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ParamsSchema = z.object({ notificationId: z.string().uuid() });

export async function PATCH(
  _request: Request,
  { params }: { params: Promise<{ notificationId: string }> }
) {
  const { notificationId } = await params;
  if (!ParamsSchema.safeParse({ notificationId }).success) {
    return NextResponse.json({ error: "Notification not found." }, { status: 404 });
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const { data, error } = await supabase
    .from("organization_notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", notificationId)
    .is("read_at", null)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("[Kyrqen] Notification read update failed:", error.code);
    return NextResponse.json({ error: "The alert could not be updated." }, { status: 500 });
  }

  return NextResponse.json({
    success: true,
    updated: Boolean(data)
  }, { headers: { "Cache-Control": "no-store" } });
}
