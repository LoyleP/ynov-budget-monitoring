import { NextResponse, type NextRequest } from "next/server";
import { readSession, SESSION_COOKIE } from "@/lib/session";

export async function proxy(request: NextRequest) {
  // No login on localhost: the page is skipped and everything is open.
  if (process.env.NODE_ENV === "development") {
    return request.nextUrl.pathname.startsWith("/login")
      ? NextResponse.redirect(new URL("/budget", request.url))
      : NextResponse.next();
  }
  const email = await readSession(request.cookies.get(SESSION_COOKIE)?.value);
  const onLogin = request.nextUrl.pathname.startsWith("/login");
  if (!email && !onLogin) return NextResponse.redirect(new URL("/login", request.url));
  if (email && onLogin) return NextResponse.redirect(new URL("/budget", request.url));
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
