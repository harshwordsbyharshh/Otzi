import { createClient } from "./server";

export async function verifyAdminAuth() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("UNAUTHORIZED: Session expired or invalid.");
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (
    error ||
    !profile ||
    (profile.role !== "admin" && profile.role !== "editor")
  ) {
    throw new Error("UNAUTHORIZED: Insufficient permissions.");
  }

  return { supabase, user, role: profile.role as string };
}
