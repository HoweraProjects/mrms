# 維護維修管理系統 (MRMS) — Software Requirements Specification (As-Built)

| | |
|---|---|
| **Document version** | 1.0 (as-built specification) |
| **Date** | 2026-07-25 |
| **Baseline** | AI-Ready SRS V3.0 (`維護維修管理系統_AI_Ready_SRS_V3.0.md`) — all requirement IDs (DR-xxx, FR-xxx, AR-xxx, AC-xxx, §n) refer to that document |
| **Codebase** | `v3/` — backend `v3/backend` (.NET 9 solution `Mrms.sln`), frontend `v3/frontend` (Next.js), `v3/docker-compose.yml` |
| **System locale** | 繁體中文 (zh-TW) · Timezone **Asia/Taipei** · Dates ISO 8601 · Currency **TWD**, customer-facing amounts are **gross (含稅)** |
| **Audience** | Backend, frontend, DB, QA, DevOps engineers joining or maintaining the project |

This document is the complete technical specification of the system **as implemented**. Where the implementation makes a choice the baseline SRS left open, that choice is recorded here (and flagged `Assumption` per AI-004). Where the implementation knowingly deviates or defers, it is listed in §13 (Deviations & known gaps).

---

## Table of contents

1. Introduction & scope
2. Architecture & technology stack
3. Roles, permissions & data scopes (RBAC)
4. Data model & database schema
5. Domain rules & the device state machine
6. Functional specification by module
7. API specification
8. Frontend specification
9. Background jobs & notifications
10. Non-functional requirements
11. Configuration, seeding & deployment
12. Verification status & test coverage
13. Assumptions, deviations & known gaps

---

## 1. Introduction & scope

### 1.1 Purpose

MRMS (維護維修管理系統) manages the full lifecycle of customer equipment repairs for a repair service organization:

- **Repair intake** (送修案件): one case per customer drop-off, containing 1..N devices (DR-001/DR-002), created by service staff, technically received (點收) by the technical department.
- **Repair execution**: per-device state machine (§5), internal repair or outsourcing (委外), parts, hours, activity timeline.
- **Quotation** (報價): case-level quotations with immutable issued versions, net/tax/gross in TWD.
- **Spares & direct replacement** (備品/直接替換): spare inventory with movement ledger, loans to customers during repair, and device-level direct replacement with permanent ownership transfer.
- **Contracts, attachments, notifications, dashboard/KPI, audit** as supporting modules.

### 1.2 Product scope boundaries

- Single-tenant, Traditional Chinese UI, desktop-first with barcode-scan support.
- Phase 1 authentication is local JWT (no Entra ID yet — §2.4 of baseline).
- File storage is local-disk behind an `IFileStorage` abstraction (S3/Blob is a later swap — baseline §2.5).
- LINE notifications are one-way push to a single configured recipient (baseline §17.4; per-user LINE IDs deferred).
- Watermarking is **flag + audit + `X-Watermark` header**; pixel-level stamping of PDF/images is deferred (see §13).

### 1.3 Definitions

| Term | Meaning |
|---|---|
| Case / 送修案件 | `RepairCase` — one intake receipt, header only; totals and status are *derived* from devices and accepted quotations |
| Device row / 設備 | `RepairCaseDevice` — one physical unit inside a case, identified by normalized serial number |
| Device master / 設備主檔 | `Device` — the long-lived registry of known units (serial → product/customer/warranty) |
| Spare / 備品 | `SpareDevice` — company-owned stock unit usable for loans and direct replacement |
| Event-driven status | A status only ever entered by a system event, never hand-picked (DR-007): `OUTSOURCED`, `WAITING_CUSTOMER` |
| Scope / 資料範圍 | Row-level visibility filter attached to a role: `ALL` / `DEPARTMENT` / `ASSIGNED_DEPARTMENTS` / `ASSIGNED_CUSTOMERS` / `SELF` |

---

## 2. Architecture & technology stack

### 2.1 Stack

| Layer | Technology |
|---|---|
| Backend | ASP.NET Core 9 (C#), Entity Framework Core, REST + OpenAPI (Swashbuckle), FluentValidation packages present, `BackgroundService` jobs |
| Database | PostgreSQL 16; amounts `numeric`, timestamps `timestamptz`, EF migrations, optimistic locking via an `int Version` concurrency token |
| Frontend | Next.js 14 (App Router) + TypeScript, Tailwind CSS, shadcn/ui-style primitives, TanStack Table + Query, React Hook Form + Zod, axios |
| Auth | JWT (HS256) + refresh-token rotation, RBAC with per-permission claims, data-scope claim |
| Deployment | Docker Compose: `db` (postgres:16-alpine) + `backend` (:8080) + `frontend` (:3000 in container, host `${FRONTEND_PORT:-3100}`) |

### 2.2 Backend layering (modular monolith)

```
v3/backend/src/
├─ Mrms.Domain/           Entities + enums only. No dependencies.
│    Common/Entity.cs     Entity, AuditableEntity, ISoftDelete
│    Enums/               WorkflowEnums.cs, AccessEnums.cs
│    Identity/ MasterData/ Repair/ Quotations/ Outsourcing/
│    InventorySpare/ CustomerContract/ Attachments/
│    Notifications/ Auditing/ SystemConfig/
├─ Mrms.Application/      All business logic. One service per aggregate.
│    Security/AccessPolicy.cs      ← RBAC single source of truth
│    Security/ScopeService.cs      ← data-scope query filters
│    Repair/DeviceWorkflow.cs      ← device state machine (single source)
│    Common/SerialNumber.cs        ← DR-003 normalization (single source)
│    Common/AppException.cs        ← typed errors + ErrorCodes
├─ Mrms.Infrastructure/   EF Core (Npgsql), AuditSaveChangesInterceptor,
│    DbSeeder, SequenceService, LocalFileStorage, JWT/BCrypt,
│    NotificationChannels (InApp/Email/LINE), NotificationDispatcher,
│    OverdueScanner, Migrations (InitialCreate, Sprint2to7)
└─ Mrms.Api/              Thin controllers, [HasPermission] attributes,
     RequestIdMiddleware, ExceptionHandlingMiddleware, Program.cs
tests/Mrms.Tests/         24 xUnit service-level tests (see §12)
```

Architecture rules honoured (baseline §2.7, §22.4):

- Modules never mutate另一 module's data directly — cross-module effects go through Application services (e.g. `OutsourcingService` transitions devices via `DeviceWorkflow`, quotation acceptance refreshes case totals via `RepairCaseService`).
- Domain rules are centralized: state machine in `DeviceWorkflow`, RBAC in `AccessPolicy`, serial rules in `SerialNumber`, numbering in `SequenceService`. The UI contains **no** business logic (§21.10).
- Every write path passes through `AuditSaveChangesInterceptor` (audit-first).

### 2.3 Frontend structure

```
v3/frontend/src/
├─ app/                 App Router pages (see §8)
├─ lib/api/client.ts    axios + envelope unwrap + 401 single-flight refresh
├─ lib/enums.ts         zh-TW label + badge-tone dictionaries (single source)
├─ lib/permissions.ts   typed PermissionCode map mirroring the backend
├─ lib/auth/            in-memory token store + AuthContext (has/hasAll/hasAny)
├─ components/layout/nav-config.tsx   permission-gated sidebar IA
├─ components/common/   DataTable, FormDialog, ConfirmDialog, StatusBadge,
│                       OverdueTag, RequirePermission, PermissionGate, Toaster
└─ components/feature/  AttachmentPanel, NotificationBell, WarrantyBadge,
                        backend-types.ts (local DTO mirrors)
```

---

## 3. Roles, permissions & data scopes (RBAC)

**Single source of truth:** `Mrms.Application/Security/AccessPolicy.cs`. The seeder materializes it into `Permissions`, `Roles`, `RolePermissions`; the API enforces it via `[HasPermission("Module.Action")]` → dynamic policy `perm:{code}` → exact match on a JWT `perm` claim. **Authorization is always server-side** (§26.9); the frontend gates only visibility.

### 3.1 Permission code format

`{PermissionModule}.{PermissionAction}` — PascalCase enum names joined by a dot, e.g. `RepairCase.Edit`, `Quotation.Approve`.

Modules (10): `Dashboard, RepairCase, DeviceRepair, Quotation, Outsourcing, SpareReplacement, CustomerContract, MasterData, PermissionMgmt, AuditLog`.
Actions (12): `View, Create, Edit, Delete, Submit, Approve, Export, Upload, Download, ViewAudit, ManageMaster, ManagePermission`.

Not every action exists in every module — the catalogue is exactly **63 codes**:

| Module | Actions in catalogue |
|---|---|
| Dashboard | View |
| RepairCase | View Create Edit Delete Submit Approve Export Upload Download |
| DeviceRepair | View Create Edit Approve Export Upload Download |
| Quotation | View Create Edit Delete Submit Approve Export Upload Download |
| Outsourcing | View Create Edit Approve Export Upload Download |
| SpareReplacement | View Create Edit Approve Export Upload Download |
| CustomerContract | View Create Edit Delete Export Upload Download |
| MasterData | View Create Edit Delete Export ManageMaster Upload Download |
| PermissionMgmt | View Create Edit Delete ManagePermission |
| AuditLog | View ViewAudit Export |

### 3.2 The nine system roles (baseline §4.1) and their data scopes

| Code | Name | Data scope | Notes |
|---|---|---|---|
| `SYS_ADMIN` | 系統管理員 | ALL | Holds all 63 permissions; **bypasses every workflow role check** |
| `SERVICE` | 客服／受理 | ASSIGNED_CUSTOMERS | Intake, customer/contract maintenance, delivery |
| `TECH_RECEIVER` | 技術點收 | DEPARTMENT | Technical receive + device repair |
| `TECHNICIAN` | 維修工程師 | SELF | Same permission set as TECH_RECEIVER; differs by scope + workflow roles |
| `TECH_MANAGER` | 技術主管 | DEPARTMENT | Approvals, outsourcing, spares approval, audit view |
| `WAREHOUSE` | 倉管 | DEPARTMENT | Spares/replacement/delivery |
| `QUOTATION` | 報價人員 | DEPARTMENT | Full quotation lifecycle; read-only elsewhere |
| `MANAGER` | 主管 | DEPARTMENT | Cross-module read + audit incl. export |
| `AUDITOR` | 稽核 | ALL | Read-only + audit incl. export |

Role→scope binding is an **Assumption** (AI-004): baseline §4.2 lists scopes without binding them per role. Chosen binding: SYS_ADMIN/AUDITOR = ALL, SERVICE = ASSIGNED_CUSTOMERS, TECHNICIAN = SELF, all others = DEPARTMENT. A multi-role user's effective scope is the **widest** (max of the `DataScope` enum values: All(4) > AssignedCustomers(3) > AssignedDepartments(2) > Department(1) > Self(0)).

### 3.3 Grant matrix

The baseline §4.4 letter matrix (V/C/E/D/S/A/X/L) is encoded verbatim in `AccessPolicy.BuildGrants()` with these derivation rules:

1. `SYS_ADMIN` gets the full catalogue regardless of the matrix row.
2. A letter is applied only when the action exists in that module's catalogue (e.g. AUDITOR's `L` on PermissionMgmt is dropped — `ViewAudit` is not in the PermissionMgmt catalogue — so **AUDITOR has no PermissionMgmt access at all**).
3. Attachment grants are derived (Assumption, AI-004, since §4.4 has no attachment columns): `{module}.Edit` ⇒ also `{module}.Upload`; `{module}.View` ⇒ also `{module}.Download`.
4. Baseline's `VCIES` cell (SERVICE × 送修案件) is read as V,C,E,S — stray "I" treated as a typo (Assumption).

Declared matrix (before derivation):

| Module | SYS_ADMIN | SERVICE | TECH_RECEIVER | TECHNICIAN | TECH_MANAGER | WAREHOUSE | QUOTATION | MANAGER | AUDITOR |
|---|---|---|---|---|---|---|---|---|---|
| Dashboard | V | V | V | V | V | V | V | V | V |
| RepairCase | VCEDSA | VCES | VE | VE | VEA | VE | V | V | VL |
| DeviceRepair | VCE | VCE | VEA | VEA | VEA | VE | V | V | VL |
| Quotation | VCE | V | V | V | V | V | VCEDSA | V | VL |
| Outsourcing | VCE | V | VE | VE | VEA | VE | V | V | VL |
| SpareReplacement | VCE | V | V | V | VEA | VCEA | V | V | VL |
| CustomerContract | VCE | VCE | V | V | V | V | V | V | VL |
| MasterData | VCE | V | V | V | V | V | V | V | VL |
| PermissionMgmt | VCE | — | — | — | — | — | — | V | L |
| AuditLog | VLX | — | — | — | VL | — | — | VLX | VLX |

Effective post-derivation grant counts: SYS_ADMIN 63 · TECH_MANAGER 29 · SERVICE 25 · WAREHOUSE 25 · TECH_RECEIVER 22 · TECHNICIAN 22 · QUOTATION 21 · MANAGER 19 · AUDITOR 18. Notable consequences:

- Only SYS_ADMIN holds `RepairCase.Export` besides itself — CSV export of cases is effectively admin-only unless grants are extended. `AuditLog.Export` is held by SYS_ADMIN, MANAGER, AUDITOR.
- `MasterData.ManageMaster` and `PermissionMgmt.ManagePermission` are SYS_ADMIN-only.
- TECH_RECEIVER and TECHNICIAN hold identical permission sets; the difference is data scope and the workflow-role lists in §5.

### 3.4 Data-scope semantics (`ScopeService`)

`ScopeContext(Scope, EmployeeId, DepartmentEmployeeIds, OwnedCustomerIds)` is resolved per request:

- `ALL` → no filtering.
- `DEPARTMENT` / `ASSIGNED_DEPARTMENTS` → `DepartmentEmployeeIds` = all employees in the caller's department (ASSIGNED_DEPARTMENTS currently behaves the same as DEPARTMENT — no assignment table exists yet).
- `ASSIGNED_CUSTOMERS` → `OwnedCustomerIds` = customers whose `OwnerEmployeeId` equals the caller's employee.
- `SELF` (default fallback) → the caller's own `EmployeeId`.

Filters are applied to **`RepairCase` and `RepairCaseDevice` queries only** (lists, details, batch update, and transitively the dashboard cards/KPI):

- Case visible when its `AcceptedByEmployeeId`, or any device's `RepairEmployeeId`, falls inside the scope set (or the customer is owned, for ASSIGNED_CUSTOMERS).
- Device visible when its `RepairEmployeeId` or its case's `AcceptedByEmployeeId` falls inside the scope set.

Quotations, outsourcing orders, spares, contracts, master data, attachments, and audit logs are **not** row-scoped (global within their module permission). Notifications are scoped to the recipient user. Writes are indirectly scoped: services load their targets through the scoped fetch, so out-of-scope IDs behave as not-found (batch update reports `找不到設備或超出資料範圍`).

### 3.5 JWT claims

Access token (HS256, issuer `mrms`, audience `mrms-client`, TTL 30 min): `sub` (user id), `jti`, `unique_name` (username), `scope_data` (effective DataScope name), `dept` (department id, when set), one `role` claim per role code, one `perm` claim per permission code.

---

## 4. Data model & database schema

PostgreSQL, 34 tables, created by two EF migrations: `20260724141036_InitialCreate` (13 tables: identity, master data, logs) and `20260724145140_Sprint2to7` (21 tables: business modules). Full DDL lives in `Mrms.Infrastructure/Persistence/Migrations/`.

### 4.1 Base-entity conventions

- **PK**: `Id uuid`, client-generated (`Guid.NewGuid()`).
- **`AuditableEntity`** (most tables): `CreatedAt/CreatedBy`, `UpdatedAt/UpdatedBy`, `Version int` (**optimistic concurrency token** — every mutating API takes `version` and stale writes fail 409 `CONCURRENCY_CONFLICT`), `IsDeleted/DeletedAt/DeletedBy` (soft delete + EF **global query filter** `!IsDeleted`).
- **Append-only** tables on plain `Entity` (no Version/soft delete): `AuditLogs`, `ActivityLogs`, `RefreshTokens`, plus join rows `UserRoles`, `RolePermissions`.
- **`AuditSaveChangesInterceptor`** (runs on every `SaveChanges`):
  - stamps Created/Updated columns and increments `Version`;
  - **converts hard deletes of soft-deletable entities into soft deletes** (§26.11 — hard delete of business data is impossible through EF);
  - writes one `AuditLog` row per changed entity (`CREATE`/`UPDATE`/`DELETE`) with JSON before/after snapshots; `User.PasswordHash` and `RefreshToken.TokenHash` are redacted as `"***"`; rows are only written for authenticated principals (seed/migration writes stamp but do not audit).
- **Enums are stored as strings** (`varchar(20..40)`) — never ints. There are **no DB CHECK constraints and no DB defaults**; all invariants beyond PK/FK/unique are application-enforced.
- Types: money `numeric(14,2)` (§26.8 — never floats), quantities `numeric(12,3)`, hours `numeric(8,2)`, timestamps `timestamptz`, calendar dates `date` (`DateOnly`).

### 4.2 Entity catalogue

Identity: `User` (login, BCrypt hash, `MustChangePassword`, `FailedLoginCount`, `LockedUntil`, `LastLoginAt`), `Employee`, `Department` (self-referencing tree, `IsSystem`), `Role` (+`DataScope`, `IsSystem`), `Permission`, `UserRole`, `RolePermission`, `RefreshToken` (SHA-256 `TokenHash`, `ExpiresAt`, `RevokedAt`, `ReplacedByTokenId` rotation chain, IP + device info).

Master data: `Customer` (+`OwnerEmployeeId` → drives ASSIGNED_CUSTOMERS scope), `CustomerContact`, `Product`, `Device` (device master: `SerialNumber` display form + `NormalizedSerialNumber` **globally unique**, warranty dates, customer link).

Repair: `RepairCase` (header — receipt no, dates, customer, project no 案號, accepted-by, technical-received by/at, urgent flag, contract link, `TotalNet/Tax/GrossAmount`, `CaseStatus`, cancel reason), `RepairCaseDevice` (line no, product/device/serial, estimated/actual completion, started/completed timestamps, repair employee, hours, `RepairStatus` + sub-status, `RepairMethod` INTERNAL/OUTSOURCED, failure cause / action / result / test result, auxiliary flags `IsOverdue, DirectReplacement, SpareProvided, AwaitingParts, AwaitingVendorReturn, Returned/ReturnedAt`), `RepairPart` (name, part no, qty, unit price).

Quotation: `Quotation` (header — `QuotationNo` unique, `CurrentVersionNo`, mirrored `Status`, `ValidUntil`, `AcceptedAt/AcceptedBy` free-text customer rep), `QuotationVersion` (`VersionNo` unique per quotation, `QuotationType` ORIGINAL/ADDITIONAL/ADJUSTMENT, `Net/Tax/GrossAmount`, `Status`, `IssuedAt`, `Locked`, `Reason`), `QuotationItem` (optional device link, description, qty, unit price, amount).

Outsourcing: `OutsourcingVendor` (master), `OutsourcingOrder` (`OutsourcingNo` unique, device + vendor FKs, **vendor snapshot fields** name/address/contact/phone frozen at creation §13.3, dates, cost, logistics, fault description, vendor result, `Status`, `SentAt/ReturnedAt`, `IsOverdue`).

Spares: `SpareDevice` (`NormalizedSerialNumber` unique, `Status`, `SourceType` PURCHASED/REPAIRED_RETURN, location, `CurrentCustomerId/CurrentCaseId`), `SpareDeviceMovement` (append-only ledger: type, status-after, links, reason, occurred-at), `SpareDeviceLoan` (loaned/due/returned, `ReturnChecked`), `ReplacementRecord` (device, replacement spare, original serial, `OriginalAsSpareId`, reason), `ReturnRecord` (per delivery: case, recipient, method, `DeviceIdsJson`).

Contracts: `Contract` (`ContractNo` unique — **user-supplied**, no allocator), `ContractVersion` (immutable term snapshots, `ChangeReason`).

Attachments: `Attachment` (polymorphic `EntityType`+`EntityId` — values `CUSTOMER, CONTRACT, DEVICE, REPAIR_CASE, REPAIR_DEVICE, QUOTATION, OUTSOURCING, SPARE, REPLACEMENT, RETURN`; `DocumentType`, `Confidential`, `WatermarkOnDownload`, `CurrentVersionId`), `AttachmentVersion` (file name, content type, size, `StoragePath`, SHA-256).

Notifications: `Notification` (event type, recipient user, channel, subject/content, status, scheduled/sent/read timestamps, error message, retry count, deep-link entity).

System: `SystemParam` (key unique, value, description), `number_sequences` (plain `key varchar(100)` PK + `value bigint` — the only snake_case table), `AuditLog`, `ActivityLog` (user-facing timeline entries per entity).

### 4.3 Uniqueness & key indexes (baseline §7)

| Constraint | Where | Filtered? |
|---|---|---|
| `RepairReceiptNo` unique | RepairCases | no |
| `QuotationNo` unique | Quotations | no |
| `OutsourcingNo` unique | OutsourcingOrders | no |
| `ContractNo` unique | Contracts | no |
| `NormalizedSerialNumber` unique | Devices (master) | no |
| `NormalizedSerialNumber` unique | SpareDevices | no |
| `(RepairCaseId, NormalizedSerialNumber)` unique | RepairCaseDevices | **yes**: `serial <> '' AND IsDeleted = false` (blank rows exempt — pre-scan generated rows) |
| `Code` unique | Customers, Products, Employees, Departments, Roles, OutsourcingVendors, Users(`Username`) | **yes**: `IsDeleted = false` |
| `(QuotationId, VersionNo)`, `(ContractId, VersionNo)`, `(AttachmentId, VersionNo)` | version tables | no |
| `(UserId, RoleId)`, `(RoleId, PermissionId)`, `Permission.Code`, `RefreshToken.TokenHash`, `SystemParam.Key` | identity/system | no |

⚠ Caveat for maintainers: the *unfiltered* uniques (device serials, spare serials, contract no) still hold soft-deleted rows' values — a soft-deleted device blocks re-registering its serial. The "serial not open in another case" rule (§7.6) is enforced in `ScanAsync` application logic, not by the DB.

Query indexes exist on: case status / customer / project no / accepted-by; device status / estimated completion / repair employee; outsourcing status/vendor/device; attachments `(EntityType, EntityId)`; notifications `(RecipientUserId, Channel, ReadAt)` and `(Status, ScheduledAt)`; audit `(EntityType, EntityId, OccurredAt)` + `(OccurredAt)`; movements `(SpareDeviceId, OccurredAt)`.

### 4.4 Enum vocabularies (stored as strings, serialized PascalCase over JSON)

| Enum | Values |
|---|---|
| `CaseStatus` | Draft, Submitted, Received, InProgress, PartiallyCompleted, Completed, Delivered, Cancelled |
| `DeviceRepairStatus` | PendingReceipt (待點收 — pre-receive state, Assumption), Received 已收件, Repairing 維修中, Outsourced 委外中, WaitingCustomer 待客戶確認, Completed 已完成, Delivered 已交件, Cancelled 已取消 |
| `RepairMethod` | Internal 自修, Outsourced 委外 |
| `QuotationStatus` | Draft, Issued, WaitingCustomer, Accepted, Rejected, Expired, Superseded |
| `QuotationType` | Original, Additional 追加, Adjustment 調整 |
| `OutsourcingStatus` | Draft, Sent, VendorRepairing, WaitingReturn, Returned, Completed, Cancelled |
| `SpareDeviceStatus` | Available, Loaned, Repairing, Outsourced, Transferred, Scrapped |
| `SpareMovementType` | Inbound 入庫, Loan 借出, Return 歸還, Repair 維修, Outsource 委外, Transfer 永久移轉, Scrap 報廢, Adjust 盤點調整 |
| `ContractStatus` | Draft, Active, Expired, Terminated |
| `NotificationChannel` / `NotificationStatus` | InApp, Email, Line / Pending, Sent, Failed |
| `DataScope` | Self, Department, AssignedDepartments, AssignedCustomers, All |

### 4.5 Business numbering (`SequenceService`)

Backed by `number_sequences`; allocation is a single atomic Postgres statement — safe under concurrency, no gaps from rollback races within the statement:

```sql
INSERT INTO number_sequences (key, value) VALUES (@key, 1)
ON CONFLICT (key) DO UPDATE SET value = number_sequences.value + 1
RETURNING value
```

| Number | Format | Sequence key (reset scope) |
|---|---|---|
| Repair receipt 送修單號 | `RC-{yyyyMMdd}-{seq:0000}` | per **day** (`repaircase:{yyyyMMdd}`) |
| Quotation 報價單號 | `QT-{yyyyMM}-{seq:0000}` | per **month** (`quotation:{yyyyMM}`) |
| Outsourcing 委外單號 | `OS-{yyyyMM}-{seq:0000}` | per **month** (`outsourcing:{yyyyMM}`) |
| Contract 合約編號 | user-supplied | — (uniqueness checked + unique index) |

Formats are an Assumption — baseline §7 fixes uniqueness, not format. `0000` pads to 4 digits and grows naturally past 9999.

---

## 5. Domain rules & the device state machine

### 5.1 Core domain rules (baseline §3, all enforced)

| ID | Rule | Enforcement point |
|---|---|---|
| DR-001 | One case, many devices | `RepairCase.Devices` 1..N; submit requires ≥1 device |
| DR-002 | One device row = one serial | unique `(case, normalized serial)` |
| DR-003 | Serial normalization: trim → strip control chars (CR/LF/TAB…) → uppercase; compare case-insensitively; store normalized | `Common/SerialNumber.Normalize` — the only place; display form preserves case |
| DR-004 | Direct replacement is **device-level**; the case has no stored boolean, only computed aggregates | no such column exists on `RepairCase`; `CaseSummaryDto` computes counts |
| DR-005 | `is_overdue` is a computed flag, never a primary status | `RepairCaseDevice.IsOverdue` bool maintained by `OverdueScanner`; UI renders `OverdueTag` **beside** the status badge |
| DR-006 | Outsourcing is optional — no device is forced through OUTSOURCED | state machine has direct `Received→Repairing→Completed` path |
| DR-007 | OUTSOURCED / WAITING_CUSTOMER are event-driven only | manual/batch selection rejected with 422 `委外中／待客戶確認須由委外單或報價事件觸發，不可手動選擇` |

### 5.2 Device state machine — `Mrms.Application/Repair/DeviceWorkflow.cs`

The **only** legal transitions (baseline §10.3 plus the `PendingReceipt` pre-state, Assumption AI-004 — devices on a not-yet-received case sit in `PendingReceipt` until technical receive):

| # | From | Event | To | Authorized workflow roles | Trigger |
|---|---|---|---|---|---|
| 1 | PendingReceipt | `TECHNICAL_RECEIVE` | Received | TECH_RECEIVER, TECH_MANAGER | case technical-receive (AR-001) |
| 2 | Received | `START_REPAIR` | Repairing | TECHNICIAN, TECH_MANAGER | start-repair command / batch |
| 3 | Received | `OUTSOURCING_SENT` | Outsourced | TECH_MANAGER, WAREHOUSE | outsourcing order **send** (AR-003) |
| 4 | Received | `QUOTATION_ISSUED` | WaitingCustomer | QUOTATION | quotation → waiting-customer (AR-004) |
| 5 | Repairing | `OUTSOURCING_SENT` | Outsourced | TECH_MANAGER | outsourcing order send |
| 6 | Repairing | `QUOTATION_ISSUED` | WaitingCustomer | QUOTATION | quotation → waiting-customer |
| 7 | Outsourced | `OUTSOURCING_RETURNED` | Repairing | TECHNICIAN, TECH_MANAGER | outsourcing receive (not accepted) / cancel of a sent order |
| 8 | WaitingCustomer | `QUOTATION_ACCEPTED` | Repairing | QUOTATION, TECH_MANAGER | quotation accept |
| 9 | WaitingCustomer | `QUOTATION_REJECTED` | Cancelled | QUOTATION, TECH_MANAGER | quotation reject with cancel-devices |
| 10 | Repairing | `COMPLETE` | Completed | TECHNICIAN, TECH_MANAGER | complete command (mandatory fields §5.4) |
| 11 | Outsourced | `OUTSOURCING_ACCEPTED_COMPLETE` | Completed | TECH_MANAGER | outsourcing receive with accept-as-completed |
| 12 | Completed | `DELIVER` | Delivered | WAREHOUSE, SERVICE | case deliver / batch |
| 13 | Received | `DIRECT_REPLACEMENT` | Delivered | WAREHOUSE, TECH_MANAGER | spare replacement (AR-006) |

Rules:

- `SYS_ADMIN` bypasses all workflow-role checks (permission checks still apply).
- Illegal `(from, event)` → HTTP 409 `STATE_TRANSITION_INVALID` `狀態 {from} 不允許事件 {event}`.
- Wrong role → 403 `目前角色不允許執行此狀態轉換`.
- Terminal states: `Delivered`, `Cancelled`. After terminal, core repair fields are editable only by SYS_ADMIN / TECH_MANAGER (§10.4.5, 422 otherwise).
- **`CANCEL`** is allowed from any non-terminal state by SERVICE / TECH_MANAGER / MANAGER (+SYS_ADMIN); reason mandatory; implemented as a direct assignment outside the transition table.
- Every transition writes an `AuditLog` row (`Module=Repair`, `Action=TRANSITION:{event}`, before/after status) and an `ActivityLog` timeline entry (§18.3, AC-013).
- **Batch status changes** allow only three edges: `Received→Repairing`, `Repairing→Completed` (with completion validation), `Completed→Delivered`. Everything else → 409; event-driven targets → 422 (test-covered).

### 5.3 Case-status rollup (AR-010) — `RepairCaseService.RecomputeRollupAsync`

Case status is **derived** from device statuses after every device mutation. Skipped while the case is `Draft`/`Submitted`/`Cancelled` (those are set directly by commands). With `active` = device statuses excluding `Cancelled`, the first matching rule wins:

1. `active` empty (all devices cancelled) → `Cancelled`
2. all `Delivered` → `Delivered`
3. all ∈ {Completed, Delivered} → `Completed` (全部完成)
4. any ∈ {Completed, Delivered} → `PartiallyCompleted` (部分完成)
5. any ∈ {Repairing, Outsourced, WaitingCustomer} → `InProgress`
6. otherwise → `Received`

Case totals (`TotalNet/Tax/GrossAmount`) are refreshed only from **accepted** quotations at their current version (AR-004). The case summary (FR-CASE-004) is computed on read: total / completed / repairing / overdue / outsourced / direct-replacement / spare-loaned / awaiting-return (`Completed && !Returned`) / delivered / cancelled / waiting-customer.

### 5.4 Completion mandatory fields (baseline §11)

`COMPLETE` validates that **all** of the following are present, else 422 `完修必填欄位缺漏：…`:
實際完成日 `ActualCompletionDate` · 維修人 `RepairEmployeeId` · 故障原因 `FailureCause` · 維修處理方式 `RepairAction` · 維修結果 `RepairResult` · 測試結果 `TestResult`. (`RepairHours` optional.) On success: `RepairCompletedAt = now`, `IsOverdue = false`, notifications raised (§9.2), rollup recomputed.

⚠ Exception: outsourcing receive with `AcceptAsCompleted=true` (transition 11) does **not** run this validation — it copies `ActualCompletionDate` from the order and fills `RepairResult` from the vendor result only when blank.

---

## 6. Functional specification by module

### 6.1 Repair cases (送修案件) — FR-CASE-001..004

**Create** (`SERVICE`-typical, permission `RepairCase.Create`): requires `ProjectNo` (案號) and an existing customer. `ReceivedDate` defaults to today (Asia/Taipei). `AcceptedByEmployeeId` defaults to the caller's linked employee; if neither is available → 400 `無法判定受理人…`. The **active contract is auto-linked** when none is supplied: newest-ending `Contract` with `Status=Active` covering the received date. Receipt number allocated (`RC-…`). Optional `DeviceCount` (clamped 0..500) pre-creates that many blank device rows in `PendingReceipt` — **dynamic row count, never a fixed five** (FR-DEV-001/002, AC-001). Case starts in `Draft`.

**Lifecycle commands**:

| Command | Guard | Effect |
|---|---|---|
| `submit` (`RepairCase.Submit`) | Draft only; ≥1 device | → `Submitted` |
| `technical-receive` (`RepairCase.Edit` + role TECH_RECEIVER/TECH_MANAGER) | Draft or Submitted | AR-001: records `TechnicalReceivedBy/At`, case → `Received`, every `PendingReceipt` device → `Received`, audit + activity rows |
| `devices/generate` (`RepairCase.Edit`) | count 1..500; case not closed | appends rows, `LineNo` continues from max; status `PendingReceipt` if case Draft, else `Received` |
| `deliver` (`RepairCase.Edit` + role WAREHOUSE/SERVICE) | ≥1 `Completed` device (optionally a chosen subset) | devices → `Delivered`, `Returned=true`; one `ReturnRecord` (recipient/method/note + device-id JSON); rollup |
| `cancel` (`RepairCase.Edit` + role SERVICE/TECH_MANAGER/MANAGER) | not Delivered/Cancelled; reason required | cancels all non-terminal devices with the same reason; case → `Cancelled` |
| update (`RepairCase.Edit`) | not Delivered/Cancelled; optimistic `version` | edits ProjectNo, ReceivedDate, IsUrgent, ContractId, Remarks |

The case header carries **no** direct-replacement boolean (FR-CASE-003 / §26.1); the list and detail views show the computed device summary (FR-CASE-004).

### 6.2 Device rows, batch fill & barcode scan — FR-DEV / FR-SCAN

**Scan intake** (`POST /repair-case-devices/scan`, permission `RepairCase.Edit`) implements FR-SCAN-002 / AR-005 in order:

1. Normalize serial (DR-003); empty → 400.
2. Case must not be Delivered/Cancelled.
3. Duplicate within the case → 409 `DUPLICATE_SERIAL_IN_CASE` (case-insensitive — AC-002: `abc001` ≡ `ABC001`).
4. Serial open in another unfinished case → 409 `DUPLICATE_OPEN_SERIAL` (message names the other receipt no) — §7.6.
5. Device-master lookup by normalized serial; on hit auto-fills product/device link and returns product name, customer, warranty (`UnderWarranty` vs today), contract no (AC-004). A master registered to a *different* customer produces a non-blocking warning, not an error.
6. Row appended (next `LineNo`); `SCAN` audit row + activity entry; result returns everything the UI needs to toast and focus the next scan (§22.3: scan UI auto-refocuses for continuous scanning; camera/USB/Bluetooth scanners and manual entry all work because input is a plain focused text field submitting on Enter — FR-SCAN-001).

**Batch update** (`POST /repair-case-devices/batch-update`, permission `DeviceRepair.Edit`) implements FR-DEV-004/005/006, AC-003:

- Whitelisted batchable fields (exactly 10): `productId, estimatedCompletionDate, repairEmployeeId, repairStatus, repairMethod, failureCause, repairAction, repairResult, testResult, note`. Each has an "apply" checkbox in the UI; only fields listed in `applyFields` are touched.
- **`serialNumber` is hard-rejected** (400 `卡片序號不可批次帶入（FR-DEV-005）`).
- Per-device partial success (baseline §20.1): response is HTTP 200 with per-item `{deviceId, success, error}`; failures include out-of-scope/not-found, terminal devices, event-driven status targets, illegal batch edges.
- A checked field is applied **including null** (null clears it), except `repairMethod`/`repairStatus` which require non-null. Changing `repairEmployeeId` to a new value raises a `REPAIR_ASSIGNED` notification.
- One `BATCH_UPDATE` audit row with a `BatchId`, applied field list, success count, and `Result = SUCCESS|PARTIAL` (AC-013).

**Single-device edit** (`PUT`): null means "leave unchanged" (contrast with batch). Terminal devices editable only by SYS_ADMIN/TECH_MANAGER. Serial edits re-check in-case duplicates and re-resolve the master link.

**Parts & timeline** (§11): per-device `RepairPart` CRUD (soft delete), and an activity timeline endpoint returning the last 200 `ActivityLog` entries.

### 6.3 Quotations (報價) — baseline §12

- One quotation targets one case; a case may hold many quotations; each quotation is a chain of versions. Items may reference specific case devices; **a version with no device-linked items is treated as covering the whole case** (affects which devices transition on issue/accept/reject).
- **Amounts (AC-008 / §12.4)**: per item `amount = round(qty × unitPrice, 2, AwayFromZero)` (qty ≤ 0 coerced to 1); `NetAmount = Σ amounts`; `TaxAmount = round(net × rate, 2, AwayFromZero)` with `rate` from system param `quotation.tax_rate` (default 0.05); `GrossAmount = net + tax`. Currency fixed TWD. UI shows gross by default; the frontend's 5% preview is labelled hint-only — the server is authoritative.
- **Lifecycle**:

| Command | Permission (+role gate) | Guard | Effect |
|---|---|---|---|
| create | `Quotation.Create` | ≥1 item; case not closed | `QT-…`, v1 `Original`/`Draft` |
| update draft | `Quotation.Edit` | current version Draft & not locked, else 422 `已送出或已接受的報價版本不得修改…` | replaces `ValidUntil` + items, recomputes amounts |
| `issue` | `Quotation.Submit` | Draft, ≥1 item | version → `Issued`, `IssuedAt`, **`Locked=true`** (immutable — AC-007/§12.1.7); optional `needsCustomerConfirmation` chains straight to waiting-customer |
| `send-for-confirmation` | `Quotation.Submit` | Issued only | → `WaitingCustomer`; affected devices in Received/Repairing transition via `QUOTATION_ISSUED` (AR-004); notification `QUOTE_WAITING_CUSTOMER` to the case's accepting employee |
| `accept` | `Quotation.Approve` + role QUOTATION/TECH_MANAGER | WaitingCustomer only; `acceptedBy` (customer rep) required | version `Accepted`+locked; devices `WaitingCustomer→Repairing`; **case totals refreshed** from accepted quotations; rollup |
| `reject` | `Quotation.Approve` + same roles | WaitingCustomer only; reason required | → `Rejected`; optional `cancelDevices` cancels the affected `WaitingCustomer` devices with the reason |
| `new-version` | `Quotation.Create` | current not Draft; type ADDITIONAL/ADJUSTMENT; reason required | Accepted current → `Superseded`; new Draft version `CurrentVersionNo+1`; items copied forward when not supplied; header accepted-fields reset |

- **Strictness note (Assumption)**: `accept` is only legal from `WaitingCustomer` — an issued quote must first be sent for confirmation.
- **Expiry**: the hourly scanner marks Issued/WaitingCustomer quotations past `ValidUntil` as `Expired` (header + current version). Devices sitting in `WaitingCustomer` are *not* auto-reverted (operator action required).

### 6.4 Outsourcing (委外) — baseline §13

- Vendor master CRUD (`Code` immutable after create). **Order creation snapshots** vendor name/address/contact/phone onto the order — the order row is the single source of truth displayed on the outsourcing list, case page, device detail, and vendor history (§13.3; no data duplication elsewhere).
- Preconditions: device in `Received` or `Repairing`; **at most one active order per device** (any order not Completed/Cancelled blocks a second, 422).
- Order lifecycle: `Draft → (send) → Sent → (progress) → VendorRepairing → WaitingReturn → (receive) → Returned | Completed`, `Cancelled` from any non-final state. Progress edges limited to `Sent→VendorRepairing`, `Sent→WaitingReturn`, `VendorRepairing→WaitingReturn`.
- **Send** (AR-003): order Draft→Sent, `SentAt`; device → `Outsourced` (role-checked), `RepairMethod=Outsourced`, `AwaitingVendorReturn=true`.
- **Receive** (AR-003): from Sent/VendorRepairing/WaitingReturn. Records `ReturnedAt`, actual completion date (defaults today), cost, vendor result; clears overdue + awaiting flags. Two paths:
  - `acceptAsCompleted=false` → order `Returned`, device → `Repairing` (internal acceptance follows), notification `OUTSOURCING_RETURNED_ACCEPTANCE` to the assigned technician;
  - `acceptAsCompleted=true` (TECH_MANAGER) → order `Completed`, device → `Completed` directly (baseline §10.3 row 9).
- **Cancel**: reason required, appended to the note. If already sent and the device is still `Outsourced`, the device returns to `Repairing` and `RepairMethod` reverts to `Internal`.
- **Overdue**: `IsOverdue` computed/persisted from `ExpectedCompletionDate` for orders not Completed/Cancelled/Returned — a flag, never a status.

### 6.5 Spares, loans & direct replacement (備品/替換) — baseline §14

- **Stock**: spares carry a globally-unique normalized serial, `SourceType` `PURCHASED` or `REPAIRED_RETURN`, and a status. Every status change writes an append-only `SpareDeviceMovement` (入庫/借出/歸還/維修/委外/永久移轉/報廢/盤點調整) recording the status after the change (§14.2).
- **Manual adjust** may set any status except `Loaned`/`Transferred` (422 — those flow only through the loan/replacement operations).
- **Loan (AR-007, AC-010)** — roles WAREHOUSE/TECH_MANAGER/SERVICE: target device must be open; spare must be `Available` (a loaned spare cannot be loaned again). Due date defaults to today + `spare.loan_due_days` (30). Effects: loan row; spare → `Loaned` with current customer/case; movement; original device keeps its repair status and gets `SpareProvided=true`.
- **Loan return**: `ReturnChecked=true` → spare back to `Available`; `false` → spare to `Repairing` (歸還待檢查/整備) — a spare re-enters circulation **only after check** (AC-010). Device `SpareProvided` recomputed from remaining open loans.
- **Direct replacement (AR-006, AC-009, §14.3, §26.6)** — roles WAREHOUSE/TECH_MANAGER, only from `Received`:
  1. Replacement spare (must be `Available`) → `Transferred` permanently to the customer (movement 永久移轉).
  2. Original faulty unit's serial spawns a **new spare** `Status=Repairing`, `SourceType=REPAIRED_RETURN` ("原設備回收，進入後續維修") — the original is **never marked repaired**; it becomes company stock pending follow-up repair.
  3. `ReplacementRecord` written (original serial, replacement spare, optional link to the recovered-spare row, reason).
  4. Device row → `Delivered` with `DirectReplacement=true`, `Returned=true`; case summary updates via rollup.

### 6.6 Contracts (合約)

Create requires unique user-supplied `ContractNo` + existing customer; starts `Active` with version 1 (`ChangeReason=初版`). Updates are optimistic-locked; any term-affecting change (dates, coverage summary, terms) appends an immutable `ContractVersion` and bumps `CurrentVersionNo` (change reason defaults 條款修訂). `expiringSoon` filter = Active with `EndDate` within 30 days. Contract expiry notification: see §9.3. No delete endpoint.

### 6.7 Attachments & watermark (附件) — baseline §16

- Attachable to 10 entity types (§16.1). Permission is resolved from the owning entity type → module, then `{module}.Upload` / `{module}.Download` (download falls back to `{module}.View`).
- **Whitelist** (§16.4): `.pdf .png .jpg .jpeg .docx .xlsx` only — executables impossible. Size cap from `attachment.max_mb` (default 20 MB; HTTP request hard cap 64 MB). SHA-256 stored per version.
- **Versioning (AR-009)**: new content **appends** a version (`v{n}_{filename}` under `{entitytype}/{entityId}/{attachmentId}/`); old versions are never overwritten; `CurrentVersionId` repointed; `UPLOAD_VERSION` audit.
- **Soft delete / restore** with an include-deleted listing view; delete/restore audited.
- **Flags**: `Confidential` and `WatermarkOnDownload` per attachment (per-document-type defaults not implemented — see §13).
- **Download**: every download writes a `DOWNLOAD` audit row (AC-013); when watermark is flagged the audit payload records downloader + timestamp and the response carries `X-Watermark: required`. **Pixel-level stamping is deferred** (§13); the enforcement point for a future implementation is `AttachmentsController.Download`.

### 6.8 Dashboard & KPI (baseline §15)

- **Cards** (`/dashboard/cards`, scope-filtered device counts): 維修中, 已逾期, 本月完成, 待報價 (draft quotations), 待客戶確認, 委外維修中, 合約即將到期 (30 d), 備品待歸還 (open loans), 已完修待交付. Each card in the UI deep-links to the pre-filtered list (§21.6).
- **Todo** (`/dashboard/todo`, keyed to the caller's employee): 我的維修設備, 三日內到期 (hard-coded 3 — the seeded `repair.due_soon_days` param is not yet consumed, see §13), 已逾期, 待填維修結果 (Repairing with blank result), 待客戶確認報價, 委外待回件, 備品逾期未歸還, 合約即將到期.
- **KPI** (`/dashboard/kpi?from&to`, default month-to-date, Asia/Taipei): 完成件數, 平均維修天數 (actual completion − case received), 平均維修工時, 逾期率 (completed after estimate ÷ completed), 委外件數/費用, 報價總額 (accepted gross in range), 直接替換件數, per-employee completions.

### 6.9 Audit log (baseline §18)

- Written by: the EF interceptor (all CRUD, §4.1), explicit rows for state transitions (`TRANSITION:{event}`), scans (`SCAN`), batch updates (`BATCH_UPDATE` with `BatchId` and PARTIAL/SUCCESS result), attachment upload/version/download/delete/restore, auth events. Append-only — no update/delete path exists.
- Read API (`AuditLog.View`) filters by module/entity-type/action/date-range/search. **Field-level redaction (§18.2)**: `BeforeValue`/`AfterValue` are nulled unless the caller holds `AuditLog.ViewAudit` — general users see *that* something changed, not the values.

### 6.10 Identity & administration

- **Users**: admin-created (`PermissionMgmt.Create`), always born with `MustChangePassword=true`; DELETE deactivates (never removes); role assignment is a full-replace `PUT /users/{id}/roles`. Roles/permissions themselves are **read-only** in this phase (grant editing not implemented — the seeded matrix is the only source).
- **Departments**: tree via `ParentId`; system department (HQ) undeletable; cannot delete with children; cannot self-parent. **Employees / Customers / Products / Devices / Vendors**: code-unique CRUD with optimistic locking and soft delete; device-master delete is soft-only (FR-DEV-003); device master exposes cross-case repair history (設備履歷) by shared normalized serial.
- **System params** (`PermissionMgmt.Edit` to change): `quotation.tax_rate` 0.05 · `attachment.max_mb` 20 · `contract.expiry_notice_days` 30 · `spare.loan_due_days` 30 · `repair.due_soon_days` 3. Changes take effect immediately (values are read per-use, uncached).

### 6.11 Authentication

- **Login**: uniform `INVALID_CREDENTIALS` (401) for unknown user / wrong password; lockout checked *first* — `ACCOUNT_LOCKED` (423) while `LockedUntil` is in the future even with the right password; disabled account → 403. **5 failures → 15-min lock** (`Security:MaxFailedLogins/LockoutMinutes`), counter resets on lock and on success.
- **Tokens**: access JWT 30 min; refresh token = 48 random bytes (raw value shown once), stored as SHA-256 hash with IP + user-agent, TTL 7 days. **Refresh rotates**: presented token is revoked and chained to its replacement via `ReplacedByTokenId`. Replay of a revoked token → 401 (no family-revocation cascade — see §13). Logout revokes the single presented token, idempotently.
- **Passwords**: BCrypt work factor 12; minimum 8 characters (no complexity/history rules server-side; the frontend additionally requires a letter + digit). Successful change clears `MustChangePassword` and **revokes all active refresh tokens**.
- **Forced first-password change**: seeded admin and all created users start with `MustChangePassword=true`, surfaced in the login response and `/auth/me`; enforcement is **client-side** (the app forces the `/change-password` screen). No server middleware blocks other calls — see §13.

---

## 7. API specification

Base path `/api`. All JSON is camelCase; enums serialize as PascalCase strings; nulls are omitted. Live OpenAPI at `/swagger/v1/swagger.json` (OpenAPI 3.0.x — accepted deviation from baseline §20.1's 3.1).

### 7.1 Envelope

```jsonc
// success                       // success (paged)
{ "success": true,               { "success": true,
  "data": { … } }                  "data": { "items": […], "page":1, "pageSize":20, "total":57, "totalPages":3 },
                                   "meta": { "page":1, "pageSize":20, "total":57, "totalPages":3 } }
// error
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "…", "details": [ { "field": "…", "message": "…" } ] } }
```

Creates return HTTP 201. Pagination fields appear both inside `data` and in `meta` (the frontend client tolerates both, plus plain arrays for unpaged lists). Note: framework-level 401 (missing/expired JWT) and 403 (failed permission policy) come back with **empty bodies** — auth runs after the exception middleware.

### 7.2 Error codes

| Code | HTTP | Meaning |
|---|---|---|
| `VALIDATION_ERROR` | 400 | bad input (incl. model-binding failures, message 輸入資料驗證失敗 + details) |
| `INVALID_CREDENTIALS` / `UNAUTHENTICATED` | 401 | login failure / missing-invalid identity |
| `FORBIDDEN` | 403 | permission or workflow-role denied |
| `NOT_FOUND` | 404 | |
| `CONFLICT` / `DUPLICATE` / `CONCURRENCY_CONFLICT` | 409 | generic / duplicate business code (incl. mapped PG 23505) / stale `version` (incl. `DbUpdateConcurrencyException`) |
| `STATE_TRANSITION_INVALID` | 409 | illegal state-machine or order-progress edge |
| `DUPLICATE_SERIAL_IN_CASE` / `DUPLICATE_OPEN_SERIAL` | 409 | scan/serial rules (§6.2) |
| `BUSINESS_RULE_VIOLATION` | 422 | domain-rule rejection (messages in zh-TW) |
| `ACCOUNT_LOCKED` | 423 | login lockout |
| `INTERNAL_ERROR` | 500 | unhandled (logged) |
| `PASSWORD_CHANGE_REQUIRED` | — | declared, currently never thrown (client-driven) |

### 7.3 Conventions

- **Pagination**: `page` (≥1, default 1), `pageSize` (default 20, **max 200**), `search` (free text, per-endpoint fields). `sort` is accepted but not consumed — ordering is fixed per endpoint (lists default to newest-first or code order). Server-side pagination everywhere (§22.1).
- **Optimistic locking**: every update carries the entity's `version`; stale → 409 (§20.1).
- **Request tracing**: `X-Request-ID` accepted or generated, echoed on every response (also CORS-exposed).
- **CSV export** (`GET /repair-cases/export`, `RepairCase.Export`): same filters as the list; streams up to ~5000 rows, UTF-8 BOM for Excel, Chinese headers, `text/csv`.

### 7.4 Endpoint catalogue

Auth (`/auth`): `POST login` · `POST refresh` · `POST logout` (all anonymous) · `POST change-password` · `GET me` (authorized). Health: `GET /api/health` (anonymous).

| Resource | CRUD | Commands (POST unless noted) | Permission family |
|---|---|---|---|
| `/repair-cases` | GET list+filter (`status,customerId,overdue,urgent`), GET id, POST, PUT | `{id}/submit`, `{id}/technical-receive`, `{id}/devices/generate`, `{id}/deliver`, `{id}/cancel`, `GET export` | `RepairCase.*` |
| `/repair-case-devices` | GET list+filter (`status,repairEmployeeId,customerId,overdue`), GET id, PUT | `scan`, `batch-update`, `{id}/start-repair`, `{id}/complete`, `{id}/cancel`, `{id}/outsource` (perm `Outsourcing.Create`), `{id}/replace`, `{id}/loan-spare` (both `SpareReplacement.Create`); `GET/POST {id}/parts`, `DELETE {id}/parts/{partId}`, `GET {id}/timeline` | `DeviceRepair.*` (scan uses `RepairCase.Edit`) |
| `/quotations` | GET list+filter, GET id, POST, PUT (draft) | `{id}/issue`, `{id}/send-for-confirmation`, `{id}/accept`, `{id}/reject`, `{id}/new-version` | `Quotation.*` |
| `/outsourcing-vendors` | GET list, POST, PUT | — | `Outsourcing.View` read; **`MasterData.Create/Edit`** write |
| `/outsourcing-orders` | GET list+filter, GET id, POST, PUT | `{id}/send`, `{id}/receive`, `{id}/progress`, `{id}/cancel` | `Outsourcing.*` |
| `/spare-devices` | GET list+filter, POST, PUT | `{id}/adjust`, `GET {id}/movements` | `SpareReplacement.*` |
| `/spare-loans` | GET list (`openOnly`) | `{id}/return` | `SpareReplacement.*` |
| `/contracts` | GET list+filter (`customerId,status,expiringSoon`), GET id, POST, PUT | — | `CustomerContract.*` |
| `/customers`, `/products`, `/employees`, `/devices` (+`{id}/history`), `/departments`, `/users` (+`PUT {id}/roles`) | full CRUD (soft delete; users deactivate) | — | `CustomerContract.*` / `MasterData.*` / `PermissionMgmt.*` |
| `/roles`, `/permissions` | GET only | — | `PermissionMgmt.View` |
| `/attachments` | GET list (`entityType,entityId,includeDeleted`), POST multipart, DELETE, | `{id}/versions` (multipart), `GET {id}/download` (binary + `X-Watermark`), `PUT {id}/flags`, `{id}/restore` | dynamic `{module}.Upload/Download/View` |
| `/notifications` | GET list (`unreadOnly`), GET `unread-count` | `{id}/read`, `read-all` | authenticated, own inbox only |
| `/dashboard` | GET `cards` / `todo` / `kpi?from&to` | — | `Dashboard.View` |
| `/system-params` | GET list, `PUT {key}` | — | `PermissionMgmt.View/Edit` |
| `/audit-logs` | GET list (`module,entityType,action,dateFrom,dateTo,search`) | — | `AuditLog.View` (+`ViewAudit` unmasks before/after) |

All §20.2 recommended command APIs are implemented. Full request/response DTO shapes are discoverable in Swagger and in `Mrms.Application/**/Dtos`.

---

## 8. Frontend specification

Next.js 14 App Router, `zh-Hant-TW`, desktop-first sidebar layout with mobile drawer. All formatting pinned to `zh-TW` / `Asia/Taipei` / TWD (dates `yyyy/MM/dd`, money via Intl with 0 decimals).

### 8.1 Session model

Tokens live **in memory only** (never localStorage) — a hard page reload requires re-login. Axios attaches the bearer; a 401 triggers a single-flight refresh and one retry; refresh failure clears the session. Forced password change is routed by the app shell: any authenticated navigation while `mustChangePassword` lands on `/change-password`.

### 8.2 Route inventory

| Route | Guard | Content |
|---|---|---|
| `/login`, `/change-password` | public / authed | RHF+Zod forms; change-password requires ≥8 chars incl. letter+digit |
| `/dashboard` | `Dashboard.View` | 9 clickable drill-down cards, personal todo card, KPI card + per-employee table |
| `/repair-cases` | `RepairCase.View` | list + filters (status/urgent/overdue), create dialog, CSV export |
| `/repair-cases/[id]` | — | **the §21 core screen**: case header + summary chips; status-gated actions (送出/點收/交付/取消); autofocused continuous-scan input; generate-blank-rows; **BatchToolbar** (per-field 套用 checkboxes, event-driven statuses excluded from the status picker); device table with row actions (編輯/開始維修/完修/委外/直接替換[double-confirm]/借出備品/取消/詳細); device drawer (parts + timeline); `AttachmentPanel` |
| `/repair-devices` | `DeviceRepair.View` | cross-case device board with status/overdue filters |
| `/quotations`, `/quotations/[id]` | `Quotation.View` | list + create (items editor with device links, live gross preview); detail with version history and status-conditional issue/send/accept/reject/new-version dialogs |
| `/outsourcing`, `/outsourcing/[id]` | `Outsourcing.View` | list; detail with vendor-snapshot card and send/progress/receive(accept-as-completed)/cancel dialogs |
| `/spares`, `/spare-loans` | `SpareReplacement.View` | stock (create/edit/adjust/scrap/movements), loans (openOnly filter, return-with-check dialog) |
| `/contracts`, `/contracts/[id]` | `CustomerContract.View` | list (expiringSoon filter), detail with version history |
| `/master/customers`, `/master/products`, `/master/devices` (+`[id]` with 維修履歷), `/master/vendors` | `MasterData.View` / `Outsourcing.View` | master CRUD pages |
| `/admin/users`, `/admin/departments`, `/admin/roles` (read-only), `/admin/system-params` | `PermissionMgmt.View` | administration |
| `/audit-logs` | `AuditLog.View` | filterable audit browser |
| `/forbidden` | — | 403 page |

### 8.3 UI rules honoured (baseline §21)

Case header + device detail layout; detail via drawer/dialog; batch toolbar fixed above the device table; prominent scan entry; clickable dashboard cards; **overdue is a red tag beside the status badge, never replacing it**; permission-gated nav/menus (`PermissionGate`/`RequirePermission`); high-risk operations (direct replacement, cancels, deletes) use double confirmation; Enter-driven scan flow refocuses automatically.

Shared conventions: TanStack Query (staleTime 30 s, no retry on 4xx), `useListState` (page/search), server-error mapping onto RHF fields, toast bus with 409-conflict messaging, `NotificationBell` polling unread-count every 60 s with deep links per entity type.

---

## 9. Background jobs & notifications (baseline §17)

### 9.1 Provider pattern

`INotificationChannelProvider` implementations: **InApp** (always enabled; the DB row *is* the inbox entry), **Email** (SMTP, enabled when configured), **LINE** (push `POST /v2/bot/message/push` with channel token; Phase 1 sends to a single configured `DefaultRecipientId`, one-way — AC-012). Business flow never blocks on channels: rows are always written; unconfigured channels are marked `Failed` with 通道未啟用或未設定.

### 9.2 Event fan-out

Every `Raise(...)` writes **three** `Notification` rows (InApp + Email + Line), status `Pending`. Events raised:

| Event | Trigger | Recipient |
|---|---|---|
| `REPAIR_ASSIGNED` | device assigned to a (new) repair employee | that employee's user |
| `COMPLETED_AWAITING_DELIVERY` | device completed | case accepting employee |
| `SPARE_RETURN_TODO` | device completed while a spare is loaned (AR-007) | case accepting employee |
| `QUOTE_WAITING_CUSTOMER` | quotation sent for confirmation (AR-004) | case accepting employee |
| `OUTSOURCING_RETURNED_ACCEPTANCE` | outsourcing returned, pending acceptance (AR-003) | assigned technician |
| `OVERDUE` | scanner sets a device overdue (AR-002, edge-triggered once) | assigned technician |
| `CONTRACT_EXPIRING` | scanner, contract end date exactly `contract.expiry_notice_days` away (AR-008) | contract owner employee |

### 9.3 Jobs

- **NotificationDispatcher**: every 30 s, up to 100 pending rows in creation order; success → `Sent`; exception → retry (max 3) then `Failed`; failures logged (§18.3 通知發送失敗).
- **OverdueScanner**: 15 s after boot, then hourly; business date in Asia/Taipei. (1) sets device `IsOverdue` per AR-002 without touching primary status + notifies; (2) clears stale overdue flags; (3) sets outsourcing overdue flags; (4) expires quotations past `ValidUntil`; (5) contract-expiry notifications on the exact edge day (idempotent across the 24 hourly runs).

---

## 10. Non-functional requirements (as-built)

- **Security (§22.2)**: all authorization server-side; JWT + rotation; BCrypt-12; account lockout; executable uploads impossible (whitelist); audit log append-only with redacted secrets and permission-gated field values; high-risk UI actions double-confirm; path-traversal guarded file storage.
- **Concurrency**: optimistic locking on every auditable entity; atomic sequence allocation; scan duplicate checks inside the request transaction.
- **Performance (§22.1)**: server-side pagination capped at 200/page; case supports up to **500** device rows (exceeds the 100 minimum); batch update is per-device tolerant and single-save; timeline capped at 200 entries; CSV export capped ~5000 rows.
- **Usability (§22.3)**: desktop-first; scan-centric keyboard flow (Enter submits, auto-refocus); consistent date/money formatting; mobile drawer nav.
- **Maintainability (§22.4)**: domain rules single-sourced (see §2.2); shared enum/label dictionaries; typed permission map mirrored FE/BE; important rules covered by automated tests (§12).

---

## 11. Configuration, seeding & deployment

### 11.1 Docker Compose (`v3/docker-compose.yml`)

`db` (postgres:16-alpine, healthchecked, volume `db-data`) → `backend` (build `./backend`, :8080, volume `attachment-data:/app/data/attachments`, waits for healthy db) → `frontend` (build `./frontend`, container :3000, host `${FRONTEND_PORT:-3100}`).

Required in `.env` (compose fails fast otherwise): `Jwt__SigningKey` (≥32 chars, e.g. `openssl rand -base64 48`) and `Seed__AdminPassword`. Optional: `POSTGRES_DB/USER/PASSWORD` (default `mrms`/`mrms`/`mrms`), `ConnectionStrings__Default`, `Jwt__Issuer/Audience`, `Seed__AdminUsername/AdminEmail/SeedDemoData`, `Cors__Origins__0/1`, `NEXT_PUBLIC_API_BASE_URL` (**build-time-baked** into the frontend bundle), `FRONTEND_PORT`.

### 11.2 Backend configuration keys (`appsettings.json`)

`ConnectionStrings:Default` · `Jwt:{Issuer,Audience,SigningKey}` (startup throws if key <32 chars) · `Security:{AccessTokenMinutes=30,RefreshTokenDays=7,MaxFailedLogins=5,LockoutMinutes=15}` · `Seed:{Enabled=true,AdminUsername,AdminDisplayName,AdminEmail,AdminPassword,SeedDemoData=true}` · `Cors:Origins[]` · `Storage:Root=/app/data/attachments` · `Notifications:Email:{Enabled,Host,Port=587,Username,Password,From,UseSsl}` · `Notifications:Line:{Enabled,ChannelAccessToken,DefaultRecipientId}` · `BackgroundJobs:Enabled=true` · `Database:MigrateOnStartup=true` · `Swagger:Enabled=true`.

### 11.3 Startup & seeding

On boot: EF migrations applied (`InitialCreate`, `Sprint2to7`), then the **idempotent** seeder: 63 permissions, 9 system roles + full grant matrix, HQ department, bootstrap admin (`MustChangePassword=true`; fails fast if the password is blank; **never resets an existing admin**), 5 system params, and optional demo data (customer `C0001`, product `P0001`/`DEMO-100`, vendor `V0001`). First login: `admin` / `Seed__AdminPassword` → forced password change. API at `:8080` (Swagger `/swagger`, health `/api/health`), frontend at `:3100`.

### 11.4 Deployment notes / hardening backlog

Current compose is dev-grade: no restart policies or backend/frontend healthchecks; frontend may boot before the API finishes migrating; backend container runs as root; Postgres :5432 published to the host; Swagger enabled in Production by default; a populated dev `.env` sits in the tree; `Database:MigrateOnStartup` is not multi-replica-safe. Attachment durability = the `attachment-data` volume (local disk behind `IFileStorage`; S3/Blob is a drop-in later). The current remote deployment runs at `https://desktop-s47o87t.tailb17b36.ts.net:10000/` (Tailscale funnel → frontend :3100 and `/api` → :8080).

---

## 12. Verification status & test coverage

- `dotnet build`: clean, 0 warnings / 0 errors (run in the `dotnet/sdk:9.0` container).
- **24/24 xUnit tests green** (`tests/Mrms.Tests`, service-level against EF InMemory with the real audit interceptor, BCrypt, and JWT service):
  - `AccessPolicyTests` (6): catalogue uniqueness, exactly 9 roles, SYS_ADMIN full grants, matrix coverage, QUOTATION-role shape, TECHNICIAN=Self scope.
  - `AuthFlowTests` (3): seed+login (forced change flag), lockout incl. correct-password-while-locked, refresh rotation + old-token revocation.
  - `MasterDataTests` (4): CRUD/paging, duplicate code, stale-version 409, soft delete + audit rows.
  - `RepairFlowTests` (11): **AC-001** dynamic rows, **AC-002** serial normalization, **AC-003** batch apply-only-checked (+FR-DEV-005), **AC-005** overdue-is-flag, **AC-006/AR-003** outsourcing round-trip, **AC-007/AC-008** quotation lock + amounts + supersede, **AC-009/AR-006** direct replacement, **AC-010/AR-007** spare loan cycle, **AR-010** rollup ladder, event-driven batch rejection (§26.4), completion mandatory fields (§11).
- Full compose stack verified live: boot → migrate → seed → login → end-to-end repair flow over HTTP (38-check smoke), and all frontend list pages browser-verified after the paged-envelope fix.
- **Not covered by automated tests**: AC-004 scan auto-fill (exercised indirectly), AC-011 watermark, AC-012 LINE send, attachments, notifications inbox, dashboard/KPI, audit redaction, CSV export; no HTTP-level `WebApplicationFactory` integration tests yet (hook exists via `public partial class Program`).

---

## 13. Assumptions, deviations & known gaps

**Labelled assumptions (AI-004)** — recorded in `v3/README.md`:

1. §4.4 `VCIES` read as V,C,E,S (stray "I" = typo).
2. Pre-receive device state `PendingReceipt` added (baseline §10.1 names no pre-receive state).
3. Per-role data scopes inferred (§3.2).
4. Upload/Download permission derivation Edit⇒Upload, View⇒Download (§3.3).
5. Quotation accept only from WaitingCustomer (strict §12.3 reading).
6. Number formats `RC-/QT-/OS-` chosen (§7 fixes uniqueness only).
7. LINE Phase 1: single configured recipient, one-way.
8. OpenAPI 3.0.x served instead of 3.1 (toolchain limit; accepted MVP deviation).

**Deferred / known gaps** — the punch list for the next iteration:

| Gap | Detail / where to fix |
|---|---|
| Watermark pixel-stamping (AC-011) | flags + audit + `X-Watermark` header only; needs a PDF/image library; hook: `AttachmentsController.Download` |
| Forced-password-change server enforcement | `PASSWORD_CHANGE_REQUIRED` declared but never thrown; add a middleware/filter if server-side blocking is wanted |
| Role/grant editing UI+API | roles & permissions are read-only; seeded matrix is the only source |
| `repair.due_soon_days` param unused | dashboard todo hard-codes 3 days; contract 30-day list filter also hard-coded |
| `sort` query param ignored | orderings fixed per endpoint |
| Framework 401/403 return empty bodies | not the error envelope (auth middleware ordering) |
| Refresh-token replay | 401s but doesn't revoke the token family |
| Idempotency keys on command APIs (§20.1) | not implemented; optimistic locking + state guards are the current protection |
| Unfiltered unique indexes vs soft delete | soft-deleted device/spare serials and contract numbers still block reuse (§4.3) |
| Scope on non-repair modules | quotations/outsourcing/spares/contracts are permission-gated but not row-scoped (§3.4) |
| `ASSIGNED_DEPARTMENTS` scope | behaves as DEPARTMENT (no assignment table) |
| Loan-overdue & outsourcing-overdue notifications | flags/dashboards only; scanner does not notify for these two |
| Print (FR-CASE-001 列印) & PDF outputs | not implemented; CSV export only |
| Deployment hardening | see §11.4 |

**Development prohibitions (baseline §26) — all honoured**; the encodings are listed in §5.1, §6.3, §6.5, and §4.1 (soft-delete interceptor, no floats for money, no front-end-only permission checks, no duplicated outsourcing/attachment data, event-driven statuses protected including batch).

---

*End of document. Source of truth for behavior is the code paths cited throughout; for business intent, the baseline AI-Ready SRS V3.0. Questions the fastest way in: `AccessPolicy.cs` (who may do what), `DeviceWorkflow.cs` (what may happen when), and the service for the module you're touching.*
