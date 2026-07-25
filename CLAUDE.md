# CLAUDE.md — MRMS (維護維修管理系統)

Agent onboarding for this repo. Read this first; deep-dive docs are `docs/SRS.md` (complete as-built
technical spec) and `README.md` (run instructions + labelled assumptions).

## What this is

A maintenance/repair management system: repair-case intake (1 case → N devices by serial), per-device
repair state machine, quotations with immutable versions, outsourcing, spare loans + direct
replacement, contracts, attachments, notifications, dashboard/KPI, full audit. Built ground-up to the
**AI-Ready SRS V3.0** spec (Traditional Chinese domain; requirement IDs DR-/FR-/AR-/AC-/§n used in
code comments and docs refer to it). All 7 MVP sprints are implemented and verified.

- Backend: **ASP.NET Core 9 (C#) + EF Core + PostgreSQL** — modular monolith, API-first, RBAC, audit-first.
- Frontend: **Next.js 14 App Router + TypeScript + Tailwind + shadcn-style ui + TanStack Query/Table + RHF + Zod**.
- Infra: **Docker Compose** (`db` postgres:16 → `backend` :8080 → `frontend` host :3100).

## Layout

```
backend/src/Mrms.Domain            entities + enums only (no deps)
backend/src/Mrms.Application      ALL business logic; one service per aggregate
backend/src/Mrms.Infrastructure   EF/Npgsql, migrations, audit interceptor, seeder,
                                  sequence allocator, file storage, notification channels + jobs
backend/src/Mrms.Api              thin controllers + [HasPermission], middleware, Program.cs
backend/tests/Mrms.Tests          24 xUnit tests (AC-001..010, AR-010, auth/RBAC/master)
frontend/src/app                  pages; frontend/src/lib + components — see docs/SRS.md §8
docs/SRS.md                       the as-built spec — data model, RBAC matrix, API catalogue, gaps
```

## Single sources of truth — change these, never work around them

| Concern | File |
|---|---|
| Permission catalogue, 9 roles, §4.4 grant matrix, data scopes | `Mrms.Application/Security/AccessPolicy.cs` |
| Device state machine (all 13 transitions + role gates) | `Mrms.Application/Repair/DeviceWorkflow.cs` |
| Serial normalization (DR-003) | `Mrms.Application/Common/SerialNumber.cs` |
| Row-level data-scope filters | `Mrms.Application/Security/ScopeService.cs` |
| Business numbering (RC-/QT-/OS-, atomic PG upsert) | `Mrms.Infrastructure/Platform/PlatformServices.cs` |
| Error codes / typed exceptions | `Mrms.Application/Common/AppException.cs` |
| Case-status rollup (AR-010) | `RepairCaseService.RecomputeRollupAsync` |
| FE enum labels/tones (zh-TW) | `frontend/src/lib/enums.ts` |
| FE permission codes + sidebar IA | `frontend/src/lib/permissions.ts`, `components/layout/nav-config.tsx` |

## Non-negotiable domain rules (SRS §26 — do not "fix" these)

- `OUTSOURCED` / `WAITING_CUSTOMER` are **event-driven only** (outsourcing send / quotation issue);
  hand-picking them, including via batch update, must stay rejected.
- Issued/accepted quotation versions are **immutable** (`Locked`); price changes = new version.
- Direct replacement never marks the original device repaired; the original becomes REPAIRED_RETURN
  spare stock. Case-level direct replacement is never a stored boolean — aggregates only.
- `is_overdue` is a computed flag, never a primary status. Serials are normalized + compared
  case-insensitively and can never be batch-applied.
- Money is `numeric(14,2)`, TWD, customer-facing = gross (含稅); tax rate is system param
  `quotation.tax_rate`.
- No hard deletes: the EF `AuditSaveChangesInterceptor` converts deletes to soft deletes and audits
  every write. Every mutation API carries `version` (optimistic lock → 409 `CONCURRENCY_CONFLICT`).
- Authorization is server-side (`[HasPermission("Module.Action")]`); the frontend only gates visibility.

## Build / test / run

There is **no local .NET SDK** on this machine — use the SDK container:

```bash
# backend build + tests (from repo root)
docker run --rm -v "$PWD/backend:/src" -w /src mcr.microsoft.com/dotnet/sdk:9.0 \
  sh -c "dotnet build Mrms.sln && dotnet test tests/Mrms.Tests"

# full stack
cp .env.example .env   # set Jwt__SigningKey (≥32 chars) + Seed__AdminPassword
docker compose up --build
# API http://localhost:8080 (Swagger /swagger, health /api/health); frontend http://localhost:3100
# first login: admin / $Seed__AdminPassword → forced password change

# frontend only
cd frontend && npm install && npm run build   # also: npm run typecheck, npm run lint
```

Startup auto-applies migrations (`InitialCreate`, `Sprint2to7`) and the idempotent seed (permissions,
roles+grants, HQ dept, admin, system params, demo data). Definition of done for any change: backend
builds 0/0 and 24+ tests green; **after frontend changes, actually drive the affected pages against
the live stack** — `next build` passing has previously hidden a runtime crash on every list page
(paged-envelope unwrap bug), so bundle-compiles ≠ renders.

## Conventions

- API envelope `{success,data,meta?}` / `{success:false,error:{code,message,details?}}`; enums as
  PascalCase strings; user-facing error messages in zh-TW; pagination `page/pageSize` (max 200).
- EF: entities extend `AuditableEntity`; enums stored as strings; no DB defaults/check constraints —
  invariants live in Application services. New schema = new migration in
  `Mrms.Infrastructure/Persistence/Migrations` (generate via the SDK container).
- Frontend: tokens in memory only (reload = re-login); `lib/api/client.ts` unwraps both paged shapes;
  shared files (`types/models.ts`, `lib/enums.ts`, `lib/api/*`) are edit-with-care — page-local DTO
  additions go in `components/feature/backend-types.ts`.

## Known gaps (details in docs/SRS.md §13)

Watermark pixel-stamping deferred (flags/audit/`X-Watermark` only; hook: `AttachmentsController.Download`);
forced-password-change enforced client-side only; role/grant editing read-only (seeded matrix is the
source); `sort` param accepted but ignored; no idempotency keys; no HTTP-level integration tests yet
(`public partial class Program` hook exists); `repair.due_soon_days` param seeded but unused; print/PDF
not implemented (CSV only).

## Deployment note

A remote instance runs on host `powertalk` (`~/mrms-v3`, compose; Postgres :5432, API :8080, frontend
:3100) behind a Tailscale funnel. Sync is source-only rsync. Do not modify tailscale config over ssh
from an agent session (blocked by policy) — ask the user to run funnel commands.
