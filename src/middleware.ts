import { type NextRequest, NextResponse } from "next/server";
import {
  aiUploadRatelimit,
  paperRequestRatelimit,
  subscribeRatelimit,
  type RouteRatelimit,
} from "./lib/utils/ratelimit";
import { browserIdHeader, isBrowserId } from "./lib/utils/browser-id";
import { getClientIp } from "./lib/utils/rate-limiter";
import { failure } from "@/lib/utils/response"

export const config = {
  matcher: ["/api/upload", "/api/request", "/api/subscribe"],
};

async function checkLimit(request: NextRequest, ratelimit: RouteRatelimit) {
  const ip = getClientIp(request);
  const browserId = request.headers.get(browserIdHeader);
  const hasBrowserId = isBrowserId(browserId);

  const browser = await ratelimit.perBrowser.limit(hasBrowserId ? browserId : `ip:${ip}`);
  const network = browser.success ? await ratelimit.perIp.limit(ip) : null;
  const blockedBy = !browser.success ? "browser" : network?.success ? null : "ip";

  // upstash lets the request through when redis takes over 5 seconds to answer
  if (browser.reason === "timeout" || network?.reason === "timeout") {
    console.error("rate limit skipped, redis did not answer in time");
  }

  // for #584: shows which headers amplify passes on, without logging the ip.
  // remove it once the limits are confirmed on a deployed build
  console.info("rate limit", {
    path: request.nextUrl.pathname,
    hasRequestIp: Boolean(request.ip),
    hasViewerAddress: request.headers.has("cloudfront-viewer-address"),
    forwardedForEntries: request.headers.get("x-forwarded-for")?.split(",").length ?? 0,
    hasBrowserId,
    blockedBy,
    browserRemaining: browser.remaining,
    ipRemaining: network?.remaining,
  });

  return blockedBy;
}

export default async function middleware(request: NextRequest) {
  if (!aiUploadRatelimit || !paperRequestRatelimit || !subscribeRatelimit) {
    if (process.env.NODE_ENV === "production") {
      return failure("rate limiting is not configured", 503);
    }
    return NextResponse.next();
  }

  const { pathname } = request.nextUrl;
  let blockedBy: Awaited<ReturnType<typeof checkLimit>> = null;
  let message = "";

  if (pathname === "/api/upload") {
    blockedBy = await checkLimit(request, aiUploadRatelimit);
    message = "You can upload a maximum of 5 papers every 15 minutes";
  }

  if (pathname === "/api/request") {
    blockedBy = await checkLimit(request, paperRequestRatelimit);
    message = "You can submit a maximum of 5 requests every 15 minutes";
  }

  if (pathname === "/api/subscribe") {
    blockedBy = await checkLimit(request, subscribeRatelimit);
    message = "Maximum of 3 newsletter subscriptions per hour";
  }

  if (blockedBy === "ip") {
    return failure("Too many people on your network are doing this right now, try again later", 429);
  }
  if (blockedBy) {
    return failure(message, 429);
  }

  return NextResponse.next();
}
