# 維護維修管理系統 (MRMS) — V3.0 rebuild

A ground-up implementation of **AI-Ready SRS V3.0**, on the stack the SRS mandates:

- **Backend:** ASP.NET Core 9 (C#), Entity Framework Core, PostgreSQL — modular monolith, API-first, RBAC, audit-first.
- **Frontend:** Next.js (App Router) + TypeScript + Tailwind + shadcn/ui + TanStack Table/Query + React Hook Form + Zod.
- **Infra:** Docker Compose (PostgreSQL + backend + frontend).

> This project lives **alongside** the previous system (`../src`, a Python/FastAPI + MySQL + React build of a
> different SRS). Nothing here modifies that system.

**All 7 MVP sprints (SRS §24) are implemented:**

| Sprint | Scope | Status |
|--------|-------|--------|
| 1 | Auth/JWT, User/Employee/Department, Role/Permission (9 roles, §4.4 matrix), Audit base, Master CRUD | ✅ |
| 2 | Customer, Product, Device master, RepairCase + RepairCaseDevice, batch fill (AC-003), barcode scan intake (FR-SCAN) | ✅ |
| 3 | Technical receive (AR-001), repair details (§11), device state machine (§10.3), overdue flags (AR-002), parts, activity timeline | ✅ |
| 4 | Quotation + versions (immutable once issued, AC-007), net/tax/gross TWD (AC-008), additional/adjustment versions, vendors, outsourcing orders (AR-003) | ✅ |
| 5 | Contract + ContractVersion, Attachment + AttachmentVersion (whitelist, soft delete/restore, version-append AR-009), device history | ✅ |
| 6 | SpareDevice + movements, loans (AR-007, AC-010), direct replacement (AR-006, AC-009), ReturnRecord + deliver flow | ✅ |
| 7 | Dashboard cards/todo/KPI (§15, data-scope filtered), In-App/Email/LINE notification center (§17, provider pattern + dispatcher), overdue/contract/quotation-expiry scanners, CSV export | ✅ |

---

## Layout

```
v3/
├─ backend/                     .NET 9 solution
│  ├─ src/
│  │  ├─ Mrms.Domain/           entities + enums for every module (no dependencies)
│  │  ├─ Mrms.Application/      services, DTOs, AccessPolicy (RBAC single source of truth),
│  │  │                         DeviceWorkflow (state machine), ScopeService (data scopes)
│  │  ├─ Mrms.Infrastructure/   EF Core (Postgres), audit interceptor, JWT/BCrypt, seeder,
│  │  │                         sequence allocator, local file storage, notification channels,
│  │  │                         background jobs (dispatcher + overdue scanner)
│  │  └─ Mrms.Api/              controllers (incl. §20.2 command APIs), middleware, Program
│  ├─ tests/Mrms.Tests/         24 xUnit tests incl. AC-001/002/003/005/006/007/008/009/010, AR-010
│  └─ Dockerfile
├─ frontend/                    Next.js app
├─ docker-compose.yml
└─ .env.example
```

### Non-negotiable rules encoded (SRS §26 / AI-003)

- Case-level direct replacement is **never** a stored boolean — device-level only, case shows aggregates (DR-004, AR-010).
- `is_overdue` is a computed flag, never the primary status (DR-005, AC-005).
- OUTSOURCED / WAITING_CUSTOMER are **event-driven** — entered only via outsourcing-send / quotation-issue; hand-picking them (incl. batch) is rejected (DR-007, §26.4).
- Issued/accepted quotation versions are immutable; price changes create a new version (§12.1.7/8, AC-007).
- Direct replacement never marks the original device repaired (§26.6); the original becomes company stock pending follow-up repair (§14.3).
- Serial numbers are normalized (trim/strip-control/uppercase) and compared case-insensitively (DR-003, AC-002); serials can never be batch-applied (FR-DEV-005).
- Amounts are `numeric(14,2)` — no floats (§26.8); customer-facing amount is gross/含稅 (AC-008), tax rate is a system param.
- No hard deletes of business data with history — the EF interceptor converts deletes into soft deletes (§26.11).
- Every write goes through the audit interceptor; state transitions, scans, batch updates, downloads and permission changes write explicit audit rows (§18.3).

---

## Run with Docker

```bash
cd v3
cp .env.example .env      # set Jwt__SigningKey (≥32 chars) and Seed__AdminPassword
docker compose up --build
```

- API: http://localhost:8080 (Swagger `/swagger`, health `/api/health`)
- Frontend: http://localhost:3100 (host port via FRONTEND_PORT)
- First login: `admin` / `Seed__AdminPassword` → forced password change.

Startup applies EF migrations (`InitialCreate`, `Sprint2to7`) and the idempotent seed
(permission catalogue, 9 roles + §4.4 grants, HQ dept, bootstrap admin, system params, demo master data).

### Notification channels (§17)

In-App works out of the box. Email/LINE activate via config (rows are created regardless; the
dispatcher marks unconfigured channels FAILED without blocking business flow):

```jsonc
"Notifications": {
  "Email": { "Enabled": true, "Host": "smtp...", "Port": 587, "Username": "...", "Password": "...", "From": "..." },
  "Line":  { "Enabled": true, "ChannelAccessToken": "...", "DefaultRecipientId": "U..." }
}
```

---

## API surface (highlights)

Envelope: `{ success, data, meta? }` / `{ success:false, error:{ code, message, details? } }`.
All §20.2 command APIs are implemented:

```
POST /api/repair-cases/{id}/submit | technical-receive | deliver | cancel
POST /api/repair-cases/{id}/devices/generate
POST /api/repair-case-devices/scan | batch-update
POST /api/repair-case-devices/{id}/start-repair | complete | cancel | outsource | replace | loan-spare
POST /api/quotations/{id}/issue | send-for-confirmation | accept | reject | new-version
POST /api/outsourcing-orders/{id}/send | receive | progress | cancel
POST /api/spare-loans/{id}/return       POST /api/spare-devices/{id}/adjust
GET  /api/dashboard/cards | todo | kpi   GET /api/repair-cases/export (CSV)
/api/attachments (multipart upload, versions, download, flags, delete/restore)
/api/notifications (inbox, unread-count, read, read-all)
```

Concurrency: mutations carry `version`; stale writes → `409 CONCURRENCY_CONFLICT`.
Numbering: `RC-YYYYMMDD-####` / `QT-YYYYMM-####` / `OS-YYYYMM-####` via an atomic Postgres upsert allocator.

---

## Assumptions (AI-004 — labelled, non-blocking)

- **§4.4 "VCIES"** for SERVICE × 送修案件 read as V,C,E,S (stray "I" treated as a typo).
- **Pre-receive device state**: devices on a draft case sit in `PENDING_RECEIPT` until technical receive
  assigns `RECEIVED` (AR-001); §10.1 does not name the pre-receive state.
- **Per-role data scopes** inferred (§4.2 lists scopes but doesn't bind them per role): SYS_ADMIN/AUDITOR=ALL,
  SERVICE=ASSIGNED_CUSTOMERS, TECHNICIAN=SELF, others=DEPARTMENT.
- **Upload/Download grants** derive from the §4.4 matrix (Edit ⇒ Upload, View ⇒ Download) since the matrix
  has no attachment columns.
- **Watermark (AC-011)**: the configuration + enforcement pipeline is implemented (flags per attachment,
  audited downloads, `X-Watermark` response header with downloader/time recorded). Pixel-level stamping of
  PDF/images is deferred to a follow-up (needs a PDF/image library decision); the abstraction point is
  `AttachmentsController.Download`.
- **Quotation accept** is allowed only from WAITING_CUSTOMER (strict §12.3); an issued quote must first be
  sent for confirmation.
- **LINE recipients**: Phase 1 pushes to a configured default recipient id (per-user LINE id mapping is a
  later sprint concern); one-way only per §17.4.
- **Number formats** (`RC-`/`QT-`/`OS-`) are chosen — §7 fixes uniqueness, not format.
- **OpenAPI**: served live at `/swagger/v1/swagger.json` (Swashbuckle, OpenAPI 3.0.x). §20.1 names 3.1;
  the .NET toolchain emits 3.0 today — treated as an acceptable MVP deviation.

## Verification

- `dotnet build` clean (0 warnings / 0 errors) and **24/24 xUnit tests** green (run in the `dotnet/sdk:9.0`
  container; no local SDK needed): acceptance criteria AC-001/002/003/005/006/007/008/009/010, AR-010 rollup,
  event-driven status protection, completion mandatory fields, plus the Sprint-1 auth/RBAC/master suites.
- Compose stack boots → migrates → seeds → full repair flow smoke-tested over HTTP (see repo history).
