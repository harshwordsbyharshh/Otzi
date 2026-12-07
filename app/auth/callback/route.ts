import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { resolveSafeAuthRedirectPath } from "@/lib/security/validation";

export async function GET(request: Request) {
    const { searchParams } = new URL(request.url);
    const code = searchParams.get("code");
  const nextPath = resolveSafeAuthRedirectPath(
    searchParams.get("next"),
    "/admin/reset-password"
  );

  if (!code || code.length > 512) {
    return NextResponse.redirect(
      new URL("/admin/login?error=recovery", request.url)
    );
  }

  try {
    const supabase = await createClient();

    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (error) {
        return NextResponse.redirect(
            new URL("/admin/login?error=recovery", request.url)
        );
    }

    return NextResponse.redirect(new URL(nextPath, request.url));
  } catch (err) {
    console.error("[auth/callback] Exception exchanging code:", {
      name: err instanceof Error ? err.name : "UnknownError",
    });
    return NextResponse.redirect(
      new URL("/admin/login?error=recovery", request.url)
    );
  }
}