"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

function makeSlug(name: string) {
  const base = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);

  const suffix = randomUUID().replace(/-/g, "").slice(0, 6);
  return (base || "workspace") + "-" + suffix;
}

export async function createOrganizationAction(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  if (name.length < 2 || name.length > 150) {
    redirect("/dashboard?error=organization-name");
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) redirect("/login");

  const { error } = await supabase.from("organizations").insert({
    name,
    slug: makeSlug(name),
    created_by: authData.user.id
  });

  if (error) {
    console.error("Organization creation failed:", error.code);
    redirect("/dashboard?error=organization-create");
  }

  // The database trigger assigns the creator the owner role atomically.
  revalidatePath("/dashboard");
  redirect("/dashboard");
}

export async function signOutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
