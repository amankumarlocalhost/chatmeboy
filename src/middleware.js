import { NextResponse } from "next/server";

/**
 * Page-level redirects only (UX). Real authorization happens on the server:
 * every API route verifies the session/admin token, and the admin layout
 * verifies the admin token server-side before rendering anything.
 */
const USER_PAGES = ["/chat", "/profile", "/settings"];
const AUTH_PAGES = ["/login", "/register"];

export function middleware(req) {
  const { pathname, search } = req.nextUrl;
  const hasSession = req.cookies.has("cw_session");

  if (USER_PAGES.some((p) => pathname === p || pathname.startsWith(`${p}/`)) && !hasSession) {
    const url = new URL("/login", req.url);
    url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }
  if (AUTH_PAGES.includes(pathname) && hasSession) {
    return NextResponse.redirect(new URL("/chat", req.url));
  }
  if (pathname.startsWith("/admin") && pathname !== "/admin/login" && !req.cookies.has("cw_admin")) {
    return NextResponse.redirect(new URL("/admin/login", req.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/chat/:path*", "/profile/:path*", "/settings/:path*", "/login", "/register", "/admin/:path*"],
};
