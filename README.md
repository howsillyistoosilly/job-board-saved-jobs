# Job board starter

A small job board for an insiderOne work sample. It is made up: the jobs and
companies are not real.

## Run it

You need Node 20 or newer. There are no packages to install.

```
npm start      # then open http://localhost:3000
npm test       # runs the tests in test/
```

## What is here

- `server.js`: the web server. `GET /api/jobs?q=` lists jobs, `GET /` serves the page.
- `lib/jobs.js`: reading and searching the jobs. Pure functions.
- `jobs.json`: the jobs.
- `public/`: the page and its script.
- `test/`: tests, using Node's built-in test runner.

## Your task

See the work sample brief on insiderOne: add saved jobs (save, list, remove),
with tests, and add a short section to this README about what you built.

## Saved jobs (what I built)

Added the ability for students to save jobs and come back to them later, keeping
everything inside the starter structure with zero dependencies.

- **`lib/saved.js`**: reads/writes saved job IDs to `saved.json` and has small
  pure helpers (`addSavedId`, `removeSavedId`, `getSavedJobs`) matching the
  style of `lib/jobs.js`.
- **`server.js`**: added the three endpoints:
  - `GET /api/saved` returns the full job objects for saved jobs (`[]` if none).
  - `POST /api/saved` with `{ "jobId": "..." }` saves a job (`201`), keeps a
    single copy on duplicates (`200`), and returns clear `400`/`404`/`413` JSON
    errors for bad JSON, missing/blank/non-string IDs, unknown jobs, or
    oversized bodies.
  - `DELETE /api/saved/:jobId` removes a saved job (`200`) or returns `404` if
    it isn't saved (`400` for empty or malformed IDs).
- **`public/index.html` & `public/app.js`**: added a **Save** button on each
  job (switches to a disabled **Saved** button once saved), a **Saved jobs**
  section with a count and empty state, a **Remove** button on each saved item,
  and an inline error message if a request fails.
- **`test/saved.test.js`**: added unit tests for `lib/saved.js` and HTTP tests
  against `createApp()` using Node's built-in test runner and a temp file so
  tests never touch `saved.json`.

### How to run it and the tests

Same as the starter (Node 20+, no install step):

```
npm start      # open http://localhost:3000
npm test       # runs test/jobs.test.js and test/saved.test.js
```

`saved.json` is created automatically in the project root the first time you
save a job.

### One decision I made and why

I stored only an array of job IDs in `saved.json` (like `["j1", "j4"]`) instead
of copying full job objects. That way `jobs.json` stays the single source of
truth: if a job's stipend or title changes, `GET /api/saved` always returns the
latest version, and if a job is removed from `jobs.json`, it won't leave stale
data in the saved list. Writes also go through a temp file rename and a small
promise queue so rapid clicks or crashes don't corrupt or overwrite the file.

### What I would do next

- Add per-user accounts or sessions so each student gets their own saved list
  instead of sharing one `saved.json`.
- Move storage to a real database (like SQLite or Postgres) once there are
  multiple users or higher traffic.
- Add a quick toggle to unsave directly from the main job list too, plus an
  undo toast after removing a job.

### Tool usage note

I used an AI coding assistant to help write the initial implementation across
`lib/saved.js`, the new routes in `server.js`, the UI updates in `public/`, and
`test/saved.test.js`. *(Update this line with anything you reviewed or changed
by hand before submitting.)*
