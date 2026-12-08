import type { createClient as CreateClientFn } from "./server.ts";

export interface VerifyAdminAuthOptions {
  getClient?: typeof CreateClientFn;
  requiredRole?: "admin" | "staff";
}

export async function verifyAdminAuth(
  optionsOrGetClient?: typeof CreateClientFn | VerifyAdminAuthOptions
) {
  const options: VerifyAdminAuthOptions =
    typeof optionsOrGetClient === "function"
      ? { getClient: optionsOrGetClient }
      : optionsOrGetClient || {};
  const requiredRole = options.requiredRole ?? "staff";

  const resolveClient =
    options.getClient ?? (await import("./server.ts")).createClient;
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

  if (requiredRole === "admin" && profile.role !== "admin") {
    throw new Error("UNAUTHORIZED: Administrator permissions required.");
  }

  return { supabase, user, role: profile.role as "admin" | "editor" };
}
