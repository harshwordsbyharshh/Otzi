import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { resolveLegacyDomainRedirect } from "@/lib/security/legacyRedirect";

export async function proxy(request: NextRequest) {
  try {
    const legacyRedirectUrl = resolveLegacyDomainRedirect({
      hostHeader: request.headers.get("host") || request.headers.get("x-forwarded-host"),
      method: request.method,
      pathname: request.nextUrl.pathname,
      search: request.nextUrl.search,
      hasNextActionHeader: request.headers.has("next-action"),
    });

    if (legacyRedirectUrl) {
      return NextResponse.redirect(legacyRedirectUrl, 308);
    }

    return await updateSession(request);
  } catch (error) {
    console.error("[proxy] Unexpected error in proxy handler:", error);
    return NextResponse.next({ request });
  }
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - images, media, etc.
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
