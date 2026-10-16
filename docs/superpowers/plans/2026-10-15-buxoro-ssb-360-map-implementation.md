# Buxoro SSB 360 Map Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a new, independent Buxoro SSB 360° healthcare control platform centered on an interactive Buxoro map, with institution-level drill-down and verified-source status for every metric.

**Architecture:** Create a fresh application and deployment rather than modifying the current production system. The UI flow is Buxoro map → district/city → institution → “Muassasa 360°”; live connectors remain isolated behind server-side adapters, and unavailable sources are shown as unavailable rather than fabricated zeroes.

**Tech Stack:** Node.js/TypeScript, PostgreSQL, server-rendered web UI with modular client-side interaction, SVG/GeoJSON Buxoro map, automated tests, Railway production deployment.

**Spec:** `docs/superpowers/specs/2026-10-15-buxoro-ssb-360-map-design.md`

## Global Constraints

- New GitHub repository; do not overwrite or delete the existing `cccczzzz778-byte/demo` project.
- New Railway project; do not reuse the existing Railway project or production domain.
- Use a real published Buxoro district/city boundary dataset; do not invent geographic boundaries.
- Never invent healthcare statistics; unknown/unavailable values render as `Ma’lumot ulanmagan` / `N/A`.
- Credentials and tokens must be server-side environment variables only and must never be committed to GitHub or exposed to the browser.
- Preserve source provenance and last-updated timestamps for all live metrics.
- Initial production release focuses on 10 modules: Institution passport, Staff, Patients, Admissions, Diseases, Inpatient, DMED/Digital, Equipment/ICT, Appeals/QR, KPI.

## Review Focus

- A district with no institution records must open cleanly and show an empty-state, not fake data.
- An institution with only some connected sources must show live values and `N/A` side-by-side without converting missing values to zero.
- Duplicate/variant district names (`Qorovulbozor/Qoravulbozor`, apostrophe variants) must map deterministically.
- Authentication/session expiration during a live-source request must return a safe re-login state and never leak credentials.
- Map interaction must remain usable on narrow/mobile screens and keyboard-accessible.

---

### Task 1: Fresh repository and project skeleton

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `.gitignore`
- Create: `.env.example`
- Create: `README.md`
- Create: `src/server.ts`
- Test: `tests/health.test.ts`

**Interfaces:**
- Produces: `GET /api/health -> { ok: true, service: "buxoro-ssb-360" }`

- [ ] Write a failing health endpoint test.
- [ ] Run the test and confirm it fails before the server exists.
- [ ] Implement the minimal app/server and health endpoint.
- [ ] Run tests and confirm PASS.
- [ ] Commit `feat: scaffold Buxoro SSB 360`.

### Task 2: PostgreSQL schema for institutions and source provenance

**Files:**
- Create: `src/db/schema.sql`
- Create: `src/db/index.ts`
- Create: `src/domain/institution.ts`
- Test: `tests/db/institution.test.ts`

**Interfaces:**
- Produces: `Institution`, `InstitutionMetric`, `MetricSource` models; institution lookup by district and id.

- [ ] Write failing tests for institution CRUD and missing metric behavior.
- [ ] Run tests and confirm failure.
- [ ] Implement schema and repository functions.
- [ ] Add tests proving missing metrics remain null/N/A, never zero-filled.
- [ ] Run tests and confirm PASS.
- [ ] Commit `feat: add institution data model`.

### Task 3: Buxoro map module

**Files:**
- Create: `public/map/bukhara-boundaries.json`
- Create: `src/map/district-map.ts`
- Create: `public/js/map.js`
- Create: `public/css/map.css`
- Test: `tests/map/district-map.test.ts`

**Interfaces:**
- Produces: normalized district key mapping and interactive district selection event `district:selected`.

- [ ] Add failing tests for all Buxoro district/city name variants.
- [ ] Verify published Buxoro boundary source and vendor a pinned local copy.
- [ ] Implement normalization and SVG/GeoJSON rendering.
- [ ] Add empty-district and keyboard-selection tests.
- [ ] Run tests and confirm PASS.
- [ ] Commit `feat: add interactive Buxoro map`.

### Task 4: Institution browser and 360° shell

**Files:**
- Create: `src/routes/institutions.ts`
- Create: `src/views/dashboard.ts`
- Create: `src/views/institution-360.ts`
- Create: `public/js/institution-360.js`
- Test: `tests/ui/institution-360.test.ts`

**Interfaces:**
- Consumes: institution lookup from Task 2 and district keys from Task 3.
- Produces: `GET /api/institutions?district=...`, `GET /api/institutions/:id/summary`, and 10 module tabs.

- [ ] Write failing tests for district → institution → 360° navigation.
- [ ] Implement institution list and detail shell.
- [ ] Implement the 10 initial module cards with explicit source status.
- [ ] Test partial-source and no-source institutions.
- [ ] Run tests and confirm PASS.
- [ ] Commit `feat: add institution 360 dashboard`.

### Task 5: KPI, Appeals and QR live adapters

**Files:**
- Create: `src/connectors/kpi.ts`
- Create: `src/connectors/appeals.ts`
- Create: `src/connectors/qr.ts`
- Create: `src/connectors/types.ts`
- Create: `src/routes/live.ts`
- Test: `tests/connectors/live.test.ts`

**Interfaces:**
- Produces: `SourceResult<T> = { ok: true; data: T; fetchedAt: string; source: string } | { ok: false; code: string; fetchedAt: string; source: string }`.

- [ ] Write failing adapter tests for success, timeout, auth-required and malformed payloads.
- [ ] Implement server-side adapters without browser credentials.
- [ ] Ensure failed adapters return unavailable status, not zero data.
- [ ] Run tests and confirm PASS.
- [ ] Commit `feat: add verified live source adapters`.

### Task 6: Remaining first-release module data contracts

**Files:**
- Create: `src/domain/modules.ts`
- Create: `src/routes/modules.ts`
- Modify: `src/views/institution-360.ts`
- Test: `tests/modules/contracts.test.ts`

**Interfaces:**
- Produces typed contracts for Passport, Staff, Patients, Admissions, Diseases, Inpatient, DMED/Digital, Equipment/ICT, Appeals/QR and KPI.

- [ ] Write contract tests for nullability/source metadata.
- [ ] Implement module payloads and source badges.
- [ ] Add tests for mixed live/manual/unavailable modules.
- [ ] Run tests and confirm PASS.
- [ ] Commit `feat: define institution monitoring modules`.

### Task 7: Authentication, audit and secret handling

**Files:**
- Create: `src/auth/session.ts`
- Create: `src/auth/middleware.ts`
- Create: `src/audit/log.ts`
- Test: `tests/auth/session.test.ts`

**Interfaces:**
- Produces authenticated admin session and auditable read/write events without storing plaintext passwords.

- [ ] Write failing tests for login, logout, expired session and protected endpoints.
- [ ] Implement secure session handling and server-side secret access.
- [ ] Add a regression test ensuring secrets never appear in rendered HTML/API payloads.
- [ ] Run tests and confirm PASS.
- [ ] Commit `feat: secure dashboard access`.

### Task 8: Production readiness and new Railway deployment

**Files:**
- Create: `railway.toml`
- Create: `Dockerfile` or lock Railway builder configuration
- Modify: `README.md`
- Test: `tests/smoke/production.test.ts`

**Interfaces:**
- Produces: a new Railway production service/domain connected only to the new GitHub repository, plus PostgreSQL and healthcheck.

- [ ] Add production smoke tests for `/api/health`, login page, map page and institution 360 route.
- [ ] Run full test suite locally/CI and confirm PASS.
- [ ] Create a new Railway project and PostgreSQL service.
- [ ] Connect the new GitHub repository and set required non-committed environment variables.
- [ ] Deploy and wait for Railway health to become SUCCESS.
- [ ] Verify the public domain and key routes against production.
- [ ] Commit `chore: finalize production deployment`.

### Task 9: Final verification

**Files:**
- Modify: `README.md`

**Interfaces:**
- Consumes all prior tasks.

- [ ] Run the complete automated test suite.
- [ ] Verify mobile/narrow map interaction and keyboard district selection.
- [ ] Verify one district with institutions, one empty-state, one partial-source institution and one expired-session path.
- [ ] Verify the old GitHub/Railway production remains untouched and reachable.
- [ ] Record the new GitHub URL, Railway project URL and production domain in README.
- [ ] Commit `docs: record Buxoro SSB 360 production`.
