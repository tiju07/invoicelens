import { NextResponse, type NextRequest } from "next/server";

// Optimistic check only (no cookie → sign in). The API validates the session on every call.
export function proxy(request: NextRequest) {
  if (request.cookies.has("il_session")) return NextResponse.next();
  const login = new URL("/login", request.url);
  login.searchParams.set("next", request.nextUrl.pathname);
  return NextResponse.redirect(login);
}

export const config = { matcher: "/app/:path*" };
