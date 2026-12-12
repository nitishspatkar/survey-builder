# Architecture

Current product behavior is listed in `docs/ACCEPTANCE_CRITERIA.md`. The notes below record the foundation and later decisions. Production runs on Docker with file-backed app state and responses.

# Architecture (Initial Foundation)

## Current Foundation

- Framework: Next.js (App Router) with TypeScript.
- Styling: Tailwind CSS.
- Deployment target: Vercel.
- Repository includes local `Design/` reference assets (Git-ignored).

## High-Level Boundaries

### Application Responsibilities

The application owns:
- authentication and session handling,
- authorization and collaborator access control,
- survey definitions and question configuration,
- branching logic evaluation and validation,
- preview/live isolation,
- response validation and submission flow,
- export shaping (CSV/XLSX).

### Google Sheets Responsibilities

Google Sheets is used as a response destination, not as an application state engine.

Sheets should not hold:
- authoritative auth/authorization rules,
- branching logic source-of-truth,
- survey editing state.

## Planned Persistence Direction

Use a lightweight application datastore for core app state in upcoming phases:
- users/admins/collaborators,
- survey metadata and structure,
- branching rules and publication state.

This keeps authorization and branching integrity enforceable server-side.

## Security Baseline

- No public researcher registration by default.
- Super-admin bootstrapped through secure configuration.
- Server-side authorization required for researcher/admin operations.
- Server-side validation for participant submissions.
- Secrets and credentials only via environment variables.

## Branching Logic Design Direction

Implement branching as a dedicated, testable module:
- deterministic evaluation,
- condition operators per question type,
- support for AND/OR condition composition,
- destination validation and loop safety checks,
- publication-time validation warnings/errors.

Avoid scattering branching logic across UI components.

## Phase 2 Kickoff Tasks (Auth Baseline)

1. Implement super-admin bootstrap mechanism via secure environment configuration.
2. Create researcher authentication flow and session handling.
3. Protect researcher routes with server-side authorization checks.
4. Define baseline authorization model:
   - super-admin (global access),
   - survey collaborator (assigned-survey access).
5. Add tests for unauthorized access to protected routes and resources.

## Implemented in Phase 2 Task 1

- Added a server-only super-admin bootstrap module at `lib/auth/super-admin.ts`.
- Bootstrap readiness is driven by environment configuration:
  - `SUPER_ADMIN_EMAIL` (required),
  - `SUPER_ADMIN_PASSWORD_HASH` (required, `scrypt$<base64-salt>$<base64-hash>`),
  - `SUPER_ADMIN_DISPLAY_NAME` (optional).
- Exposed a non-secret bootstrap readiness status for operational visibility on the home page.
- Added password verification helper using `scrypt` + `timingSafeEqual` for future login flow wiring.

## Implemented in Phase 2 Task 2

- Added researcher login/logout flow:
  - login page: `app/researcher/login/page.tsx`
  - dashboard page: `app/researcher/dashboard/page.tsx`
  - server actions: `app/researcher/login/actions.ts`
- Added secure session utilities in `lib/auth/session.ts`:
  - signed session token creation/verification (HMAC-SHA256),
  - HTTP-only cookie storage with `sameSite=lax`,
  - production `secure` cookie flag,
  - server-side session guard helper for protected pages.
- Added `AUTH_SESSION_SECRET` requirement to environment configuration.

## Implemented in Phase 2 Task 3

- Added route-level protection in `middleware.ts` for `/researcher/:path*`.
- Middleware behavior:
  - redirects unauthenticated requests for non-login researcher routes to `/researcher/login`,
  - preserves intended destination in `next` query parameter.
- Middleware intentionally does not trust cookie validity; it checks for cookie presence only.
- Cryptographic session validation remains enforced in server-side page guards (`requireResearcherSession`) to keep authorization decisions authoritative.

## Implemented in Phase 2 Task 4

- Added a baseline researcher directory model in `lib/auth/researcher-directory.ts`:
  - super-admin from bootstrap env,
  - optional collaborators from `COLLABORATOR_ACCOUNTS_JSON`,
  - collaborator survey assignments (`assignedSurveyIds`).
- Added server-side authorization helpers in `lib/auth/authorization.ts`:
  - `requireSuperAdminSession()`,
  - `requireSurveyAccess(surveyId)`,
  - `canAccessSurvey(session, surveyId)`.
- Added role/scope-protected pages:
  - `/researcher/admin` (super-admin only),
  - `/researcher/surveys/[surveyId]` (requires survey assignment for collaborators).
- Session payload now includes `assignedSurveyIds` for authorization checks after login.

## Implemented in Phase 2 Task 5

- Added deterministic auth/access tests in:
  - `tests/auth/researcher-directory.test.mts`
  - `tests/auth/session-and-authorization.test.mts`
- Test coverage includes:
  - valid and invalid researcher authentication,
  - session token integrity and expiry behavior,
  - role/survey-scope authorization boundaries.
- Updated `npm test` to run the TypeScript test suite with:
  - `node --import tsx --test "tests/**/*.test.mts"`.

## Phase 3 Branching Engine Baseline

- Added dedicated branching engine module at `lib/survey/branching.ts`.
- Implemented core capabilities:
  - question and rule typing,
  - condition evaluation (`equals`, `contains`, numeric comparisons, answered checks),
  - deterministic next-question resolution with ordered rule matching,
  - support for `end` destination.
- Implemented baseline validation:
  - unknown source/condition/destination references,
  - missing conditions/rules,
  - non-prior condition references,
  - static unreachable-question detection,
  - potential loop warnings.
- Added targeted tests in `tests/branching/engine.test.mts` covering navigation, AND/OR behavior, survey termination, invalid references, loop and reachability warnings.

## Participant Runtime Baseline

- Added in-app survey catalog and domain model in `lib/survey/catalog.ts`.
- Added participant runtime helpers in `lib/survey/runtime.ts`:
  - visible-question computation based on branching path,
  - required/type validation for visible questions.
- Added participant-facing route:
  - `/s/[surveyId]` with `mode=all|single`.
- Added preview route for researchers:
  - `/researcher/preview/[surveyId]` (isolated from live submissions).
- Added submission API endpoint:
  - `POST /api/surveys/[surveyId]/responses`
  - enforces live `open` status and supports preview submissions without live persistence.

## Response Management and Export Baseline

- Added response facade in `lib/survey/responses.ts`.
- Added pluggable storage providers in `lib/survey/storage/`:
  - `memory` (default, process memory),
  - `google_sheets` (durable writes/reads via Google Sheets API).
- Provider selection via `RESPONSE_STORAGE_PROVIDER`.
- Live participant submissions write through the selected provider.
- Researcher response management routes:
  - `/researcher/responses/[surveyId]` (count/list + export),
  - `/researcher/responses/[surveyId]/[responseId]` (detail view).
- Export module and route:
  - CSV/XLSX generation in `lib/survey/export.ts`,
  - download endpoint at `/researcher/responses/[surveyId]/export`.
- Authorization enforced for response pages and export route via survey-scope checks.

### Google Sheets storage notes

- Uses a service account (server-side credentials only).
- Creates one worksheet tab per survey ID (sanitized title).
- Header row: `response_id`, `submitted_at`, `mode`, then stable question IDs.
- Required env vars:
  - `GOOGLE_SHEETS_SPREADSHEET_ID`
  - `GOOGLE_SERVICE_ACCOUNT_EMAIL`
  - `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`
- Share the target spreadsheet with the service account email (editor access).

## Proxy Convention Migration

- Migrated route guard from deprecated `middleware.ts` to `proxy.ts`.
- Retained same researcher-route behavior while removing deprecation warning during build.

## Survey Builder and Question Types

- Catalog question types now include `likert`, `ranking`, and `matrix` (plus existing choice/text/numeric).
- Runtime validation and participant `SurveyRunner` UI cover all supported types.
- Survey definitions are mutable in-process:
  - seeded `demo-survey`,
  - optional `SURVEYS_JSON` bootstrap,
  - `upsertSurveyRecord` for builder saves.
- Researcher builder UI at `/researcher/surveys/[surveyId]`:
  - Edit / Logic map / Settings / Publish tabs (Gitter UX),
  - add/edit/reorder/duplicate/remove questions,
  - structured logic drawer + path tracer on the logic map,
  - consent/privacy/progress/anonymous settings,
  - publish access controls (open/close dates, response limit, optional password).
- Survey settings live on `SurveyRecord.settings` and gate participant access (incl. spam honeypot/rate limit).
- Sections (`sections[]` + `question.sectionId`) and choice `allowOther` are first-class in editor/runner/export.
- Participant flow (`/s/[surveyId]`) covers password gate, consent, progress, ranking confirm, review, thank-you; preview mirrors it without persistence.
- Responses support exclude-from-export and delete; export dialog configures CSV/XLSX layout options.
- Save API: `PUT /api/surveys/[surveyId]` (survey-scoped authorization).
- Duplicate/delete API: `POST` / `DELETE /api/surveys/[surveyId]`.
- Create API: `POST /api/surveys` (authenticated researchers; collaborators auto-assigned; optional `template: pilot`).
- Dashboard lists accessible surveys with responses/preview/edit plus duplicate/delete actions.
## Collaborator Management

- Super-admin UI at `/researcher/admin` for create/update/remove collaborators and survey assignments.
- Collaborator directory is env-seeded (`COLLABORATOR_ACCOUNTS_JSON`) then managed via shared app state.
- Authorization checks use live collaborator assignments (not only session snapshot).
- API: `/api/collaborators` (super-admin only).

## Durable App State

- Shared runtime in `lib/app-state/` stores surveys + collaborators together.
- Providers:
  - `memory` (default): process-local; seeds from demo + env JSON.
  - `file`: persists to `./data/app-state.json` (atomic write).
- Selection via `APP_STORAGE_PROVIDER`.
- Mutations (survey upsert, collaborator upsert/remove/assign) persist immediately when using `file`.
- Notes:
  - File provider suits self-hosted/long-running Node processes.
  - Ephemeral serverless hosts (e.g. default Vercel filesystem) should keep `memory` and bootstrap via env, or introduce an external DB later.
