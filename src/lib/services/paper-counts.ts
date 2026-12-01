import { Ratelimit } from "@upstash/ratelimit";
import Paper from "@/db/papers";
import { type PaperCounts } from "@/interface";
import { connectToDatabase } from "@/lib/database/mongoose";
import { redis } from "@/lib/utils/redis";

export type PaperActivity = "view" | "download";

const countedField = { view: "views", download: "downloads" } as const;

const visitorsPerAddress = 50;

const oncePerVisitor = redis
  ? new Ratelimit({ redis, limiter: Ratelimit.fixedWindow(1, "1 h"), prefix: "paper-counts" })
  : null;

const capPerAddress = redis
  ? new Ratelimit({
      redis,
      limiter: Ratelimit.fixedWindow(visitorsPerAddress, "1 h"),
      prefix: "paper-counts-address",
    })
  : null;

async function shouldCount(kind: PaperActivity, paperId: string, ip: string, visitorId?: string) {
  if (!oncePerVisitor || !capPerAddress) return true;

  const visitor = visitorId ? `${ip}::${visitorId}` : ip;
  const firstForVisitor = await oncePerVisitor.limit(`${visitor}::${kind}::${paperId}`);
  if (!firstForVisitor.success) return false;
  if (!visitorId) return true;

  const underCap = await capPerAddress.limit(`${ip}::${kind}::${paperId}`);
  return underCap.success;
}

export async function countPaperActivity(
  kind: PaperActivity,
  paperIds: string[],
  ip: string,
  visitorId?: string,
): Promise<Record<string, PaperCounts>> {
  await connectToDatabase();

  const firstTimes = await Promise.all(
    paperIds.map((paperId) => shouldCount(kind, paperId, ip, visitorId)),
  );
  const newlyCounted = paperIds.filter((_, index) => firstTimes[index]);

  if (newlyCounted.length > 0) {
    await Paper.updateMany(
      { _id: { $in: newlyCounted } },
      { $inc: { [countedField[kind]]: 1 } },
    );
  }

  const papers = await Paper.find(
    { _id: { $in: paperIds } },
    { views: 1, downloads: 1 },
  ).lean();

  return Object.fromEntries(
    papers.map((paper) => [
      String(paper._id),
      { views: paper.views ?? 0, downloads: paper.downloads ?? 0 },
    ]),
  );
}
