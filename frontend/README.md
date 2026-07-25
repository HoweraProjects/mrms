# 維護維修管理系統 — 前端 (Frontend)

Maintenance & Repair Management System — Next.js frontend skeleton (Sprint 1 foundation).

## 技術棧 (Stack)

- **Next.js 14** (App Router) + **TypeScript** (strict)
- **Tailwind CSS** + hand-written **shadcn/ui**-style components (`src/components/ui`)
- **TanStack Table** — data grids (`DataTable` wrapper)
- **React Hook Form** + **Zod** — forms & validation
- **TanStack Query** — server state / caching
- **axios** — HTTP client with auth + refresh interceptors
- 語系 zh-TW，貨幣 TWD，時區 Asia/Taipei

## 環境需求

- Node.js >= 20

## 快速開始 (Setup)

```bash
# 1. 安裝相依套件
npm install

# 2. 設定環境變數
cp .env.example .env.local
# 編輯 .env.local 設定後端 API 位址 (預設 http://localhost:8080/api)

# 3. 啟動開發伺服器
npm run dev
# → http://localhost:3000

# 其他指令
npm run build       # 產生 production build (standalone)
npm run start       # 啟動 production server
npm run lint        # ESLint
npm run typecheck   # tsc --noEmit
```

> 注意：本專案僅提供原始碼與 `package.json`；請自行執行 `npm install` 產生 `node_modules` 與 `package-lock.json`。

## 環境變數

| 變數 | 說明 | 預設值 |
| --- | --- | --- |
| `NEXT_PUBLIC_API_BASE_URL` | 後端 API 基底位址 | `http://localhost:8080/api` |

## 後端 API 契約 (Contract)

- 成功：`{ "success": true, "data": T, "meta"?: { page, pageSize, total, totalPages } }`
- 失敗：`{ "success": false, "error": { code, message, details?: [{ field, message }] } }`
- 認證：`POST /auth/login`、`/auth/refresh`、`/auth/logout`、`GET /auth/me`、`POST /auth/change-password`
- 列表資源：`/users`、`/employees`、`/departments`、`/roles`、`/permissions`、`/customers`、`/products`、`/audit-logs`
  - 查詢字串：`?page=1&pageSize=20&search=`
  - 標準 REST：`GET` list、`POST` create、`GET/PUT/DELETE /{id}`
  - `PUT /users/{id}/roles` body `{ roleIds: string[] }`

Access token 僅存於記憶體 (in-memory)，重新整理頁面需重新登入；axios 攔截器在收到 401 時會嘗試一次 refresh 後重試原請求。

## 權限 (Permissions)

權限碼格式為 `<Module>.<Action>`（例如 `MasterData.View`），定義於 `src/lib/permissions.ts`。
UI 透過以下機制控管：

- `PermissionGate` — 依權限顯示/隱藏元件（如新增按鈕、側邊選單項目）
- `RequirePermission` — 頁面層級守衛，權限不足顯示 403 頁
- `AuthContext.has / hasAll / hasAny` — 程式化檢查

## 目錄結構

```
src/
├── app/                      # App Router 路由
│   ├── layout.tsx            # 根 layout（Providers）
│   ├── providers.tsx         # QueryClient + AuthProvider
│   ├── login/                # 登入頁
│   ├── change-password/      # 變更密碼（含強制變更）
│   └── (app)/                # 已登入區（含側邊欄 + 頂列）
│       ├── layout.tsx        # App shell + 路由守衛
│       ├── dashboard/        # 儀表板（可點擊 KPI 卡）
│       ├── master/           # 客戶 / 產品主檔
│       ├── admin/            # 使用者 / 部門 / 角色
│       ├── audit-logs/       # 稽核紀錄（可篩選）
│       └── forbidden/        # 403
├── components/
│   ├── ui/                   # shadcn 風格基礎元件
│   ├── layout/               # Sidebar / Topbar / nav-config
│   └── common/               # DataTable / FormDialog / ConfirmDialog / …
├── lib/
│   ├── api/                  # axios client、資源 CRUD、型別
│   ├── auth/                 # AuthContext、in-memory token store
│   ├── permissions.ts        # 權限註冊表
│   ├── enums.ts              # enum → 中文標籤字典
│   ├── format.ts             # 金額 / 日期 格式化 (TWD / Asia/Taipei)
│   └── config.ts             # 環境設定常數
├── hooks/                    # useCrud、useListState
└── types/                    # 領域模型型別
```

## Docker

多階段建置（`node:20-alpine`），採用 Next.js `standalone` 輸出：

```bash
docker build -t repair-frontend .
docker run -p 3000:3000 -e NEXT_PUBLIC_API_BASE_URL=http://your-api/api repair-frontend
```

> `NEXT_PUBLIC_*` 於 build 階段內嵌至前端 bundle；若 API 位址於部署時才確定，請於 build 時傳入。

## Sprint 1 範圍

已實作：登入 / 認證 / refresh、App shell 與權限控管的側邊導覽、儀表板 KPI 版位、
客戶 / 產品 / 使用者 / 部門 / 角色 / 稽核紀錄頁（含 TanStack Table 伺服器端分頁與搜尋、
RHF+Zod 表單、刪除確認對話框、使用者角色指派）。

尚未實作（後續 Sprint）：送修案件、設備維修、報價、委外、備品替換、客戶合約等功能模組，
以及儀表板實際數據串接。
```
