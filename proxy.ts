import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME } from "@/lib/auth/constants";

const LOGIN_PATH = "/researcher/login";

function hasSessionCookie(request: NextRequest): boolean {
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  return Boolean(token && token.trim().length > 0);
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isLoginRoute = pathname === LOGIN_PATH;
  const isInviteRoute = pathname.startsWith("/researcher/invite/");
  const isResearcherRoute = pathname.startsWith("/researcher");
  const hasSession = hasSessionCookie(request);

  if (!isResearcherRoute) {
    return NextResponse.next();
  }

  // Invite links must work before the collaborator has a session.
  if (isInviteRoute) {
    return NextResponse.next();
  }

  if (!isLoginRoute && !hasSession) {
    const url = request.nextUrl.clone();
    url.pathname = LOGIN_PATH;
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/researcher/:path*"],
};

