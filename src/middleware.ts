import { type NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import type { Database } from "@/lib/supabase/types";

export async function middleware(request: NextRequest) {
  if (!hasSupabaseEnv()) {
    return NextResponse.next({ request });
  }

  if (shouldForwardOAuthCode(request.nextUrl)) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/auth/callback";
    return NextResponse.redirect(redirectUrl);
  }

  let response = NextResponse.next({ request });
  const sessionHeaders = new Headers();
  const redirectWithSession = (url: URL) => {
    const redirect = NextResponse.redirect(url);
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    sessionHeaders.forEach((value, name) => redirect.headers.set(name, value));
    return redirect;
  };
  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          // Large sessions span several cookies, so build the response once
          // and attach them all: rebuilding it per cookie keeps only the last.
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });
          // Responses that set session cookies must never be cached.
          Object.entries(headers).forEach(([name, value]) => {
            sessionHeaders.set(name, value);
            response.headers.set(name, value);
          });
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user && request.nextUrl.pathname.startsWith("/dashboard")) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/login";
    redirectUrl.searchParams.set(
      "next",
      `${request.nextUrl.pathname}${request.nextUrl.search}`
    );
    return redirectWithSession(redirectUrl);
  }

  if (user && shouldRequireOnboarding(request.nextUrl.pathname)) {
    const { data: profile } = await supabase
      .from("users")
      .select("onboarded_at")
      .eq("id", user.id)
      .single();

    // A failed read is not "not onboarded": let the page load and handle it.
    if (profile && !profile.onboarded_at) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = "/dashboard/welcome";
      redirectUrl.search = "";
      // Keep deep links (e.g. a contract opened from a reminder email) so the
      // welcome page can continue to them. Plain /dashboard is its default.
      if (request.nextUrl.pathname !== "/dashboard") {
        redirectUrl.searchParams.set(
          "next",
          `${request.nextUrl.pathname}${request.nextUrl.search}`
        );
      }
      return redirectWithSession(redirectUrl);
    }
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map)$).*)",
  ],
};

function hasSupabaseEnv() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

function shouldRequireOnboarding(pathname: string) {
  return (pathname === "/dashboard" || pathname.startsWith("/dashboard/")) && pathname !== "/dashboard/welcome";
}

function shouldForwardOAuthCode(url: URL) {
  return url.searchParams.has("code") && !url.pathname.startsWith("/auth/callback");
}
