import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import NotificationInbox, { type InboxNotification } from "@/components/NotificationInbox";

export const metadata: Metadata = { title: "Inbound packet alerts" };
export const dynamic = "force-dynamic";

export default async function WorkspaceNotificationsPage() {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) redirect("/login");

  const { data: organizations, error: organizationsError } = await supabase
    .from("organizations")
    .select("id,name")
    .order("created_at", { ascending: true });

  if (organizationsError) {
    return <main className="inbox-shell"><div className="dashboard-alert">Workspace access could not be loaded.</div></main>;
  }

  const organizationIds = (organizations ?? []).map((organization) => organization.id);
  if (!organizationIds.length) redirect("/dashboard");

  const { data: notifications, error } = await supabase
    .from("organization_notifications")
    .select("id,organization_id,notification_type,title,body,document_ids,created_at,read_at")
    .in("organization_id", organizationIds)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    console.error("[Kyrqen] Notification inbox query failed:", error.code);
    return <main className="inbox-shell"><div className="dashboard-alert">The notification inbox could not be loaded.</div></main>;
  }

  const organizationNames = Object.fromEntries(
    (organizations ?? []).map((organization) => [organization.id, organization.name])
  );

  return (
    <NotificationInbox
      notifications={(notifications ?? []) as InboxNotification[]}
      organizationNames={organizationNames}
    />
  );
}
