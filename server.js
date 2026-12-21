// A small job board: a JSON API and one page. Run with `npm start`.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { findJob, loadJobs, searchJobs } from "./lib/jobs.js";
import {
  DEFAULT_SAVED_PATH,
  addSavedId,
  getSavedJobs,
  loadSavedIds,
  removeSavedId,
  saveIds,
} from "./lib/saved.js";

const PORT = Number(process.env.PORT ?? 3000);
const MAX_BODY_BYTES = 1024 * 1024;

function sendJson(res, status, body) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;

    req.on("data", (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        settled = true;
        reject(Object.assign(new Error("Request body too large"), { status: 413 }));
        req.resume();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString("utf8");
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error("Invalid JSON body"), { status: 400 }));
      }
    });

    req.on("error", (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function decodeJobId(rawId) {
  try {
    return decodeURIComponent(rawId);
  } catch {
    return null;
  }
}

export function createApp({ jobsPath, savedPath = DEFAULT_SAVED_PATH } = {}) {
  // Serialize writes so back-to-back saves/removes don't step on each other.
  let writeQueue = Promise.resolve();
  const runSerialized = (fn) => {
    const result = writeQueue.then(fn);
    writeQueue = result.catch(() => {});
    return result;
  };

  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      if (req.method === "GET" && url.pathname === "/api/jobs") {
        const jobs = await loadJobs(jobsPath);
        return sendJson(res, 200, searchJobs(jobs, url.searchParams.get("q")));
      }

      if (req.method === "GET" && url.pathname === "/api/saved") {
        const [jobs, savedIds] = await Promise.all([loadJobs(jobsPath), loadSavedIds(savedPath)]);
        return sendJson(res, 200, getSavedJobs(jobs, savedIds));
      }

      if (req.method === "POST" && url.pathname === "/api/saved") {
        const body = await readJsonBody(req);
        const rawJobId = body && typeof body === "object" && !Array.isArray(body) ? body.jobId : null;
        const jobId = typeof rawJobId === "string" ? rawJobId.trim() : "";
        if (!jobId) {
          return sendJson(res, 400, { error: "jobId is required" });
        }

        const jobs = await loadJobs(jobsPath);
        const job = findJob(jobs, jobId);
        if (!job) {
          return sendJson(res, 404, { error: `Job "${jobId}" not found` });
        }

        const { added } = await runSerialized(async () => {
          const savedIds = await loadSavedIds(savedPath);
          const next = addSavedId(savedIds, jobId);
          if (next.added) {
            await saveIds(next.ids, savedPath);
          }
          return next;
        });

        return sendJson(res, added ? 201 : 200, job);
      }

      if (req.method === "DELETE" && (url.pathname === "/api/saved" || url.pathname === "/api/saved/")) {
        return sendJson(res, 400, { error: "jobId is required" });
      }

      if (req.method === "DELETE" && url.pathname.startsWith("/api/saved/")) {
        const rawId = url.pathname.slice("/api/saved/".length);
        if (rawId.includes("/")) {
          return sendJson(res, 404, { error: "Not found" });
        }

        const decoded = decodeJobId(rawId);
        const jobId = decoded === null ? "" : decoded.trim();
        if (decoded === null) {
          return sendJson(res, 400, { error: "Invalid job id" });
        }
        if (!jobId) {
          return sendJson(res, 400, { error: "jobId is required" });
        }

        const { removed } = await runSerialized(async () => {
          const savedIds = await loadSavedIds(savedPath);
          const next = removeSavedId(savedIds, jobId);
          if (next.removed) {
            await saveIds(next.ids, savedPath);
          }
          return next;
        });

        if (!removed) {
          return sendJson(res, 404, { error: `Saved job "${jobId}" not found` });
        }
        return sendJson(res, 200, { removed: jobId });
      }

      if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/app.js")) {
        const file = url.pathname === "/" ? "index.html" : "app.js";
        const type = file.endsWith(".html") ? "text/html" : "text/javascript";
        const body = await readFile(new URL(`./public/${file}`, import.meta.url));
        res.writeHead(200, { "content-type": `${type}; charset=utf-8` });
        return res.end(body);
      }
      sendJson(res, 404, { error: "Not found" });
    } catch (err) {
      if (err.status) {
        return sendJson(res, err.status, { error: err.message });
      }
      console.error(err);
      sendJson(res, 500, { error: "Something went wrong" });
    }
  });
}

// Started directly (npm start), not imported by a test.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createApp().listen(PORT, () => console.log(`Job board on http://localhost:${PORT}`));
}
