# Distributed Job Scheduler

A production-inspired distributed job scheduling platform: authenticated projects/queues, REST APIs for
immediate/delayed/scheduled/recurring/batch jobs, a horizontally-scalable worker pool with atomic job
claiming, retries with configurable backoff + Dead Letter Queue, and a live React dashboard.

See `docs/` for the architecture diagram, ER diagram, full API reference, and the design-decisions
write-up (major trade-offs explained).

```
distributed-job-scheduler/
├── backend/          Express API + worker service (TypeScript, Prisma, SQLite)
│   ├── prisma/schema.prisma   database schema
│   ├── src/                   API, services, worker, scheduler
│   └── tests/                 Jest unit + integration tests
├── frontend/         React dashboard (Vite)
└── docs/             architecture, ER diagram, API docs, design decisions
```

## 1. Prerequisites

- Node.js 18+ and npm (check with `node -v`)
- VS Code (recommended extensions: "Prisma", "ESLint")

## 2. Backend setup

```bash
cd backend
npm install
cp .env.example .env          # defaults work out of the box (SQLite file DB)
npx prisma generate
npx prisma migrate dev --name init
npm run seed                  # optional demo data + a login you can use immediately
```

Start the **API server** (terminal 1):
```bash
npm run dev:api
# → API server listening on http://localhost:4000
```

Start at least one **worker process** (terminal 2 — open a second VS Code terminal with the `+` icon
or `` Ctrl+Shift+` ``):
```bash
npm run dev:worker
# → [worker] started id=... concurrency=5
```

You can run `npm run dev:worker` again in a third terminal to simulate a second worker and watch them
race to claim jobs without ever double-claiming one.

Run the tests:
```bash
npm test
```

## 3. Frontend setup

```bash
cd frontend
npm install
npm run dev
# → open the printed http://localhost:5173 URL
```

Log in with the seeded demo account: `[email protected]` / `password123` (or register a new
organization from the API directly — see `docs/api-documentation.md`).

## 4. Opening this in VS Code

1. Download/unzip the project folder (or clone it once you've pushed it to GitHub — see below).
2. In VS Code: **File → Open Folder…** and select the `distributed-job-scheduler` folder — this opens
   backend, frontend, and docs together in one workspace.
3. Open an integrated terminal with `` Ctrl+` `` (Windows/Linux) or `` Cmd+` `` (Mac), `cd backend`, and
   follow the setup steps above. Open a second terminal (the `+`/split icon in the terminal panel) for
   the worker process, and a third for the frontend.
4. Recommended: install the **Prisma** VS Code extension for schema syntax highlighting, and **ESLint**
   for inline linting.

## 5. Submitting your completed assignment via a Google Form (sharing a link)

Most "paste a link" Google Form submissions expect a link to your code on GitHub (or a similar host),
not a local file path — a grader can't open a path on your machine. The usual flow:

1. **Create a GitHub repository** (github.com → "New repository", any name, e.g. `distributed-job-scheduler`).
   Leave it empty (no README/.gitignore) since you already have one.
2. **Push your project to it** from the VS Code terminal, from inside the `distributed-job-scheduler` folder:
   ```bash
   git init
   git add .
   git commit -m "Distributed job scheduler assignment"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<your-repo-name>.git
   git push -u origin main
   ```
   (Replace the URL with the one GitHub shows you after creating the repo.)
3. **Copy the link to submit**: go to your repository's page on github.com and copy the URL directly
   from your browser's address bar (e.g. `https://github.com/<your-username>/<your-repo-name>`) — that's
   the link the Google Form wants. Make sure the repo's visibility is set to **Public** (or invite the
   grader as a collaborator if it must stay private) so the link is actually openable.
4. Paste that URL into the Google Form's link field and submit.

If your assignment instructions instead ask for a deployed/live URL, you'd deploy the backend
(e.g. Render/Railway — swap `DATABASE_URL` to their managed Postgres) and the frontend (e.g. Vercel/Netlify,
pointing its API calls at your deployed backend URL) and submit that live URL instead — but check your
assignment brief for which one (repo link vs. live link) it's actually asking for, since that determines
which link you copy.

## 6. Everyday commands reference

| Task | Command |
|---|---|
| Inspect the database visually | `cd backend && npx prisma studio` |
| Reset the database | `cd backend && npx prisma migrate reset` |
| Build for production | `npm run build` in `backend/` and `frontend/` |
| Run backend in production | `npm run start:api` and `npm run start:worker` (after `npm run build`) |
