import { redis } from "@/lib/utils/redis";
import { Ratelimit } from "@upstash/ratelimit";
import { CustomError } from "./error";

// cloudfront writes cloudfront-viewer-address itself, as "ip:port". it also adds
// the real address to the end of x-forwarded-for, everything before that comes
// from the client and can be made up
export function getClientIp(req: Request): string {
  const viewer = req.headers.get("cloudfront-viewer-address")?.trim();
  if (viewer) {
    return viewer.replace(/:\d+$/, "");
  }
  const xff = req.headers.get("x-forwarded-for");
  if (typeof xff === "string" && xff.length > 0) {
    return xff.split(",").at(-1)?.trim()??"";
  }
  const xri = req.headers.get("x-real-ip");
  if (typeof xri === "string" && xri.length > 0) {
    return xri;
  }
  return "0.0.0.0";
}

export async function rateLimitCheck(req: Request & { ip?: string }, paperId: string) {
  if (!redis) {
    if (process.env.NODE_ENV === "production") {
      throw new CustomError("rate limiting is not configured", 503);
    }
    return;
  }

  const ratelimit = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(3, "1 h"),//per id - 3 request - per hour
    analytics: true,
  });

  const ip = getClientIp(req);
  const key = `${ip}::${paperId}`;
  const { success } = await ratelimit.limit(key);

  if (!success) {
    throw new CustomError("Rate limit exceeded for reporting.", 429);
  }
}