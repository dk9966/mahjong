import { type NextRequest, NextResponse } from "next/server";
import { updateSession } from "@/lib/auth/middleware";

const protectedRoutes = ["/profile"];
const authRoutes = ["/login"];

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  const needsAuth = protectedRoutes.some((route) => pathname.startsWith(route));
  const isAuthRoute = authRoutes.some((route) => pathname.startsWith(route));

  if (!needsAuth && !isAuthRoute) {
    return NextResponse.next();
  }

  const { supabaseResponse, user } = await updateSession(request);

  if (needsAuth && !user) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  if (isAuthRoute && user) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
