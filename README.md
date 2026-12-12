# Survey Builder

A lightweight, self-hosted web survey tool for academic and empirical research.

The project prioritizes:
- question-level branching logic,
- a polished participant experience,
- secure researcher/admin workflows,
- reliable response collection and export.

## Tech Stack

- Next.js (App Router)
- React
- TypeScript
- Tailwind CSS

## Local Setup

1. Install dependencies:
   - `npm install`
2. Start development server:
   - `npm run dev`
3. Open:
   - `http://localhost:3000`

## Scripts

- `npm run dev` - start local development server
- `npm run lint` - run ESLint
- `npm run typecheck` - run TypeScript checks
- `npm run test` - run Node test runner (baseline scaffold)
- `npm run build` - production build
- `npm run start` - run production server

## Environment and Secrets

- Use `.env*` files for local configuration.
- Never commit credentials, tokens, or private keys.
- Google Sheets credentials (for response storage) must stay server-side only.
- Super-admin bootstrap requires:
  - `SUPER_ADMIN_EMAIL`
  - `SUPER_ADMIN_PASSWORD` (local/dev) or `SUPER_ADMIN_PASSWORD_HASH` (`scrypt$...`)
  - optional `SUPER_ADMIN_DISPLAY_NAME`
- Researcher sessions require:
  - `AUTH_SESSION_SECRET` (long random secret used to sign HTTP-only session cookies)
- Optional collaborator bootstrap:
  - `COLLABORATOR_ACCOUNTS_JSON` (JSON array of collaborator accounts with assigned survey IDs)
- Survey catalog:
  - Optional `SURVEYS_JSON` bootstrap only when no durable snapshot exists
  - Create from dashboard; edit via `/researcher/surveys/[surveyId]`
- Collaborators:
  - Env seed via `COLLABORATOR_ACCOUNTS_JSON`
  - Super-admin manage UI at `/researcher/admin`
- App state durability:
  - `APP_STORAGE_PROVIDER=memory` (default) or `file`
  - File mode writes `./data/app-state.json` (surveys + collaborators)
  - Prefer `file` for self-hosted/long-running Node; use `memory` + env seed on ephemeral serverless
- Response storage:
  - `RESPONSE_STORAGE_PROVIDER=memory` (default), `file`, or `google_sheets`
  - File mode writes `./data/survey-responses.json`
  - For Google Sheets: `GOOGLE_SHEETS_SPREADSHEET_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`
- Copy `.env.example` to `.env.local` and set values for local development.

## Design References

- Local design references are kept in `Design/` and are ignored by Git.
- These assets inform UI direction but are not production runtime dependencies.

## Deployment

- Target hosting: Docker on a dedicated VM (`docker compose`).
- Production image uses Next.js `output: "standalone"`.
- Caddy terminates HTTPS (Let’s Encrypt) and reverse-proxies to the app.
- Domain: `gittersurvey.in` / `www.gittersurvey.in` (see `Caddyfile`).
- App state (`APP_STORAGE_PROVIDER=file`) persists under a bind-mounted `data/` directory.
- The survey VM uses `APP_STORAGE_PROVIDER=file` and `RESPONSE_STORAGE_PROVIDER=file`.
- Set `AUTH_COOKIE_SECURE=true` when serving over HTTPS.
- Copy `.env.example` to `.env` on the host, set secrets, then:

```bash
# VM layout /opt/survey-builder/{app,data,backups}
mkdir -p ../data && sudo chown -R 1001:1001 ../data
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

## Documentation

- Project context: `docs/PROJECT_CONTEXT.md`
- Architecture and decisions: `docs/ARCHITECTURE.md`
- Acceptance criteria: `docs/ACCEPTANCE_CRITERIA.md`
- Next implementation tasks: `docs/PHASE2_AUTH_TASKS.md`

## Current routes

- Public participant survey: `/s/<public-slug>` (survey id and retired slugs redirect here)
- Researcher login: `/researcher/login`
- Researcher dashboard: `/researcher/dashboard`
- Researcher preview (isolated): `/researcher/preview/<surveyId>`
- Researcher responses list: `/researcher/responses/demo-survey`
- Response detail: `/researcher/responses/demo-survey/<response-id>`
- Export CSV/XLSX:
  - `/researcher/responses/demo-survey/export?format=csv`
  - `/researcher/responses/demo-survey/export?format=xlsx`
