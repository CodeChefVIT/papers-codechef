// Removes duplicate paper requests so the unique index on
// subject + exam + slot + year (added to PaperRequest in #571) can be built.
//
//   npm run dedupe-requests                 lists duplicates, changes nothing
//   npm run dedupe-requests -- --delete     backs up and removes them
//   --collection=<name>                     use another collection (default: paperrequests)
//
// Requests are grouped by subject, exam, slot and year with surrounding spaces
// ignored, since /api/request trims them now. The oldest request in each group
// is kept and the rest are removed. Kept requests with surrounding spaces are
// trimmed so they match what new requests will look like.

import { writeFile } from "node:fs/promises";
import mongoose from "mongoose";

const { EJSON } = mongoose.mongo.BSON;

const fields = ["subject", "exam", "slot", "year"];
const knownExams = ["CAT-1", "CAT-2", "FAT", "Model CAT-1", "Model CAT-2", "Model FAT"];

const shouldDelete = process.argv.includes("--delete");
const collectionName =
  process.argv.find((arg) => arg.startsWith("--collection="))?.split("=")[1] ?? "paperrequests";
const mongoUri = process.env.MONGODB_URI;

if (!mongoUri) {
  console.error("set MONGODB_URI, e.g. node --env-file=.env scripts/dedupe-paper-requests.mjs");
  process.exit(1);
}

const clean = (value) => (typeof value === "string" ? value.trim() : value ?? null);
const keyOf = (request) => JSON.stringify(fields.map((field) => clean(request[field])));
const requestedAt = (request) =>
  request.createdAt instanceof Date ? request.createdAt : request._id.getTimestamp();

function needsTrim(request) {
  return fields.some(
    (field) => typeof request[field] === "string" && request[field] !== request[field].trim(),
  );
}

function findDuplicates(requests) {
  const groups = new Map();
  for (const request of requests) {
    const key = keyOf(request);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(request);
  }

  return [...groups.values()]
    .filter((group) => group.length > 1)
    .map((group) => {
      const [keep, ...remove] = group.sort(
        (a, b) =>
          requestedAt(a) - requestedAt(b) || String(a._id).localeCompare(String(b._id)),
      );
      return { keep, remove };
    });
}

function describe(request) {
  return fields.map((field) => JSON.stringify(request[field] ?? null)).join(" | ");
}

async function main() {
  await mongoose.connect(mongoUri);
  const collection = mongoose.connection.db.collection(collectionName);

  const requests = await collection.find({}).toArray();
  const duplicates = findDuplicates(requests);
  const toRemove = duplicates.flatMap((group) => group.remove);
  const removedIds = new Set(toRemove.map((request) => String(request._id)));
  const toTrim = requests.filter(
    (request) => !removedIds.has(String(request._id)) && needsTrim(request),
  );
  const unknownExams = requests.filter((request) => !knownExams.includes(clean(request.exam)));

  console.log(`${collectionName}: ${requests.length} requests`);
  console.log(
    `${duplicates.length} duplicated papers, ${toRemove.length} extra requests to remove, ${toTrim.length} to trim`,
  );

  for (const { keep, remove } of duplicates) {
    console.log(`\n${describe(keep)}  (${remove.length + 1} requests)`);
    console.log(`  keep    ${keep._id}  ${requestedAt(keep).toISOString()}`);
    for (const request of remove) {
      console.log(`  remove  ${request._id}  ${requestedAt(request).toISOString()}`);
    }
  }

  if (toTrim.length) {
    console.log("\nsurrounding spaces to trim:");
    toTrim.forEach((request) => console.log(`  ${request._id}  ${describe(request)}`));
  }

  if (unknownExams.length) {
    console.log(
      `\nnote: ${unknownExams.length} requests have an exam outside ${knownExams.join(", ")}. they are left as they are`,
    );
    unknownExams.forEach((request) => console.log(`  ${request._id}  ${describe(request)}`));
  }

  if (!shouldDelete) {
    console.log("\nnothing was changed, run again with --delete to apply");
    return;
  }

  if (toRemove.length === 0 && toTrim.length === 0) {
    console.log("\nnothing to change");
    return;
  }

  const backupFile = `paper-request-duplicates-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  await writeFile(
    backupFile,
    EJSON.stringify({ collection: collectionName, removed: toRemove, trimmed: toTrim }, null, 2, {
      relaxed: false,
    }),
  );
  console.log(`\nsaved the removed and trimmed requests to ${backupFile}`);

  if (toRemove.length) {
    const { deletedCount } = await collection.deleteMany({
      _id: { $in: toRemove.map((request) => request._id) },
    });
    console.log(`removed ${deletedCount} duplicate requests`);
  }

  for (const request of toTrim) {
    const trimmed = Object.fromEntries(
      fields
        .filter((field) => typeof request[field] === "string")
        .map((field) => [field, request[field].trim()]),
    );
    await collection.updateOne({ _id: request._id }, { $set: trimmed });
  }
  if (toTrim.length) console.log(`trimmed ${toTrim.length} requests`);

  const left = findDuplicates(await collection.find({}).toArray());
  if (left.length) {
    console.error(
      `\n${left.length} duplicated papers are still there, probably new requests that came in meanwhile. run the script again`,
    );
    process.exitCode = 1;
    return;
  }
  console.log("\nno duplicates left, the unique index can be built now");
}

try {
  await main();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
