# Phase 2 Auth Baseline Tasks

This file defines the immediate follow-up implementation tasks after Phase 1 foundation.

## Task 1: Super-Admin Bootstrap

### Scope
- Add a secure bootstrap mechanism for the initial super-admin account via environment configuration.
- Ensure no public researcher registration route exists.

### Acceptance Criteria
- App can initialize exactly one configured super-admin account.
- Super-admin credentials are never hardcoded in source.
- Bootstrap secrets are read server-side only.

## Task 2: Researcher Authentication and Sessions

### Scope
- Implement researcher login/logout flow.
- Establish secure session handling suitable for server-side authorization.

### Acceptance Criteria
- Researchers can authenticate with individual accounts.
- Invalid credentials are rejected with safe error messaging.
- Session state persists across protected researcher pages.

### Status
- Implemented with server actions, secure HTTP-only cookie sessions, and a protected researcher dashboard.

## Task 3: Protected Researcher Routes

### Scope
- Add server-side guards for researcher/admin routes.
- Redirect or block unauthorized access.

### Acceptance Criteria
- Unauthenticated users cannot access researcher routes.
- Authorization checks are enforced server-side (not UI-only).

### Status
- Implemented with route-level middleware guard plus server-side session validation in protected pages.

## Task 4: Baseline Authorization Model

### Scope
- Implement:
  - `super_admin`: unrestricted administrative access.
  - `collaborator`: survey-scoped access to assigned surveys.

### Acceptance Criteria
- Collaborators cannot access unassigned surveys.
- Super-admin can access all surveys and admin actions.

### Status
- Implemented with server-side role and survey-scope guards plus optional collaborator bootstrap configuration.

## Task 5: Auth and Access Tests

### Scope
- Add integration tests for core auth and authorization paths.

### Acceptance Criteria
- Tests cover successful login, failed login, route protection, and survey access boundaries.
- Tests run in CI/local scripts without fragile setup.

### Status
- Implemented with deterministic module-level auth/session/authorization tests via `node --import tsx --test`.
