const list = document.getElementById("jobs");
const savedList = document.getElementById("saved-jobs");
const savedEmpty = document.getElementById("saved-empty");
const savedHeading = document.getElementById("saved-heading");
const status = document.getElementById("status");
const search = document.getElementById("search");

let currentJobs = [];
let savedJobs = [];
let requestSeq = 0;

function formatJob(job) {
  return `${job.title} at ${job.company}, ${job.location}. Rs ${job.stipend.toLocaleString("en-IN")} a month.`;
}

function setError(message = "") {
  status.textContent = message;
}

async function readError(res, fallback) {
  try {
    const data = await res.json();
    return data.error || fallback;
  } catch {
    return fallback;
  }
}

function renderJobs() {
  const savedIds = new Set(savedJobs.map((job) => job.id));
  list.innerHTML = "";

  for (const job of currentJobs) {
    const li = document.createElement("li");
    const text = document.createElement("span");
    text.textContent = formatJob(job);

    const btn = document.createElement("button");
    btn.type = "button";
    const isSaved = savedIds.has(job.id);
    btn.textContent = isSaved ? "Saved" : "Save";
    btn.disabled = isSaved;
    btn.setAttribute("aria-label", isSaved ? `${job.title} is saved` : `Save ${job.title}`);
    btn.addEventListener("click", () => saveJob(job.id, btn));

    li.append(text, btn);
    list.append(li);
  }
}

function renderSaved() {
  savedHeading.textContent = savedJobs.length ? `Saved jobs (${savedJobs.length})` : "Saved jobs";
  savedEmpty.hidden = savedJobs.length > 0;
  savedList.innerHTML = "";

  for (const job of savedJobs) {
    const li = document.createElement("li");
    const text = document.createElement("span");
    text.textContent = formatJob(job);

    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "Remove";
    btn.setAttribute("aria-label", `Remove ${job.title} from saved jobs`);
    btn.addEventListener("click", () => removeJob(job.id, btn));

    li.append(text, btn);
    savedList.append(li);
  }
}

async function show(query = "") {
  const seq = ++requestSeq;
  const res = await fetch(`/api/jobs?q=${encodeURIComponent(query)}`);
  if (!res.ok) {
    setError(await readError(res, "Could not load jobs."));
    return;
  }
  const jobs = await res.json();
  // Ignore older search responses that came back late.
  if (seq !== requestSeq) return;
  currentJobs = jobs;
  renderJobs();
}

async function loadSaved() {
  const res = await fetch("/api/saved");
  if (!res.ok) {
    setError(await readError(res, "Could not load saved jobs."));
    return;
  }
  savedJobs = await res.json();
  renderSaved();
  renderJobs();
}

async function saveJob(jobId, btn) {
  setError();
  btn.disabled = true;
  try {
    const res = await fetch("/api/saved", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId }),
    });
    if (!res.ok) {
      setError(await readError(res, "Could not save that job."));
      btn.disabled = false;
      return;
    }
    await loadSaved();
  } catch {
    setError("Could not save that job.");
    btn.disabled = false;
  }
}

async function removeJob(jobId, btn) {
  setError();
  btn.disabled = true;
  try {
    const res = await fetch(`/api/saved/${encodeURIComponent(jobId)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      setError(await readError(res, "Could not remove that job."));
      btn.disabled = false;
      return;
    }
    await loadSaved();
  } catch {
    setError("Could not remove that job.");
    btn.disabled = false;
  }
}

search.addEventListener("input", () => {
  show(search.value).catch(() => setError("Could not load jobs."));
});
Promise.all([loadSaved(), show()]).catch(() => setError("Could not load the job board."));
