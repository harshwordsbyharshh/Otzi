import React from "react";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { AdminRealtimeProvider } from "@/components/admin/AdminRealtimeProvider";
import { AdminHeaderBar } from "@/components/admin/AdminHeaderBar";

export const dynamic = "force-dynamic";

export default async function ProtectedAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let userEmail = "";
  let userRole = "";
  let initialNewCount = 0;

  try {
    const supabase = await createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      redirect("/admin/login");
    }

    // Server-side authorization check against public.profiles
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
      redirect("/admin/login?error=unauthorized");
    }

    userEmail = user.email ?? "";
    userRole = profile.role;

    const { count } = await supabase
      .from("leads")
      .select("*", { count: "exact", head: true })
      .eq("status", "new");

    initialNewCount = count ?? 0;
  } catch (err: unknown) {
    if (
      err &&
      typeof err === "object" &&
      "digest" in err &&
      typeof (err as { digest: string }).digest === "string" &&
      ((err as { digest: string }).digest.startsWith("NEXT_REDIRECT") ||
        (err as { digest: string }).digest === "DYNAMIC_SERVER_USAGE")
    ) {
      throw err;
    }
    console.error("[ProtectedAdminLayout] Auth verification failed:", err);
    redirect("/admin/login");
  }

  return (
    <AdminRealtimeProvider initialNewCount={initialNewCount}>
      <AdminHeaderBar userEmail={userEmail} role={userRole} />
      <div className="flex flex-col w-full bg-black min-h-[calc(100vh-72px)] text-white">
        {children}
      </div>
    </AdminRealtimeProvider>
  );
}
