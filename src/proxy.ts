import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Attach Cloudflare geolocation timezone header when browser cookie isn't set yet
  const cfTz =
    (request as NextRequest & { cf?: { timezone?: string } }).cf?.timezone ||
    request.headers.get("cf-timezone") ||
    "";
  const nextWithTz = () => {
    if (!cfTz) return NextResponse.next();
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-user-tz", cfTz);
    return NextResponse.next({ request: { headers: requestHeaders } });
  };

  if (
    pathname === "/login" ||
    pathname.startsWith("/contract/") ||
    pathname.startsWith("/api/contract/") ||
    pathname.startsWith("/quote/") ||
    pathname.startsWith("/api/quote/") ||
    pathname.startsWith("/review/") ||
    pathname.startsWith("/api/review/") ||
    pathname.startsWith("/api/subscriptions/notice/") ||
    pathname.startsWith("/payment/") ||
    pathname.startsWith("/api/health") ||
    pathname.startsWith("/api/cron/") ||
    pathname.startsWith("/api/webhooks/")
  ) {
    return nextWithTz();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionToken(token);

  if (!session) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Enforce mandatory password change on first login or after Manager/Admin reset
  if (
    session.mustChangePassword &&
    pathname !== "/change-password" &&
    !pathname.startsWith("/api/")
  ) {
    return NextResponse.redirect(new URL("/change-password", request.url));
  }

  if (pathname === "/change-password") {
    return NextResponse.next();
  }

  const groups = session.groups || [];
  const isDeveloper = groups.includes("DEVELOPER");
  const isOwner = groups.includes("OWNER") || isDeveloper;
  const isManager = groups.includes("MANAGER");
  const isSales = groups.includes("SALES_REP");
  const isDesign = groups.includes("DESIGN");
  const isCleanerOnly =
    groups.includes("CLEANER") && !isOwner && !isManager && !isSales && !isDesign;
  const isDesignOnly =
    isDesign && !isOwner && !isManager && !isSales && !groups.includes("CLEANER");

  // Cleaners can only access Cleaner Portal, Calendar, Alerts, and their Photo/Payment/Notification APIs
  if (
    isCleanerOnly &&
    pathname !== "/cleaner" &&
    !pathname.startsWith("/cleaner/") &&
    !pathname.startsWith("/calendar") &&
    !pathname.startsWith("/notifications") &&
    !pathname.startsWith("/api/notifications/") &&
    !pathname.startsWith("/api/jobs/") &&
    !pathname.startsWith("/api/photos/") &&
    !pathname.startsWith("/api/payments/links/")
  ) {
    return NextResponse.redirect(new URL("/cleaner", request.url));
  }

  // Design role can only access Designer Dashboard, Calendar, Websites & SEO, SEO, Alerts, and Notification/Attachment/GSC APIs
  if (
    isDesignOnly &&
    !pathname.startsWith("/designer") &&
    !pathname.startsWith("/calendar") &&
    !pathname.startsWith("/websites-seo") &&
    !pathname.startsWith("/seo") &&
    !pathname.startsWith("/notifications") &&
    !pathname.startsWith("/api/notifications/") &&
    !pathname.startsWith("/api/websites-seo/") &&
    !pathname.startsWith("/api/gsc/") &&
    !pathname.startsWith("/api/seo/") &&
    !pathname.startsWith("/api/auth/callback/google")
  ) {
    return NextResponse.redirect(new URL("/designer", request.url));
  }

  if (pathname.startsWith("/admin") && !isOwner) {
    const url = new URL("/leads", request.url);
    url.searchParams.set("error", "admin_restricted");
    return NextResponse.redirect(url);
  }

  if (pathname.startsWith("/finance") && !isOwner && !isManager) {
    const url = new URL("/leads", request.url);
    url.searchParams.set("error", "finance_restricted");
    return NextResponse.redirect(url);
  }

  if (
    (pathname.startsWith("/contracts") ||
      pathname.startsWith("/api/contracts/") ||
      pathname.startsWith("/invoices") ||
      pathname.startsWith("/api/invoices/")) &&
    !isOwner &&
    !isManager &&
    !isSales
  ) {
    const url = new URL("/leads", request.url);
    url.searchParams.set("error", "contracts_restricted");
    return NextResponse.redirect(url);
  }

  if (pathname.startsWith("/records") && !isOwner) {
    const url = new URL("/leads", request.url);
    url.searchParams.set("error", "admin_restricted");
    return NextResponse.redirect(url);
  }

  if (pathname.startsWith("/sales") && !isSales) {
    const url = new URL(isOwner || isManager ? "/dashboard" : "/leads", request.url);
    url.searchParams.set("error", "sales_restricted");
    return NextResponse.redirect(url);
  }

  if (pathname.startsWith("/designer") && !isDesign) {
    const url = new URL(isOwner || isManager ? "/dashboard" : "/leads", request.url);
    url.searchParams.set("error", "designer_restricted");
    return NextResponse.redirect(url);
  }

  if (
    pathname.startsWith("/websites-seo") &&
    !isOwner &&
    !isManager &&
    !isDesign
  ) {
    const url = new URL("/leads", request.url);
    url.searchParams.set("error", "websites_seo_restricted");
    return NextResponse.redirect(url);
  }

  if (
    (pathname === "/cleaner" || pathname.startsWith("/cleaner/")) &&
    !groups.includes("CLEANER") &&
    !isOwner &&
    !isManager
  ) {
    const url = new URL("/leads", request.url);
    url.searchParams.set("error", "cleaner_portal_restricted");
    return NextResponse.redirect(url);
  }

  return nextWithTz();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|sw.js|manifest.json|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
