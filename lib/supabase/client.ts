import { createBrowserClient } from "@supabase/ssr";
import { getSupabasePublicConfig } from "./config";

export function createClient() {
  const { supabaseUrl, supabaseKey } = getSupabasePublicConfig();

  return createBrowserClient(supabaseUrl || "", supabaseKey || "");
}
