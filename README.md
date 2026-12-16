# Studii

A mobile-first study-room finder for Columbia University — real-time study-room
availability on a campus map. Pick a date, time, and duration, and hand off to the
library's booking system to reserve.

Built for **COMS W4170 — User Interface Design (Fall 2026), Team 6.**

**Live preview:** https://studii-space.vercel.app/
**Repository:** https://github.com/IsmaelOlivarez/Studii

The repo holds two deliverables:

- **`studiiSnM/`** — the **smoke-and-mirrors prototype** used for concept testing
  (Checkpoint 3). A single self-contained HTML file with Wizard-of-Oz data.
- **`studii-app/`** — the **final app**: a Next.js + Supabase build wired to **live**
  Columbia LibCal availability across six libraries on three campuses.

---

## Open & run

### Smoke-and-mirrors prototype (`studiiSnM/`)

No build step, no dependencies, no backend — it's one HTML file.

```bash
git clone https://github.com/IsmaelOlivarez/Studii.git
cd Studii/studiiSnM
```

Then just open `index.html` in any modern browser (double-click it, or drag it into a
browser tab). An internet connection is only needed to load the web fonts. The
availability data is hardcoded in the `SCHEDULE` object near the top of the inline
`<script>` — edit a room's `busy[]` ranges to flip it open/booked live.

### Final app (`studii-app/`)

A Next.js app backed by Supabase. The deployed version is live at the preview link
above; to run it locally:

```bash
git clone https://github.com/IsmaelOlivarez/Studii.git
cd Studii/studii-app
npm install
```

Create a `studii-app/.env.local` with the server-side credentials:

```bash
SUPABASE_URL=...                 # Supabase project URL
SUPABASE_SERVICE_ROLE_KEY=...    # service-role key (server-only; bypasses RLS)
REFRESH_SECRET=...               # shared secret protecting POST /api/refresh
```

Then start the dev server:

```bash
npm run dev
```

Open http://localhost:3000. The app reads availability from Supabase; a scheduled poller
(`POST /api/refresh`, run by a Supabase `pg_cron` job in production) is the only thing
that calls LibCal. For a quick local run without live data, the deployed preview is the
easiest way to see it working.

---

## Tools used

**Smoke-and-mirrors prototype**
- Plain **HTML, CSS, and JavaScript** — single file, no framework, no build.
- Fonts: **Fraunces**, **Hanken Grotesk**, and **Spline Sans Mono** (Google Fonts).

**Final app**
- **Next.js 16** (App Router) + **React 19** + **TypeScript**.
- **Supabase** (Postgres) — availability cache, per-IP rate limiting, and scheduled
  refresh via `pg_cron` / `pg_net`.
- **`@supabase/supabase-js`** client.
- Custom "paper & ink" CSS design system (no Tailwind); fonts via **`next/font`**.
- **ESLint** (`eslint-config-next`) for linting.
- Deployed on **Vercel**.

---

## Acknowledgments

- **Columbia University Libraries** and **Springshare LibCal** — the live availability
  data source and booking handoff. Studii reads a cached, normalized copy of the LibCal
  grid and deep-links to the official LibCal page to complete a reservation; it never
  auto-books (booking requires Columbia UNI/SSO login).
- **Supabase** — Postgres, scheduled jobs, and realtime infrastructure.
- **Next.js / Vercel** — framework, `create-next-app` scaffold, and hosting.
- **Google Fonts** — Fraunces, Hanken Grotesk, and Spline Sans Mono.
- The Butler Library Floor 4 plan (`studiiSnM/reference/`) informed the schematic
  floor-plan layout.

---

## AI usage

We used AI assistance (**Anthropic's Claude**, via Claude Code) as a coding aid during
development — scaffolding, refactoring, debugging, and CSS/layout work. The **original
architecture and system design, and all UI design, were created by the team** (human).
AI was not used for design or research decisions. Every change was directed, reviewed,
and verified by the team, and no participant data from user testing was shared with any
AI tool.

---

_Last editted: Tuesday, December 15, 2026 at 8:52 PM EST_
