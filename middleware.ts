import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "@/lib/supabase-config";

const publicPaths = ["/login", "/admin/login", "/unauthorized", "/book", "/booking/status", "/b", "/business", "/doctor"];

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const isPublicPath = publicPaths.some((path) => pathname === path || pathname.startsWith(path + "/"));
  const isBusinessWorkspace = pathname === "/business" || pathname.startsWith("/business/");
  const userAgent = request.headers.get("user-agent") ?? "";
  if (isBusinessWorkspace && !userAgent.includes("VistraroApp/1.0")) {
    return NextResponse.redirect(new URL("/admin/login", request.url));
  }
  const url = SUPABASE_URL;
  const key = SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    if (isPublicPath) return NextResponse.next();
    return NextResponse.redirect(new URL("/admin/login?config=required", request.url));
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet: { name: string; value: string; options?: any }[]) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      }
    }
  });

  if (isPublicPath) {
    if (pathname === "/login" || pathname === "/admin/login") {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: isAdmin } = await supabase.rpc("is_vistraro_super_admin");
        if (isAdmin === true) return NextResponse.redirect(new URL("/admin", request.url));
      }
    }
    return response;
  }

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/admin/login", request.url));

  const { data: isAdmin, error } = await supabase.rpc("is_vistraro_super_admin");
  if (error || isAdmin !== true) return NextResponse.redirect(new URL("/unauthorized", request.url));
  return response;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
