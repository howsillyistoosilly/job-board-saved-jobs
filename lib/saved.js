// Reading and writing saved job IDs in a JSON file.
import { readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULT_SAVED_PATH = new URL("../saved.json", import.meta.url);
let tempSeq = 0;

export async function loadSavedIds(path = DEFAULT_SAVED_PATH) {
  try {
    const raw = await readFile(path, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : [];
  } catch (err) {
    // First run: no saved file yet just means nothing is saved.
    if (err.code === "ENOENT") return [];
    throw err;
  }
}

export async function saveIds(ids, path = DEFAULT_SAVED_PATH) {
  const filePath = path instanceof URL ? fileURLToPath(path) : path;
  const tempPath = join(dirname(filePath), `.saved-${process.pid}-${Date.now()}-${tempSeq++}.tmp`);
  // Write to a temp file and rename so a mid-write crash won't corrupt saved.json.
  await writeFile(tempPath, JSON.stringify(ids, null, 2) + "\n", "utf8");
  await rename(tempPath, filePath);
}

/** Add an id if it isn't already saved. Keeps insertion order. */
export function addSavedId(ids, jobId) {
  if (ids.includes(jobId)) {
    return { ids, added: false };
  }
  return { ids: [...ids, jobId], added: true };
}

/** Remove an id if present. */
export function removeSavedId(ids, jobId) {
  const next = ids.filter((id) => id !== jobId);
  return { ids: next, removed: next.length !== ids.length };
}

/** Turn saved IDs into full job objects, skipping any that no longer exist. */
export function getSavedJobs(jobs, savedIds) {
  const byId = new Map(jobs.map((job) => [job.id, job]));
  return savedIds.map((id) => byId.get(id)).filter(Boolean);
}
