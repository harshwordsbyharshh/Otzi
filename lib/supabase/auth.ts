import type { createClient as CreateClientFn } from "./server.ts";

export async function verifyAdminAuth(getClient?: typeof CreateClientFn) {
  const resolveClient =
    getClient ?? (await import("./server.ts")).createClient;
  const supabase = await resolveClient();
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
