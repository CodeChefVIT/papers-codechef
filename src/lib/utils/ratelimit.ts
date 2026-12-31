import { Ratelimit } from "@upstash/ratelimit";
import { redis } from "./redis";

type Window = Parameters<typeof Ratelimit.slidingWindow>[1];

// a new browser id is easy to make, so everyone behind one ip also shares a
// higher cap. it has to fit a whole hostel on the same wifi
const requestsPerIp = 100;

// the prefixes keep limiters with the same window out of each other's redis keys
function allow(name: string, requests: number, window: Window) {
  if (!redis) return null;

  return {
    perBrowser: new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(requests, window),
      prefix: `ratelimit:${name}:browser`,
    }),
    perIp: new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(requestsPerIp, window),
      prefix: `ratelimit:${name}:ip`,
    }),
  };
}

export type RouteRatelimit = NonNullable<ReturnType<typeof allow>>;

export const aiUploadRatelimit = allow("upload", 5, "900 s");

export const paperRequestRatelimit = allow("request", 5, "900 s");

export const subscribeRatelimit = allow("subscribe", 3, "1 h");
