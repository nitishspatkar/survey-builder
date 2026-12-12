# Project Context

## Purpose

Build a lightweight, secure, and maintainable web-based survey tool for research teams, with strong support for question-level branching logic.

## Product / UX Source of Truth

- `Design/Gitter.dc.html` is the canonical product and interaction design (Gitter).
- Implementation should follow that prototype for flows, information architecture, and visual language.
- Functional MVP code that diverges should be brought back into alignment with Design.

## In Scope (Current Direction)

- Researcher/admin interface for creating and managing surveys.
- Participant-facing interface for completing surveys with clear UX.
- Question-level branching logic (not section-only branching).
- Survey preview/testing before publication.
- Controlled publishing states (`draft`, `pilot`, `open`/published, `closed`).
- Response collection and export (CSV/XLSX), with Google Sheets as response destination.

## Out of Scope (Unless Explicitly Requested)

- Enterprise SaaS features and billing.
- Multi-tenant platform architecture.
- Heavy analytics/reporting platform.
- AI features and automated statistical interpretation.
- Complex role hierarchy beyond super-admin and collaborator baseline.

## Core Development Principles

- Prefer simple and maintainable solutions.
- Enforce security server-side from the beginning.
- Validate inputs and authorization at boundaries.
- Build incrementally in small verifiable steps.
- Prioritize meaningful tests over coverage vanity.
- Keep participant experience clean, responsive, and accessible.

## Data and Infrastructure Guardrails

- Keep infrastructure minimal and Vercel-compatible.
- Do not expose server-side secrets to client code.
- Do not use Google Sheets as the app logic engine.
- Use stable identifiers for survey entities and response mapping.
