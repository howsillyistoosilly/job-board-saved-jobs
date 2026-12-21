import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadJobs } from "../lib/jobs.js";
import { addSavedId, getSavedJobs, loadSavedIds, removeSavedId, saveIds } from "../lib/saved.js";
import { createApp } from "../server.js";

async function startTestApp(t, savedPath) {
  const dir = savedPath ? null : await mkdtemp(join(tmpdir(), "job-board-test-"));
  const filePath = savedPath ?? join(dir, "saved.json");
  const server = createApp({ savedPath: filePath });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  t.after(async () => {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  return { baseUrl, savedPath: filePath };
}

test("addSavedId keeps one copy and preserves order", () => {
  const first = addSavedId([], "j2");
  assert.deepEqual(first, { ids: ["j2"], added: true });

  const dup = addSavedId(first.ids, "j2");
  assert.deepEqual(dup, { ids: ["j2"], added: false });

  const second = addSavedId(dup.ids, "j5");
  assert.deepEqual(second, { ids: ["j2", "j5"], added: true });
});

test("removeSavedId removes matching id and reports missing ids", () => {
  assert.deepEqual(removeSavedId(["j1", "j2"], "j1"), { ids: ["j2"], removed: true });
  assert.deepEqual(removeSavedId(["j1", "j2"], "j9"), { ids: ["j1", "j2"], removed: false });
});

test("getSavedJobs returns full job objects and skips unknown ids", async () => {
  const jobs = await loadJobs();
  const saved = getSavedJobs(jobs, ["j4", "deleted-id", "j1"]);
  assert.deepEqual(saved.map((j) => j.id), ["j4", "j1"]);
  assert.equal(saved[0].company, "Kosha Fintech");
});

test("loadSavedIds returns empty array when file does not exist and round-trips", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "job-board-unit-"));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const file = join(dir, "saved.json");
  assert.deepEqual(await loadSavedIds(file), []);

  await saveIds(["j3", "j1"], file);
  assert.deepEqual(await loadSavedIds(file), ["j3", "j1"]);

  // Ignore stray non-string values if the file was edited manually.
  await writeFile(file, JSON.stringify(["j2", 123, null, "j5"]), "utf8");
  assert.deepEqual(await loadSavedIds(file), ["j2", "j5"]);
});

test("GET /api/saved starts empty and POST saves a job", async (t) => {
  const { baseUrl } = await startTestApp(t);

  const initial = await fetch(`${baseUrl}/api/saved`);
  assert.equal(initial.status, 200);
  assert.deepEqual(await initial.json(), []);

  const created = await fetch(`${baseUrl}/api/saved`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jobId: "j2" }),
  });
  assert.equal(created.status, 201);
  assert.equal((await created.json()).id, "j2");

  const list = await fetch(`${baseUrl}/api/saved`);
  assert.equal(list.status, 200);
  assert.deepEqual((await list.json()).map((j) => j.id), ["j2"]);
});

test("POST /api/saved keeps only one copy when saving the same job twice", async (t) => {
  const { baseUrl } = await startTestApp(t);

  const first = await fetch(`${baseUrl}/api/saved`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jobId: "j1" }),
  });
  assert.equal(first.status, 201);

  const second = await fetch(`${baseUrl}/api/saved`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jobId: " j1 " }),
  });
  assert.equal(second.status, 200);
  assert.equal((await second.json()).id, "j1");

  const list = await fetch(`${baseUrl}/api/saved`);
  assert.deepEqual((await list.json()).map((j) => j.id), ["j1"]);
});

test("POST /api/saved returns clear errors for unknown and bad inputs", async (t) => {
  const { baseUrl } = await startTestApp(t);

  const unknown = await fetch(`${baseUrl}/api/saved`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jobId: "nope" }),
  });
  assert.equal(unknown.status, 404);
  assert.match((await unknown.json()).error, /not found/i);

  for (const body of [{}, { jobId: "" }, { jobId: "   " }, { jobId: 42 }, null, ["j1"]]) {
    const res = await fetch(`${baseUrl}/api/saved`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    assert.equal(res.status, 400);
    assert.ok((await res.json()).error);
  }

  const badJson = await fetch(`${baseUrl}/api/saved`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{not valid json",
  });
  assert.equal(badJson.status, 400);
  assert.match((await badJson.json()).error, /json/i);

  const tooBig = await fetch(`${baseUrl}/api/saved`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jobId: "x".repeat(1024 * 1024 + 10) }),
  });
  assert.equal(tooBig.status, 413);
  assert.match((await tooBig.json()).error, /too large/i);
});

test("DELETE /api/saved/:jobId removes saved jobs and handles errors", async (t) => {
  const { baseUrl } = await startTestApp(t);

  await fetch(`${baseUrl}/api/saved`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jobId: "j3" }),
  });

  const removed = await fetch(`${baseUrl}/api/saved/j3`, { method: "DELETE" });
  assert.equal(removed.status, 200);
  assert.deepEqual(await removed.json(), { removed: "j3" });

  const missing = await fetch(`${baseUrl}/api/saved/j3`, { method: "DELETE" });
  assert.equal(missing.status, 404);
  assert.match((await missing.json()).error, /not found/i);

  const empty = await fetch(`${baseUrl}/api/saved/`, { method: "DELETE" });
  assert.equal(empty.status, 400);

  const badEncoding = await fetch(`${baseUrl}/api/saved/%E0%A4%A`, { method: "DELETE" });
  assert.equal(badEncoding.status, 400);

  const list = await fetch(`${baseUrl}/api/saved`);
  assert.deepEqual(await list.json(), []);
});

test("saved jobs persist across server restarts", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "job-board-persist-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const savedPath = join(dir, "saved.json");

  const first = await startTestApp(t, savedPath);
  const res = await fetch(`${first.baseUrl}/api/saved`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jobId: "j6" }),
  });
  assert.equal(res.status, 201);

  const second = await startTestApp(t, savedPath);
  const list = await fetch(`${second.baseUrl}/api/saved`);
  assert.equal(list.status, 200);
  assert.deepEqual((await list.json()).map((j) => j.id), ["j6"]);
});

test("concurrent POST /api/saved requests keep every saved job", async (t) => {
  const { baseUrl } = await startTestApp(t);
  const ids = ["j1", "j2", "j3", "j4", "j5"];

  const responses = await Promise.all(
    ids.map((jobId) =>
      fetch(`${baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId }),
      }),
    ),
  );
  assert.ok(responses.every((r) => r.status === 201));

  const list = await fetch(`${baseUrl}/api/saved`);
  const savedIds = (await list.json()).map((j) => j.id).sort();
  assert.deepEqual(savedIds, ids);
});

test("existing job search and static routes still work", async (t) => {
  const { baseUrl } = await startTestApp(t);

  const jobs = await fetch(`${baseUrl}/api/jobs?q=remote`);
  assert.equal(jobs.status, 200);
  assert.deepEqual((await jobs.json()).map((j) => j.id), ["j1", "j3", "j6", "j8"]);

  const page = await fetch(`${baseUrl}/`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Saved jobs/);

  const script = await fetch(`${baseUrl}/app.js`);
  assert.equal(script.status, 200);

  const notFound = await fetch(`${baseUrl}/api/nope`);
  assert.equal(notFound.status, 404);
});
