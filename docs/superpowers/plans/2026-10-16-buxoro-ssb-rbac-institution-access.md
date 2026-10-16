# Buxoro SSB RBAC & Institution Access Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Buxoro SSB dashboardiga muassasa kesimidagi login-parollar, rolga asoslangan ruxsatlar, TTB/SHTB→OP/OShP ierarxiyasi, admin foydalanuvchi boshqaruvi va scoped ma’lumot kiritish/ko‘rish imkoniyatlarini qo‘shish.

**Architecture:** Mavjud Express + PostgreSQL tizimi saqlanadi. Yangi autentifikatsiya va access-control mantiqi alohida modullarga ajratiladi; `server.js` faqat wiring/middleware/routes bilan ishlaydi. Scope tekshiruvi har bir himoyalangan API so‘rovda server tomonda bajariladi, frontend esa faqat ko‘rinishni moslashtiradi.

**Tech Stack:** Node.js 20+, Express 4, PostgreSQL (`pg`), Node `crypto.scrypt`, mavjud HMAC session cookie, HTML/CSS/vanilla JS, Node built-in test runner.

**Spec:** `docs/superpowers/specs/2026-10-16-buxoro-ssb-rbac-institution-access-design.md`

## Global Constraints

- Rollar: `admin`, `leadership`, `ttb`, `shtb`, `institution`, `op`, `oshp`.
- Parollar bazada ochiq matnda saqlanmaydi; `crypto.scrypt` + random salt ishlatiladi.
- Bloklangan/o‘chirilgan foydalanuvchi mavjud sessiya bilan ham keyingi so‘rovdan boshlab kira olmaydi.
- `leadership`, `ttb`, `shtb` ma’lumot kiritmaydi.
- `op`, `oshp`, `institution` faqat o‘z muassasasi nomidan ma’lumot kiritadi.
- `ttb`/`shtb` faqat o‘z muassasasi va `parent_id` orqali bog‘langan quyi muassasalarni ko‘radi.
- Barcha scope tekshiruvlari server tomonda majburiy.
- Mavjud KPI, QR va murojaatlar integratsiyasi buzilmasligi kerak.
- Production branchga kod testlarsiz qo‘shilmaydi.
- Shaxsiy bemor tibbiy ma’lumotlari bu bosqichda saqlanmaydi.

## Review Focus

- Noto‘g‘ri yoki mavjud bo‘lmagan `institution_id` bilan scope chetlab o‘tilmasligi.
- Bloklangan userning eski cookie sessiyasi ishlamasligi.
- TTB/SHTB boshqa hududdagi muassasa ma’lumotini ko‘ra olmasligi.
- `leadership` POST/PUT/PATCH/DELETE endpointlariga kira olmasligi.
- Admin parol reset qilganda eski parol bekor bo‘lishi va yangi vaqtinchalik parol ishlashi.

---

### Task 1: Auth core — parol, username va permissionlar

**Files:**
- Create: `auth-core.js`
- Create: `test/auth-core.test.js`

**Interfaces:**
- Produces: `normalizeUsername(value) -> string`
- Produces: `hashPassword(password) -> Promise<string>`
- Produces: `verifyPassword(password, encodedHash) -> Promise<boolean>`
- Produces: `permissionsForRole(role) -> {canAdmin:boolean, canViewAll:boolean, canViewChildren:boolean, canWriteOwn:boolean, readOnly:boolean}`
- Produces: `isKnownRole(role) -> boolean`

- [ ] **Step 1: Write failing tests** for username normalization, password hash/verify, invalid hash, all seven roles, and unknown role.
- [ ] **Step 2: Run** `node --test test/auth-core.test.js` and verify FAIL.
- [ ] **Step 3: Implement** the five exported functions in `auth-core.js` using `crypto.randomBytes`, `crypto.scrypt`, and `crypto.timingSafeEqual`.
- [ ] **Step 4: Run** `node --test test/auth-core.test.js` and verify PASS.
- [ ] **Step 5: Commit** `feat: add RBAC auth core`.

### Task 2: Access-control scope engine

**Files:**
- Create: `access-control.js`
- Create: `test/access-control.test.js`

**Interfaces:**
- Consumes: role permission semantics from `auth-core.js`.
- Produces: `buildInstitutionScope({user,institutions}) -> Set<string> | null` where `null` means unrestricted.
- Produces: `canAccessInstitution(scope, institutionId) -> boolean`
- Produces: `filterRowsByScope(rows, scope, {idKeys,nameKeys,institutions}) -> Array`
- Produces: `assertMethodAllowed(user, method) -> boolean`

- [ ] **Step 1: Write failing tests** for admin/leadership unrestricted scope, TTB one-level and nested descendants, OP self-only, missing institution, wrong district, leadership write rejection.
- [ ] **Step 2: Run** `node --test test/access-control.test.js` and verify FAIL.
- [ ] **Step 3: Implement** scope traversal using `parent_id`; never grant access from district name alone.
- [ ] **Step 4: Run** `node --test test/access-control.test.js` and verify PASS.
- [ ] **Step 5: Commit** `feat: add institution scope engine`.

### Task 3: Database schema and bootstrap admin

**Files:**
- Modify: `server.js` (`initDb` area)
- Create: `rbac-db.js`
- Create: `test/rbac-db.test.js`

**Interfaces:**
- Consumes: `hashPassword`, `normalizeUsername` from `auth-core.js`.
- Produces: `ensureRbacSchema(pool) -> Promise<void>`
- Produces: `ensureBootstrapAdmin(pool,{username,password}) -> Promise<void>`
- Produces tables/columns: `institutions.parent_id`, `app_users`, `institution_reports`.

- [ ] **Step 1: Write failing tests** for generated SQL/migration helpers and bootstrap behavior with mocked pool.
- [ ] **Step 2: Run** `node --test test/rbac-db.test.js` and verify FAIL.
- [ ] **Step 3: Implement** idempotent schema creation and bootstrap admin creation only when absent and env credentials are configured.
- [ ] **Step 4: Wire** `ensureRbacSchema` and `ensureBootstrapAdmin` into `initDb()`.
- [ ] **Step 5: Run** `node --test test/rbac-db.test.js test/auth-core.test.js test/access-control.test.js` and verify PASS.
- [ ] **Step 6: Commit** `feat: add RBAC database schema`.

### Task 4: Database-backed login and live session validation

**Files:**
- Create: `rbac-auth.js`
- Modify: `server.js`
- Modify: `core.js` only if session payload must carry user id/version; otherwise keep existing signing functions unchanged.
- Create: `test/rbac-auth.test.js`

**Interfaces:**
- Produces: `loadActiveUser(pool, username) -> Promise<User|null>`
- Produces: `authenticateUser(pool, username, password) -> Promise<User|null>`
- Produces: `sessionUser(pool, signedSession, secret) -> Promise<User|null>`
- Produces middleware: `auth` sets `req.sessionUser` and `req.access`.

- [ ] **Step 1: Write failing tests** for good login, wrong password, blocked user, deleted user, inactive user, and blocked-after-login session.
- [ ] **Step 2: Run** `node --test test/rbac-auth.test.js` and verify FAIL.
- [ ] **Step 3: Implement** DB-backed authentication and update `last_login_at` only on successful login.
- [ ] **Step 4: Replace** current env-only `/api/login`, `/api/session`, and `auth` middleware with DB-backed versions while preserving bootstrap env credentials through Task 3.
- [ ] **Step 5: Ensure** `/api/session` returns `username`, `displayName`, `role`, `roleLabel`, `institution`, `permissions`.
- [ ] **Step 6: Run** all auth tests and verify PASS.
- [ ] **Step 7: Commit** `feat: use database backed sessions`.

### Task 5: Scoped institutions and live dashboard APIs

**Files:**
- Modify: `server.js`
- Modify: `live-integration.js`
- Create: `test/scoped-api.test.js`

**Interfaces:**
- Consumes: `buildInstitutionScope`, `filterRowsByScope`.
- `/api/institutions` returns only rows in caller scope.
- `/api/nazorat/live` filters KPI, QR and appeals rows to caller scope.

- [ ] **Step 1: Write failing tests** with mocked users/institutions proving admin sees all, Jondor TTB sees only Jondor descendants, OP sees only itself, unrelated TTB rows are absent.
- [ ] **Step 2: Run** `node --test test/scoped-api.test.js` and verify FAIL.
- [ ] **Step 3: Implement** scope lookup once per request and apply it to `/api/institutions`.
- [ ] **Step 4: Update** `live-integration.mount(...)` to receive a scope resolver and filter `kpi.rows`, `appeals.rows`, `qr.rows` before response.
- [ ] **Step 5: Use** exact institution IDs when present; fallback by locally registered institution name only inside allowed scope.
- [ ] **Step 6: Run** scoped API tests and existing `test/live.test.js`.
- [ ] **Step 7: Commit** `feat: scope dashboard data by institution`.

### Task 6: Institution report write/read APIs

**Files:**
- Create: `institution-reports.js`
- Modify: `server.js`
- Create: `test/institution-reports.test.js`

**Interfaces:**
- Produces routes mounted under `/api/reports`:
  - `GET /api/reports?period=YYYY-MM`
  - `GET /api/reports/:institutionId?period=YYYY-MM`
  - `PUT /api/reports/:institutionId/:section`
  - `POST /api/reports/:institutionId/:section/submit`
- Payload fields: `period`, `section`, `payload`, `status`.

- [ ] **Step 1: Write failing tests** for OP self-write, OP cross-write forbidden, TTB read descendants, TTB write forbidden, leadership province read, admin write.
- [ ] **Step 2: Run** `node --test test/institution-reports.test.js` and verify FAIL.
- [ ] **Step 3: Implement** period validation, JSON payload size limit, upsert by `(institution_id,period,section)`, and audit calls.
- [ ] **Step 4: Ensure** submitted records remain editable only for admin unless later reopened; OP/OShP receives `409` when attempting to edit submitted record.
- [ ] **Step 5: Run** report tests and verify PASS.
- [ ] **Step 6: Commit** `feat: add scoped institution reporting`.

### Task 7: Admin user-management APIs

**Files:**
- Create: `admin-rbac.js`
- Modify: `server.js`
- Create: `test/admin-rbac.test.js`

**Interfaces:**
- Produces admin-only routes:
  - `GET /api/admin/users`
  - `POST /api/admin/users`
  - `PUT /api/admin/users/:id`
  - `POST /api/admin/users/:id/block`
  - `POST /api/admin/users/:id/unblock`
  - `POST /api/admin/users/:id/reset-password`
  - `DELETE /api/admin/users/:id`
  - `PUT /api/admin/institutions/:id/parent`
- Never returns `password_hash`.

- [ ] **Step 1: Write failing tests** for create, duplicate username, invalid role, block/unblock, password reset, soft delete, self-delete protection, non-admin forbidden, parent cycle rejection.
- [ ] **Step 2: Run** `node --test test/admin-rbac.test.js` and verify FAIL.
- [ ] **Step 3: Implement** admin-only middleware and APIs with audit logging.
- [ ] **Step 4: Ensure** `reset-password` returns only the temporary password provided by admin in that request; no stored password can ever be read back.
- [ ] **Step 5: Run** admin tests and verify PASS.
- [ ] **Step 6: Commit** `feat: add admin RBAC APIs`.

### Task 8: Admin panel UI

**Files:**
- Create: `public/admin.html`
- Create: `public/admin.js`
- Create: `public/admin.css`
- Modify: `public/index.html`
- Modify: `public/map-dashboard.js`

**Interfaces:**
- Consumes `/api/session`, `/api/admin/users`, `/api/institutions`, admin mutation APIs.

- [ ] **Step 1: Add** admin page skeleton with users table, filters, create/edit dialog, block/unblock/reset/delete actions, and institution-parent mapping.
- [ ] **Step 2: Implement** frontend API wrapper that redirects to login on `401` and shows permission error on `403`.
- [ ] **Step 3: Hide** Admin navigation unless `session.user.role === 'admin'`.
- [ ] **Step 4: Show** user status, role, institution, last login; never render password hash.
- [ ] **Step 5: Manually verify** admin create → block → unblock → reset → delete flow against local/staging API.
- [ ] **Step 6: Commit** `feat: add admin user management panel`.

### Task 9: Institution/OP/OShP cabinet UI

**Files:**
- Create: `public/kabinet.html`
- Create: `public/kabinet.js`
- Create: `public/kabinet.css`
- Modify: `public/index.html`
- Modify: `public/map-dashboard.js`

**Interfaces:**
- Consumes `/api/session`, scoped `/api/institutions`, `/api/reports`.

- [ ] **Step 1: Build** role-aware cabinet summary: own institution, role, parent organization, report period, submission state.
- [ ] **Step 2: For** `op`, `oshp`, `institution`, render data-entry sections and save/submit controls.
- [ ] **Step 3: For** `ttb`, `shtb`, render read-only descendant institution list and completion statuses.
- [ ] **Step 4: For** `leadership`, do not render data-entry forms; keep province dashboard navigation.
- [ ] **Step 5: Verify** direct URL access with insufficient role returns/handles `403`, not just hidden UI.
- [ ] **Step 6: Commit** `feat: add role based institution cabinet`.

### Task 10: Existing write endpoints and settings hardening

**Files:**
- Modify: `server.js`
- Create: `test/legacy-permissions.test.js`

**Interfaces:**
- Applies role policy to existing `/api/qr`, `/api/appeals`, `/api/authority`, `/api/settings`, `/api/admin/sync-kpi-institutions`, `/api/audit`, `/api/reports.xlsx`.

- [ ] **Step 1: Write failing tests** proving leadership/TTB/SHTB cannot call legacy write endpoints and non-admin cannot change settings/sync users/audit administration.
- [ ] **Step 2: Run** `node --test test/legacy-permissions.test.js` and verify FAIL.
- [ ] **Step 3: Add** role guards: admin-only for settings/sync/audit/authority mutation; scoped rules for any remaining institution-level mutation.
- [ ] **Step 4: Scope** downloadable reports to caller visibility unless admin/leadership.
- [ ] **Step 5: Run** tests and verify PASS.
- [ ] **Step 6: Commit** `fix: enforce RBAC on legacy endpoints`.

### Task 11: Full verification and production handoff

**Files:**
- Modify if needed: `README.md` or `docs/...` deployment notes only.

**Interfaces:**
- No new runtime interface; validates the whole feature.

- [ ] **Step 1: Run** `npm test` and require zero failures.
- [ ] **Step 2: Run** a syntax check on changed JS files with `node --check`.
- [ ] **Step 3: Verify** `/api/health`, login, admin session, leadership session, TTB session, OP session on a non-production deployment or branch deployment.
- [ ] **Step 4: Verify** TTB cannot access another TTB’s institution ID by manually changing API URL/body.
- [ ] **Step 5: Verify** blocked user loses API access without waiting for cookie expiry.
- [ ] **Step 6: Verify** existing KPI/QR/appeals dashboard still loads and current live integrations have not regressed.
- [ ] **Step 7: Review** Git diff for secrets, passwords, tokens, debug logs, and accidental patient data.
- [ ] **Step 8: Commit** any final verification-only fixes.
- [ ] **Step 9: Open** PR from `feature/rbac-institution-access` to `buxoro-ssb-production-phase1` and review changed files.
- [ ] **Step 10: Deploy only after explicit production approval**, then check Railway deployment state and `/api/health` before declaring completion.

## Self-review result

- Spec coverage: all roles, hierarchy, login/block/reset, scoped dashboard, reporting, admin panel, audit and frontend behavior are mapped to tasks.
- Step scan: each task has an independent test cycle and commit boundary.
- Type consistency: auth/session → scope → APIs → frontend dependency order is preserved.
- Review focus: each listed failure mode has a dedicated test task.
- Proportion: plan describes interfaces and acceptance checks rather than implementation bodies.
