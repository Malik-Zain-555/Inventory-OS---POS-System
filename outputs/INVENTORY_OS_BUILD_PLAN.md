# Inventory OS - Production Build Plan

## 1. Executive decision

Inventory OS should be built as a modular monorepo with:

- A NestJS modular monolith as the authoritative online API.
- PostgreSQL and Prisma for canonical server data.
- A local SQLite database on every mobile and desktop device.
- A shared React Native/React Native Web component and feature layer.
- Platform adapters for navigation, camera, notifications, printing, file export, and SQLite.
- An explicit mutation queue and cursor-based sync protocol rather than relying on HTTP cache behavior.

This preserves one domain model and one visual system while accepting that mobile and desktop have different native capabilities.

The first release should target one store per account, multiple users and devices, and one shared inventory. The schema includes `Store` now so data isolation is never retrofitted later.

## 2. Architecture principles

1. **Local database is the app read model.** Screens read SQLite first. Network responses are written to SQLite and then reflected in the UI.
2. **Every offline mutation is durable.** A local transaction updates business data and inserts a sync queue entry together.
3. **Sales and stock are ledger-driven.** Quantity is changed through immutable stock movements, not arbitrary product patches.
4. **Sales are idempotent.** Client-generated UUIDs prevent duplicate sales when a request is retried.
5. **Synced records use soft deletion.** Tombstones allow deletes to propagate to every device.
6. **Tenant boundaries are mandatory.** Every business query is scoped by `storeId` from the authenticated session, never from an untrusted request body.
7. **A modular monolith comes before services.** Modules have clean boundaries but deploy together until scale proves a need to split them.
8. **Shared UI does not mean identical UX.** Business forms and components are shared; navigation, tables, shortcuts, camera, printing, and window behavior remain platform-specific.

## 3. System flow

```mermaid
flowchart LR
  subgraph Clients["Offline-first clients"]
    Mobile["Expo mobile UI"]
    Desktop["Electron renderer"]
    LocalDB["SQLite read model"]
    Queue["Durable mutation queue"]
    Mobile --> LocalDB
    Desktop --> LocalDB
    LocalDB --> Queue
  end

  Queue -->|"Push idempotent mutations"| API["NestJS REST API"]
  API -->|"Pull cursor-based changes"| LocalDB
  API --> Domain["Domain services and permission guards"]
  Domain --> Prisma["Prisma repositories"]
  Prisma --> Postgres["PostgreSQL"]
  Domain --> Objects["Object storage"]
  Postgres --> ChangeLog["Sync change log"]
  ChangeLog --> API
```

## 4. Recommended monorepo

Use `pnpm` workspaces and Turborepo.

```text
inventory-os/
|-- apps/
|   |-- api/                       # NestJS REST API
|   |   `-- src/
|   |       |-- common/            # guards, filters, pipes, decorators
|   |       |-- config/
|   |       |-- database/
|   |       |-- modules/
|   |       |   |-- auth/
|   |       |   |-- stores/
|   |       |   |-- users/
|   |       |   |-- roles/
|   |       |   |-- devices/
|   |       |   |-- categories/
|   |       |   |-- suppliers/
|   |       |   |-- products/
|   |       |   |-- inventory/
|   |       |   |-- customers/
|   |       |   |-- sales/
|   |       |   |-- reports/
|   |       |   |-- settings/
|   |       |   |-- sync/
|   |       |   `-- audit/
|   |       `-- main.ts
|   |-- mobile/                    # Expo application
|   |   |-- app/                   # Expo Router route shell
|   |   `-- src/platform/          # camera, SQLite, notifications
|   `-- desktop/
|       |-- src/main/              # Electron main process
|       |-- src/preload/           # narrow typed IPC bridge
|       `-- src/renderer/          # React Native Web renderer
|-- packages/
|   |-- contracts/                 # Zod request/response schemas
|   |-- domain/                    # entities, permissions, money, rules
|   |-- features/                  # shared feature screens/view models
|   |-- ui/                        # tokens and cross-platform components
|   |-- local-db/                  # migrations, repositories, query APIs
|   |-- sync-engine/               # queue, push/pull, retry, conflict logic
|   |-- api-client/                # typed REST client and token refresh
|   |-- config/                    # TS, ESLint, Prettier, Jest presets
|   `-- testing/                   # factories, fixtures, test helpers
|-- prisma/
|   |-- schema.prisma
|   |-- migrations/
|   `-- seed.ts
|-- docs/
|   |-- architecture.md
|   |-- api.md
|   |-- offline-sync.md
|   |-- permissions.md
|   `-- release-runbook.md
|-- infrastructure/
|   |-- docker-compose.yml         # API, PostgreSQL, optional object store
|   `-- docker/
|-- scripts/
|-- .github/workflows/
|-- pnpm-workspace.yaml
|-- turbo.json
`-- README.md
```

## 5. Application layers

### Client

- **UI:** shared components built from React Native primitives and rendered on desktop through React Native Web.
- **Feature layer:** inventory, POS, customers, reports, and settings expose shared hooks and view models.
- **Transient state:** Zustand for cart, scanner state, modals, and local session UI.
- **Forms:** React Hook Form with shared Zod schemas.
- **Persistent reads:** repository hooks backed by SQLite. Do not make REST calls directly from screens.
- **Remote state:** sync engine and typed API client; TanStack Query may be used for online-only administrative endpoints, not as the offline database.
- **Theme:** semantic tokens for color, spacing, radius, typography, elevation, and chart colors. Support system, light, and dark modes.

### Electron

- Renderer runs without Node integration.
- SQLite, filesystem, export, printing, and OS notifications live in the main process.
- Preload exposes a minimal typed API via `contextBridge`.
- Use `better-sqlite3` in the main process and serialize writes through a repository/service boundary.
- Enable context isolation, sandboxing, CSP, signed builds, and controlled auto-update.

### Mobile

- Expo Router for navigation.
- `expo-sqlite` for local persistence.
- Camera/barcode scanning through Expo camera APIs.
- Local alerts through Expo notifications.
- Secure tokens in SecureStore; never store refresh tokens in AsyncStorage.

### Backend

- NestJS modules follow controller -> application service -> domain/repository boundaries.
- Prisma is only used inside repository/data-access code.
- Zod schemas are the contract source and are adapted into Nest validation pipes.
- Swagger/OpenAPI is published at `/api/docs`; JSON is exposed at `/api/docs-json`.
- A global exception filter returns one stable error envelope.
- Sales, stock allocation, and sync application run in database transactions.

### Supporting infrastructure

- PostgreSQL is the source of truth.
- Product images use S3-compatible object storage in production and local object storage in development.
- Structured JSON logs include request ID, user ID, store ID, device ID, route, duration, and error code.
- Health endpoints cover process, database, and migration readiness.

## 6. Data model

The proposed server schema is in `schema.prisma` beside this plan.

### Core choices

- All identifiers are UUIDs and can be generated by clients while offline.
- Money uses PostgreSQL `Decimal`, never floating-point values.
- Product and batch quantities use three decimal places to support weighted goods.
- `Product.stockQuantity` is a transactionally maintained summary for fast reads.
- `ProductBatch.quantityOnHand` is authoritative for expiry-aware allocation.
- `StockMovement` is immutable and provides the audit trail.
- Product deletion means archive/soft delete once the product has transaction history.
- `SaleItem` stores product name, SKU, barcode, price, and cost snapshots so old receipts do not change.
- `SaleItemBatchAllocation` supports one sale line consuming multiple batches.
- `serverVersion` is incremented on each mutable server update.
- `SyncChangeLog.sequence` is the monotonic pull cursor.

### Supporting models added intentionally

- `Store`: tenant and configuration boundary.
- `Device`: offline receipt namespace, revocation, and sync cursor.
- `RefreshToken` and `PasswordResetToken`: secure auth lifecycle.
- `SaleItemBatchAllocation`: FEFO batch consumption.
- `SyncChangeLog` and `SyncConflict`: reliable delta sync and reconciliation.
- `AuditLog`: administrative and financial traceability.
- `ExportJob`: auditable, expiring data export and user-backup jobs.

### Important database constraints

- Unique email for login.
- Unique product SKU and barcode per store.
- Unique receipt number and client mutation ID per store.
- Unique mutation ID per device.
- Every high-volume list has a compound `storeId` index.
- Foreign keys prevent orphaned financial and stock records.
- Migrations should add database checks for non-negative prices, positive sale quantities, and valid percentage ranges where Prisma cannot express them directly.

### Local SQLite schema

Prisma is used for the PostgreSQL server schema. Device SQLite should use explicit, versioned SQL migrations because neither Expo nor Electron should depend on Prisma Client at runtime.

Mirrored business tables:

- `users`, `roles`, `categories`, `suppliers`, `products`, and `product_batches`
- `customers`, `sales`, `sale_items`, and `sale_item_batch_allocations`
- `stock_movements` and `app_settings`

Local-only tables:

- `offline_sync_queue`: payload, dependency IDs, attempts, next retry, and error.
- `sync_state`: store/device ID, current cursor, bootstrap version, and last successful sync.
- `sync_conflicts`: local/server snapshots and resolution state.
- `notification_schedule`: deduplication keys and scheduled notification IDs.
- `receipt_counters`: atomic counter per device and business date.
- `local_session`: encrypted offline-unlock metadata, never raw tokens.
- `local_migrations`: migration version and checksum.

Mirrored mutable rows retain `serverVersion`, `updatedAt`, and `deletedAt`. Local queue state should not be mixed into business rows beyond a small derived `syncState` indicator in repository query results.

Both platform adapters implement the same repository interfaces and run the same logical migrations. Platform-specific SQL differences are isolated in the adapter, and every migration is tested against Expo SQLite and Electron SQLite.

## 7. Roles and permissions

| Capability | Admin | Manager | Cashier |
|---|---:|---:|---:|
| View dashboard | Yes | Yes | Limited |
| View inventory | Yes | Yes | Yes, no cost |
| Create/edit products | Yes | Yes | No |
| Archive products | Yes | Yes | No |
| Receive/adjust stock | Yes | Yes | No |
| View purchase price/profit | Yes | Yes | No |
| Run POS and create sales | Yes | Yes | Yes |
| Void/refund sales | Yes | Yes | Restricted/approval |
| Manage customers | Yes | Yes | Create/view |
| View reports | Yes | Yes | Own shift only |
| Manage users and roles | Yes | No | No |
| Change store settings | Yes | Limited | No |
| Export/backup data | Yes | Yes | No |
| Resolve sync conflicts | Yes | Yes | No |

Permissions should be named capabilities such as `product.write`, `stock.adjust`, and `report.profit.read`. Roles map to capabilities; controllers use capability guards rather than hard-coded role checks.

## 8. REST API route list

All routes are under `/api/v1`. All list endpoints use cursor pagination where practical and accept `updatedAfter` for diagnostics/export. Authenticated routes derive `storeId` from the access token.

### System and authentication

| Method | Route | Purpose |
|---|---|---|
| GET | `/health/live` | Process liveness |
| GET | `/health/ready` | Database/migration readiness |
| POST | `/auth/signup` | Create store and first Admin |
| POST | `/auth/login` | Issue access and rotating refresh tokens |
| POST | `/auth/refresh` | Rotate refresh token |
| POST | `/auth/logout` | Revoke current refresh token |
| POST | `/auth/logout-all` | Revoke all user sessions |
| POST | `/auth/forgot-password` | Placeholder response without email enumeration |
| POST | `/auth/reset-password` | Consume reset token when email delivery is implemented |
| GET | `/auth/me` | Current user, role, permissions, and store |

### Users, roles, and devices

| Method | Route | Purpose |
|---|---|---|
| GET | `/roles` | List seeded roles and capabilities |
| GET | `/users` | List users |
| POST | `/users` | Admin creates a user |
| GET | `/users/:id` | User detail |
| PATCH | `/users/:id` | Edit name, contact, status, or role |
| DELETE | `/users/:id` | Soft-delete/disable a user |
| POST | `/users/:id/reset-password` | Admin-issued password reset |
| GET | `/devices` | List registered devices and sync status |
| POST | `/devices/register` | Register installation and assign device code |
| PATCH | `/devices/:id` | Rename device |
| POST | `/devices/:id/revoke` | Revoke device access |

### Products, categories, and suppliers

| Method | Route | Purpose |
|---|---|---|
| GET | `/products` | Search/filter products |
| POST | `/products` | Create product |
| GET | `/products/barcode/:barcode` | Exact barcode lookup |
| GET | `/products/:id` | Product detail with stock summary |
| PATCH | `/products/:id` | Edit product metadata with `baseVersion` |
| DELETE | `/products/:id` | Archive product and emit tombstone |
| POST | `/products/:id/image` | Attach uploaded image metadata |
| GET | `/categories` | List/search categories |
| POST | `/categories` | Create category |
| PATCH | `/categories/:id` | Edit category |
| DELETE | `/categories/:id` | Soft delete if unused |
| GET | `/suppliers` | List/search suppliers |
| POST | `/suppliers` | Create supplier |
| GET | `/suppliers/:id` | Supplier detail and supplied products |
| PATCH | `/suppliers/:id` | Edit supplier |
| DELETE | `/suppliers/:id` | Soft delete |

Product filters: `query`, `categoryId`, `supplierId`, `status`, `lowStock`, `expiringWithinDays`, `cursor`, and `limit`.

### Batches and stock

| Method | Route | Purpose |
|---|---|---|
| GET | `/products/:productId/batches` | List product batches |
| POST | `/products/:productId/batches` | Receive/open a batch |
| GET | `/batches/:id` | Batch detail |
| PATCH | `/batches/:id` | Edit batch metadata with version check |
| DELETE | `/batches/:id` | Soft delete only if unused and empty |
| POST | `/inventory/adjustments` | Atomic stock/batch adjustment |
| POST | `/inventory/receipts` | Receive stock into one or more batches |
| GET | `/inventory/movements` | Filtered stock ledger |
| GET | `/inventory/low-stock` | Current low-stock list |
| GET | `/inventory/expiring` | Batches expiring in a supplied window |
| POST | `/inventory/counts/preview` | Compare physical count to system quantity |
| POST | `/inventory/counts/commit` | Commit count variance as movements |

Directly patching `stockQuantity` is forbidden. Every stock change requires an idempotent command and creates movements.

### Customers

| Method | Route | Purpose |
|---|---|---|
| GET | `/customers` | Search/list customers |
| POST | `/customers` | Create customer |
| GET | `/customers/:id` | Profile, summary, dues, and points |
| PATCH | `/customers/:id` | Edit profile with version check |
| DELETE | `/customers/:id` | Soft delete |
| GET | `/customers/:id/sales` | Paginated purchase history |
| POST | `/customers/:id/credit-adjustments` | Placeholder ledger command for dues |
| POST | `/customers/:id/loyalty-adjustments` | Placeholder points command |

Credit and loyalty mutation routes should remain disabled until proper ledgers are implemented. Numeric fields in the first schema are placeholders, not sufficient accounting systems.

### Sales and POS

| Method | Route | Purpose |
|---|---|---|
| POST | `/sales` | Commit idempotent sale and stock allocation |
| GET | `/sales` | Search/list sales |
| GET | `/sales/:id` | Receipt-ready sale detail |
| POST | `/sales/:id/void` | Reverse a completed sale with reason |
| POST | `/sales/:id/refund` | Create full/partial reversal |
| GET | `/sales/:id/receipt` | Receipt DTO or printable document |
| POST | `/sales/quote` | Optional online calculation preview |

The client calculates totals offline using the same shared domain functions. The server recalculates and validates all totals when a sale syncs.

### Reports

| Method | Route | Purpose |
|---|---|---|
| GET | `/reports/dashboard` | KPI cards and alerts |
| GET | `/reports/sales/daily` | Daily totals by date range |
| GET | `/reports/sales/monthly` | Monthly aggregates |
| GET | `/reports/products/top-selling` | Top products by quantity/revenue |
| GET | `/reports/inventory/low-stock` | Low-stock report |
| GET | `/reports/inventory/expiring` | Expiry report |
| GET | `/reports/profit-estimate` | Revenue minus captured item cost |
| GET | `/reports/cashiers` | Sales grouped by cashier |
| GET | `/reports/export` | Asynchronous CSV export request |

Profit is explicitly an estimate based on cost snapshots and does not claim to be an accounting statement.

### Settings, files, and audit

| Method | Route | Purpose |
|---|---|---|
| GET | `/settings` | Store settings |
| PATCH | `/settings` | Update settings with version check |
| POST | `/files/upload-url` | Create a short-lived image upload URL |
| POST | `/exports` | Request JSON/CSV export |
| GET | `/exports/:id` | Export status and download URL |
| GET | `/exports` | List recent exports/backups |
| POST | `/backups` | Create an encrypted user data backup artifact |
| GET | `/backups/:id` | Backup status and short-lived download URL |
| GET | `/audit-logs` | Admin/Manager audit history |

Automated PostgreSQL point-in-time backups are an infrastructure responsibility and are separate from user-downloadable data backups. Restore is an operator-run, audited workflow until a safe self-service restore design exists.

### Offline sync

| Method | Route | Purpose |
|---|---|---|
| GET | `/sync/bootstrap` | Initial store snapshot in chunks |
| POST | `/sync/push` | Submit ordered mutation batch |
| GET | `/sync/pull` | Pull changes after cursor |
| POST | `/sync/ack` | Persist confirmed device cursor |
| GET | `/sync/status` | Queue/conflict/device summary |
| GET | `/sync/conflicts` | List unresolved conflicts |
| POST | `/sync/conflicts/:id/resolve` | Manager/Admin resolution |

`POST /sync/push` returns a result for every mutation: `applied`, `duplicate`, `conflict`, `rejected`, or `retryable`. One bad mutation must not hide the status of the others.

## 9. Offline sync design

### Local write flow

1. Generate entity ID and `clientMutationId` locally.
2. Start a SQLite transaction.
3. Validate permissions and domain rules available offline.
4. Apply the local entity, sale, or stock movement change.
5. Insert the mutation into `offline_sync_queue`.
6. Commit and update the UI immediately.
7. Trigger sync when connectivity and a valid session are available.

### Push flow

1. Send pending mutations in dependency order and small batches.
2. Server authenticates user/device and verifies capability.
3. Server deduplicates by device and mutation ID.
4. Server validates `baseVersion` where required.
5. Server applies the mutation in a PostgreSQL transaction.
6. Server increments versions and appends `SyncChangeLog` rows.
7. Client marks accepted entries synced and stores returned versions.
8. Failures use bounded exponential backoff with jitter.

### Pull flow

1. Request changes after the device cursor.
2. Apply one response page inside a SQLite transaction.
3. Preserve unsynced local changes and flag actual conflicts.
4. Advance the local cursor only after the page commits.
5. Acknowledge the cursor to the server.
6. Repeat until `hasMore` is false.

### Conflict policy

| Data type | Policy |
|---|---|
| Product/category/supplier/customer fields | Optimistic concurrency with `baseVersion`; return server snapshot on mismatch |
| Settings and user administration | Server-authoritative; Admin/Manager resolves conflict |
| Sales created offline | Append-only and idempotent; never silently discard a completed sale |
| Stock movements | Append-only and idempotent; never use last-write-wins |
| Batch metadata | Version check; quantity changes only through movements |
| Deletes | Soft-delete tombstone wins unless the server rejects due to financial history |

If multiple devices sell the last unit offline, both completed sales remain business facts. Sync records a stock shortage conflict, applies the configured negative-stock policy, and requires manager reconciliation. Rejecting or deleting one receipt would be worse than surfacing the discrepancy.

### Sync ordering

Recommended mutation priority:

1. Store settings required by validation.
2. Category and supplier creates.
3. Product creates/updates.
4. Customer creates/updates.
5. Batch receipts and stock adjustments.
6. Sales and reversals.
7. Soft deletes.

Dependencies should be represented explicitly in queue records so retries do not rely only on timestamps.

### Authentication while offline

- A user who has logged in successfully on the device may reopen the app offline using an encrypted local session and optional device PIN/biometric check.
- Offline access expires after a configurable maximum, such as 7 days, and immediately ends once the device receives a revocation.
- Sensitive Admin actions require a fresh online token.
- Refresh token rotation happens only online; token material remains in OS secure storage.

## 10. Screen inventory

### Authentication and startup

- Splash/database migration
- Store setup and Admin signup
- Login
- Offline unlock
- Forgot password placeholder
- Session expired
- Initial sync/bootstrap progress

### Shared application shell

- Responsive navigation shell
- Global search/command palette on desktop
- Connectivity and sync status
- Notification center
- Account/profile menu
- Permission-denied state
- Mandatory app/database upgrade state

### Dashboard

- Sales today
- Transactions today
- Low-stock count
- Expiring-soon count
- Recent sales
- Top products
- Expiry alerts
- Sync/conflict warning
- Quick actions: New sale, Scan, Add product, Receive stock

Cashiers see shift/POS-oriented cards and do not see cost or profit metrics.

### Inventory

- Product list/grid
- Search and filter drawer
- Product detail
- Add product
- Edit product
- Archive confirmation
- Stock adjustment
- Receive stock
- Batch list
- Add/edit batch
- Stock movement history
- Low-stock list
- Barcode scanner
- Manual barcode entry
- Existing barcode action sheet
- New barcode product wizard
- Product image capture/selection

### Expiry

- Expiring soon list grouped by urgency
- Expired batch list
- Batch detail
- Change warning threshold
- Mark/dispose stock through an adjustment flow

### POS

- Product search/catalog
- Barcode scan-to-cart
- Cart
- Quantity editor
- Line/order discount
- Customer selector/quick create
- Checkout/payment
- Sale completed
- Printable/shareable receipt
- Sales history
- Sale detail
- Void/refund with permission and reason
- Offline receipt/sync state

### Customers

- Customer list/search
- Customer detail
- Add/edit customer
- Purchase history
- Credit/dues placeholder
- Loyalty placeholder

### Reports

- Reports overview
- Daily sales
- Monthly sales
- Low stock
- Expiring stock
- Top-selling products
- Profit estimate
- Cashier performance
- Date/filter selector
- Export progress/history

### Administration and settings

- User list
- Add/edit user and role
- Disable user confirmation
- Store profile
- Currency/timezone
- Expiry alerts
- Receipt layout/settings
- Tax placeholder/settings
- Theme and accessibility
- Devices and sessions
- Sync diagnostics
- Conflict resolution
- Backup/export
- Audit log
- About/version

### Required states for every data screen

- Skeleton/loading
- Empty with a useful primary action
- Offline but usable
- Sync pending
- Partial/stale data
- Recoverable error with retry
- Permission denied
- Destructive confirmation
- Form validation and unsaved changes

## 11. UI direction

The visual system should feel calm and operational rather than decorative:

- Large touch targets and plain-language labels.
- High contrast, readable numbers, and consistent money/quantity alignment.
- Dashboard cards with restrained color; red is reserved for action-worthy risk.
- Desktop dense mode for tables and keyboard-heavy workflows.
- Mobile bottom tabs for Dashboard, Inventory, Scan/POS, Customers, and More.
- Persistent desktop sidebar with global shortcuts.
- Quick-add flows use progressive disclosure so common fields come first.
- Barcode and POS actions must remain one-handed on mobile.
- Use semantic status colors for healthy, low, expiring, expired, pending sync, and conflict.
- Meet WCAG AA contrast and support font scaling and reduced motion.

## 12. Validation and error contract

### Validation

- Shared Zod schemas validate forms and API payloads.
- Nest validates again at the boundary.
- Domain services enforce rules that schemas cannot: permissions, stock behavior, batch allocation, uniqueness, and state transitions.
- Database constraints are the final safety layer.

### Error envelope

```json
{
  "error": {
    "code": "PRODUCT_BARCODE_EXISTS",
    "message": "A product already uses this barcode.",
    "fields": {
      "barcode": "Already in use"
    },
    "requestId": "uuid",
    "retryable": false
  }
}
```

Use stable codes for client behavior. Do not expose stack traces, Prisma errors, password-reset account existence, or internal constraint names.

## 13. Security baseline

- Argon2id password hashing.
- Short-lived access tokens and rotating, hashed refresh tokens.
- Refresh-token reuse detection revokes the token family.
- Capability guard plus mandatory store scope on every business operation.
- Rate limiting on auth, barcode lookup, exports, and sync.
- Audit logs for user administration, stock adjustment, settings, void, refund, and conflict resolution.
- CSP and context isolation in Electron.
- Secrets stored only in environment/secret management.
- Encrypted transport and encrypted platform secure storage.
- Sanitized filenames and MIME/type/size validation for images.
- Automated dependency, secret, and migration checks in CI.

## 14. Notifications

- Recompute notification candidates after inventory writes, sync pulls, settings changes, and app startup.
- Schedule local expiry notifications for configured warning days.
- Surface low-stock and expiry alerts in the dashboard even when OS notification permission is denied.
- Desktop notifications are issued from Electron main.
- Notification handlers deep-link to product or batch detail.
- Avoid duplicate notifications by storing a local notification key per batch, threshold, and date.
- Document that mobile operating systems may delay background work; dashboard state remains authoritative.

## 15. Reports and calculations

- Daily/monthly sales use completed sales minus reversals/refunds.
- Top-selling products use sale item snapshots and net quantity.
- Profit estimate is net sale revenue less captured unit cost and discounts.
- Low stock compares the maintained product summary against minimum stock.
- Expiry reports query positive-quantity batches only.
- Online reports run in PostgreSQL. Offline reports run against the locally retained sales/stock subset and display the last-sync time.
- Add aggregate tables/materialized views only after query profiling proves they are required.

## 16. Testing strategy

### Required suites

- **Domain unit tests:** money rounding, discounting, permissions, FEFO allocation, expiry windows, receipt numbering.
- **API unit tests:** services, guards, validation, and error mapping.
- **API integration tests:** Nest + real PostgreSQL test database, Prisma migrations, transactions, tenant isolation.
- **Contract tests:** every route response matches the shared schema/OpenAPI contract.
- **Sync tests:** duplicates, reordered delivery, interrupted batches, stale versions, tombstones, multi-device stock conflict.
- **Client repository tests:** migrations, local transactions, queue insertion, and pull application.
- **Component tests:** critical forms, loading/empty/error states, role visibility.
- **End-to-end tests:** signup, product setup, offline sale, reconnect/sync, receipt, stock reduction, and reports.
- **Desktop tests:** IPC authorization, printing/export, SQLite recovery, installer upgrade.
- **Mobile device tests:** camera permission, scan behavior, notifications, airplane-mode restart.

Jest is the default test runner. Use Playwright for Electron/browser end-to-end coverage and the Expo-supported device testing path for mobile smoke tests.

### Release-blocking scenarios

- Replaying the same sale cannot duplicate revenue or stock deduction.
- A crash between local entity write and queue insertion cannot occur because both are one SQLite transaction.
- A user cannot access another store by changing an ID.
- Cashier responses do not include purchase cost or profit fields.
- Database and app upgrades preserve unsynced mutations.
- Pull cursor advances only after local commit.
- Voids/refunds create reversal records rather than editing the original sale.

## 17. Seed data

Seed scripts should be deterministic and idempotent:

- Roles: Admin, Manager, Cashier with capability maps.
- Demo store and AppSettings.
- Admin, Manager, and Cashier demo users in development only.
- Categories such as Grocery, Beverages, Personal Care, and Medicine.
- Suppliers and customers.
- Products covering no batch, expiring batch, low stock, weighted quantity, and barcode cases.
- Completed sales across multiple dates for reports.
- An unresolved stock sync conflict for UI development.

Production seed runs create roles only. Demo credentials must never ship in production.

## 18. API documentation

- Swagger UI: `/api/docs`
- OpenAPI JSON: `/api/docs-json`
- `docs/api.md`: authentication, pagination, filters, error codes, idempotency, examples.
- `docs/offline-sync.md`: queue format, cursor lifecycle, dependency rules, conflict matrix, recovery.
- Postman/Bruno collection generated from OpenAPI.
- Architecture decision records for SQLite abstraction, stock ledger, batch allocation, and conflict policy.

## 19. Delivery phases

Estimates assume a small experienced team and two-week iterations. A single developer should treat them as ordering guidance, not calendar promises.

### Phase 0 - Product and engineering foundation

- Confirm workflows, currency/rounding, units, receipt rules, and permission matrix.
- Create monorepo, shared configs, CI, Docker development stack, Prisma baseline, and API error contract.
- Build mobile and Electron shells plus the shared theme/component foundation.
- Write architecture decision records and threat model.

**Exit:** all apps boot, CI is green, migrations and seed run, theme works on mobile and desktop.

### Phase 1 - Auth, tenancy, users, and devices

- Signup creates store and first Admin.
- Login, refresh rotation, logout, offline unlock, and role/capability guards.
- User administration and device registration/revocation.
- Audit logging foundation.

**Exit:** role boundaries and tenant isolation have integration tests.

### Phase 2 - Local database and sync foundation

- SQLite schema/migrations and repository interfaces.
- Durable queue, bootstrap, push/pull cursor, retry/backoff, tombstones.
- Connectivity/sync UI and diagnostics.
- Crash and duplicate-delivery tests.

**Exit:** a sample entity can be created offline on one device and safely appear on another.

### Phase 3 - Inventory core

- Categories, suppliers, products, batches, receive stock, adjustments, search/filter.
- Immutable stock ledger and cached quantity maintenance.
- Images and all loading/empty/error states.

**Exit:** inventory operates fully offline and reconciles across devices.

### Phase 4 - Barcode and expiry

- Camera scanning, manual entry, existing/new barcode branches.
- FEFO batch presentation, expiry dashboard, warning settings, and local notifications.
- Low-stock workflows.

**Exit:** barcode-to-detail/new-product paths and expiry notifications pass device tests.

### Phase 5 - POS and receipts

- Shared cart, discounts, tax placeholder, customer selection, payment, receipt numbering.
- Atomic offline sale commit, batch allocation, stock deduction, receipt print/share.
- Sales history, void/refund permissions, and concurrency conflict handling.

**Exit:** the complete offline sale -> reconnect -> idempotent sync -> report path passes end-to-end tests.

### Phase 6 - Customers

- Customer CRUD, purchase history, search, POS quick create.
- Credit and loyalty read-only placeholders with explicit future ledger design.

**Exit:** customer history matches sales and respects soft deletion.

### Phase 7 - Reports, settings, and export

- Dashboard KPIs, daily/monthly sales, low stock, expiry, top products, profit estimate.
- Store, currency, expiry, receipt, theme, device, and export settings.
- CSV/JSON export and audit log UI.

**Exit:** report totals reconcile against seeded transaction fixtures.

### Phase 8 - Desktop production work

- Keyboard shortcuts, dense tables, scanner input support, receipt printing, file export.
- Secure IPC review, database backup/recovery, signed installers, and updater strategy.
- Cross-platform parity audit.

**Exit:** clean install, upgrade, offline restart, print, export, and recovery tests pass on supported desktop OSes.

### Phase 9 - Hardening and beta

- Performance profiling with realistic catalogs and sales history.
- Accessibility, localization readiness, security review, observability, support diagnostics.
- Backup/restore drill, migration rollback plan, staged beta, and defect burn-down.

**Exit:** no open critical/high defects; release checklist and operational runbook are complete.

### Phase 10 - Production release

- Store submissions and signed desktop releases.
- Production infrastructure, backups, alerting, privacy/terms, support process.
- Gradual rollout with monitored sync, auth, crash, and sale error rates.

**Exit:** v1 is deployed with rollback capability and verified backup restoration.

## 20. Milestones

- **Foundation milestone:** phases 0-2.
- **Inventory MVP:** phases 0-4.
- **Sellable shop MVP:** phases 0-5.
- **Feature-complete beta:** phases 0-8.
- **Production v1:** phases 0-10.

Do not call the product production-ready at the inventory MVP. The minimum production bar includes tested migrations, token rotation, idempotent sales, conflict visibility, backups, audit logs, and upgrade recovery.

## 21. Definition of done

A feature is done only when:

- Domain behavior and role permissions are defined.
- API and local database paths both work.
- Offline mutation and resync behavior are tested.
- Loading, empty, stale, offline, error, and permission states exist.
- Analytics/audit events are added where financially or administratively relevant.
- OpenAPI and user-facing text are updated.
- Unit/integration tests pass and no migration loses queued work.
- Mobile and desktop keyboard/touch behavior is reviewed.

## 22. Decisions to lock before implementation

These are product decisions, not blockers to the architecture:

1. Supported countries, currencies, tax behavior, and money rounding.
2. Whether weighted quantities and multiple units are required in v1.
3. Receipt printer types and desktop/mobile printing expectations.
4. Whether negative stock is blocked, permitted, or manager-approved.
5. Offline login duration and whether cashier device PINs are required.
6. Refund model: full only in MVP or partial line-level refunds.
7. Data retention on devices and local database encryption requirements.
8. Exact supported Windows, macOS, Android, and iOS versions.
9. Single-store v1 only or users switching among multiple stores.
10. Backup destination and regulatory/privacy requirements.

## 23. Recommended first implementation slice

After this plan is approved, build a thin vertical slice:

1. Signup/login and store creation.
2. One product and one batch created offline.
3. Queue, push, pull, and second-device replication.
4. One offline cash sale with an idempotent stock movement.
5. Reconnect, sync, and display the same sale in daily reporting.

This slice attacks the riskiest part of Inventory OS early: local transactions, stock integrity, authentication, and multi-device synchronization.
