# Inventory OS

Inventory OS currently includes the Phase 1 authentication foundation, the Phase 2 inventory/catalog API, the Phase 3 Expo application, the Phase 4 offline synchronization layer, the Phase 5 barcode workflow, the Phase 6 POS cashier workflow, the Phase 7 customer management module, the Phase 8 reports and analytics dashboard, the Phase 9 settings module, the Phase 10 expiry notification system, the Phase 11 Electron desktop app, and production-grade multi-store tenant isolation.

## Included

- NestJS 11 API under `apps/api`
- PostgreSQL 17 development container
- Prisma 7 schema, migration workflow, and seed
- Store-scoped user model
- Store code, QR invite metadata, revocable invite codes, and approval-only staff onboarding
- `ADMIN`, `MANAGER`, and `CASHIER` roles
- Role-to-permission matrix with optional per-user permission overrides
- Device sessions with trusted/revoked state and Admin-managed device pairing
- Store-scoped audit logs for sensitive actions
- Signup and login
- Short-lived JWT access tokens
- Rotating, hashed refresh tokens with reuse protection
- JWT and role guards
- Admin-only user listing
- Store-scoped categories and suppliers
- Product CRUD with SKU/barcode uniqueness
- Product batches with optional expiry dates
- Transactional stock receipts and adjustments
- Immutable stock movement ledger
- Low-stock and expiring-batch queries
- Cashier-safe inventory responses without purchase costs
- Environment validation and consistent HTTP errors
- Jest unit and PostgreSQL-backed API tests
- Expo 56 application for iOS, Android, and web
- Responsive login, dashboard, inventory list, product form, and product detail screens
- Secure native token storage with web storage fallback
- Automatic access-token refresh
- Role-aware product actions and cost visibility
- Loading, empty, refresh, and API error states
- Persistent Expo SQLite inventory cache
- Device-side product mutation queue
- NetInfo connection monitoring and API reachability checks
- Automatic replay when the API becomes reachable
- Optimistic product creation and editing while offline
- Product `serverVersion` checks with basic conflict resolution
- Expo Camera barcode scanning on iOS, Android, and supported browsers
- Exact online/offline barcode lookup with manual entry fallback
- Unknown-barcode routing into a prefilled add-product form
- POS cashier screen with search, barcode add-to-cart, cart quantity controls, discount placeholder, checkout, and receipt screen
- Completed sales reduce stock through the same batch-level stock movement ledger
- Offline sales are saved locally, reduce cached stock immediately, and sync when the API returns
- Customer profiles with phone, address, notes, purchase history, and credit/dues placeholder
- Customer create/edit works offline and syncs through the same queue
- POS sales can be attached to a customer for receipt history
- Admin/Manager reports dashboard with date filters
- Daily and monthly sales reports
- Low-stock, expiring soon, and top-selling product reports
- Profit estimate using sale value and product purchase cost
- Authenticated CSV export for report data
- Store settings for app display name, store name, currency, expiry alert days, receipt title/footer text, theme mode, receipt printer placeholder, auto-print, and auto-save PDF
- Admin-only settings updates
- Offline settings cache for receipts and store preferences
- Admin-only JSON backup/export for store data
- Local expiry notifications using the configured warning-day window
- Dashboard expiry alert cards and an expiring-soon list
- Admin/Manager checked-dismissal workflow for handled expiry alerts
- Offline expiry alert dismissals that replay to the API after reconnect
- Electron desktop shell for Windows using the shared Expo web UI
- Desktop login, dashboard, inventory, POS, reports, settings, users, and customer workflows
- USB barcode scanner support through keyboard-wedge barcode input
- Receipt print/PDF/image actions through the Electron desktop bridge
- Windows packaging scripts for unpacked, portable, and NSIS installer builds

## Prerequisites

- Node.js 24 or newer
- npm 11 or newer
- Docker Desktop with Docker Compose

## Setup

From the repository root:

```powershell
npm install
Copy-Item apps/api/.env.example apps/api/.env
docker compose up -d postgres
npm run db:deploy
npm run db:seed
npm run dev
```

The API runs at `http://localhost:3000/api/v1` in development.

In a second terminal, start the Expo application:

```powershell
Copy-Item apps/mobile/.env.example apps/mobile/.env
npm run mobile:start
```

Press `w` for the web application, `a` for an Android emulator, or scan the Expo Go QR code for a physical device.

For web and iOS Simulator in development, the default API URL is `http://localhost:3000/api/v1`. Android Emulator uses `http://10.0.2.2:3000/api/v1`. For a physical phone, set your computer's LAN address in `apps/mobile/.env`:

```dotenv
EXPO_PUBLIC_API_URL=http://192.168.1.20:3000/api/v1
EXPO_PUBLIC_CURRENCY=USD
```

The phone and development computer must be on the same network, and the API port must be allowed through the local firewall.

## Deployment and data architecture

Inventory OS production mode is a cloud API plus installable client apps:

- **NestJS API** runs 24/7 on Railway, Render, a VPS, or another cloud/server host.
- **PostgreSQL** is the main source of truth and runs as a managed cloud database or on the same secured server as the API.
- **Electron Windows app** is a client only. It does not include PostgreSQL, Docker, Node.js, or the backend.
- **Expo mobile app** is a client only and connects to the same production API URL.
- **SQLite/local desktop storage** is an offline cache only. It stores cached products, categories, suppliers, customers, sales, settings, expiry data, and pending sync queue rows by `store_id`.

If a phone or PC is reset, only data that reached PostgreSQL can be restored. Pending offline queue items live only on that device until sync succeeds.

Shopkeepers should install only the Windows `.exe` or mobile app. They should not run PostgreSQL, Docker, Node.js, migrations, or backend commands on shop devices.

Development uses localhost by default. Production must use an online HTTPS API URL such as:

```text
https://api.your-business.com/api/v1
```

First login requires a working internet connection because the device needs a valid server session and initial cloud snapshot. After the first successful login, the app can open offline, use SQLite cache, queue changes, and sync later when the API is reachable.

The desktop app reads its API URL at runtime from this precedence order:

1. Command line: `Inventory OS.exe --api-url=https://api.example.com/api/v1`
2. Environment variable: `INVENTORY_OS_API_URL=https://api.example.com/api/v1`
3. Desktop config file: `%APPDATA%\Inventory OS\config.json`
4. Development fallback only when unpackaged/dev: `http://localhost:3000/api/v1`

The desktop config file is created automatically and can also be opened from the Login screen:

```json
{
  "apiBaseUrl": "https://api.example.com/api/v1",
  "mode": "cloud",
  "localOnlyMode": "placeholder-not-implemented"
}
```

Mobile/web production builds use `EXPO_PUBLIC_API_URL` at build time. For local web export:

```powershell
$env:EXPO_PUBLIC_API_URL="https://api.example.com/api/v1"
npm run mobile:export:prod
```

For EAS cloud mobile builds, set `EXPO_PUBLIC_API_URL` in the matching EAS environment instead of relying on a local `.env` file.

The API exposes a public health endpoint at:

```text
GET https://api.example.com/api/v1/health
```

Desktop and mobile clients call this endpoint before login. If the API is unreachable and no local session exists, the app shows `Server connection required for first login.` If the device has a previous session and cache, the app can continue in offline mode.

Local-only mode is intentionally a placeholder. The current production architecture is cloud/server API plus local SQLite cache.

## Desktop app

The desktop app lives in `apps/desktop` and reuses the Expo web build. In development it can use the local API. In production it should point at an online Inventory OS API through the desktop config file, command line, or `INVENTORY_OS_API_URL`.

For desktop development, run the Expo web dev server and Electron shell in separate terminals:

```powershell
npm run mobile:web
npm run desktop:dev
```

For a production-style local desktop launch:

```powershell
npm run desktop:build
npm run desktop:start
```

For Windows packaging:

```powershell
npm run desktop:pack:win
```

This creates an unpacked Windows app under `apps/desktop/release/win-unpacked`. To build distributable Windows artifacts, including an NSIS installer and portable executable, run:

```powershell
npm run desktop:dist:win
```

The packaged desktop app serves the exported web UI through a private `inventory-os://` Electron protocol with cross-origin headers required by the Expo SQLite web runtime. It opens `inventory-os://app/`, allowing Expo Router to redirect to Login when signed out and Dashboard when a stored session exists.

To test the Windows app after packaging in development:

1. Start PostgreSQL and the API: `docker compose up -d postgres`, `npm run db:deploy`, then `npm run dev`.
2. Build the desktop package: `npm run desktop:dist:win`.
3. Open `apps/desktop/release/win-unpacked/Inventory OS.exe` or install `apps/desktop/release/Inventory OS Setup 1.0.0.exe`.
4. Sign in, then verify the window opens to Login when logged out and Dashboard after a stored login.

To install on another laptop:

1. Deploy the NestJS API and PostgreSQL online.
2. Install `apps/desktop/release/Inventory OS Setup 1.0.0.exe` or copy the portable `Inventory OS 1.0.0.exe`.
3. Open the app.
4. On Login, set the API server to your online backend, for example `https://api.your-business.com/api/v1`.
5. Sign in once while online. After that, the app can open offline with local SQLite cache.

If the backend is down:

- The app still opens.
- A previously signed-in device can use cached SQLite data and queue offline inventory/customer/POS changes.
- A device with no previous local session shows: `Server connection required for first login.`
- Sync resumes when the API health check succeeds.
- If the desktop app is closed while local changes are pending or failed, Electron shows a warning before quitting.

Receipt files are saved to the current Windows user's `Documents\Inventory OS\receipts\<store-name-or-store-id>` folder.

## Mobile app production builds

The mobile app is a client. It must be built with the public API URL for the deployed backend.

For Android APK testing with Expo Application Services:

```powershell
npx eas login
npx eas build:configure
npx eas env:create --name EXPO_PUBLIC_API_URL --value https://api.your-business.com/api/v1 --environment preview --visibility plaintext
npm run mobile:android:apk
```

The `preview` EAS profile creates an installable APK for internal testing. For Play Store style release builds, use the production Android App Bundle profile:

```powershell
npx eas env:create --name EXPO_PUBLIC_API_URL --value https://api.your-business.com/api/v1 --environment production --visibility plaintext
npm run mobile:android:aab
```

`EXPO_PUBLIC_API_URL` is embedded in the mobile JavaScript bundle and is visible to the app, so it must be a public API URL, not a secret. Manage EAS build variables in the Expo dashboard or with `eas env:create`. The `preview` and `production` profiles in `eas.json` are bound to matching EAS environments.

For development testing with Expo Go:

```powershell
$env:EXPO_PUBLIC_API_URL="http://192.168.1.20:3000/api/v1"
npm run mobile:start
```

Scan the Expo QR code with a phone on the same network as the API. Use `http://10.0.2.2:3000/api/v1` for Android Emulator, and `http://localhost:3000/api/v1` for web or iOS Simulator development.

The production Android app cannot switch API servers at runtime today; rebuild it when the production API URL changes. The desktop app supports runtime API URL configuration from the Login screen.

## Real shop install guide

1. Install the Windows app or mobile app.
2. Open the app and enter the API server URL when prompted, for example `https://api.inventory-os.com/api/v1`.
3. Sign in once while online so the app can download the store snapshot from PostgreSQL.
4. Use the app normally. If internet drops, products, customers, settings, expiry alerts, and POS sales continue from local SQLite cache.
5. When internet returns, use **Sync Now** from Dashboard or Settings, or let automatic sync upload queued work.
6. Do not reset the device while changes are pending. Only synced cloud data is safely backed up.

## Offline mode

After the first successful sign-in and inventory load, product, customer, sale, category, supplier, expiry, settings, and recent movement data are available from the device database without the API.

- Product creates and edits are written to SQLite first.
- Customer creates and edits are written to SQLite first.
- POS sales are written to SQLite first with an `offlineId` idempotency key.
- Pending changes display immediately and are marked `Pending sync`.
- NetInfo tracks device connectivity, while a health probe confirms that the Inventory OS API is reachable.
- The queue is replayed in creation order when connectivity returns. Failed jobs show their last error, can be retried manually, and remain visible until resolved.
- Multiple offline edits to the same product or customer are collapsed into one queued mutation.
- Locally created product and customer IDs are mapped to server IDs after upload, so existing detail routes and queued sales remain valid.
- The header status chip and Dashboard/Settings sync panel show `Synced`, `Pending sync`, `Sync failed`, `Offline`, failed queue items, and the last synced time.
- Dashboard and Settings include **Sync Now**, which retries pending work and downloads the latest cloud snapshot from PostgreSQL through the API.
- Logout warns before clearing the local session when pending or failed queue items exist.
- Settings are cached locally after sync or after opening the Settings screen. Admin settings updates and full backup export require the API.
- Expiry dashboard alerts and local notification scheduling use cached SQLite product/batch data and the cached expiry warning-day setting.
- Checked expiry alerts are hidden locally immediately; pending dismissals are replayed to the API when connectivity returns.

On login or manual sync, Inventory OS restores the latest cloud copy for the current store: products, categories, suppliers, customers, sales, settings, expiring batches, and recent movements. Authentication still requires one previous successful login so a valid session exists in secure storage. Offline data is isolated by store ID on the device.

Important warning shown in the app: `Only synced data is safely backed up. Pending offline changes can be lost if this device is reset.`

Expo SQLite is used on iOS, Android, and web. The project includes WebAssembly bundling and cross-origin isolation headers required by Expo SQLite web support.

## Barcode scanning

Open Inventory and choose **Scan barcode**. Inventory OS requests camera access only when the scanner is used.

- A recognized barcode opens the matching product.
- An unknown barcode opens the add-product form with the barcode prefilled for Admin and Manager users.
- Cashiers can open existing products but cannot create unknown products.
- Manual barcode entry remains available on mobile and desktop.
- Cached products, including pending offline products, can be found without an API connection.
- On desktop, USB barcode scanners that behave like keyboards can scan directly on the POS screen or Inventory scanner screen. Inventory OS captures fast barcode input followed by Enter and routes it through the same barcode lookup flow.

The native camera permission text and barcode-scanner capability are configured through the `expo-camera` config plugin. Camera hardware requires a physical device or a browser with an available camera; manual entry works in simulators and desktop environments.

## POS cashier workflow

Open **POS** from the side navigation. Products can be added by search result or by typing/scanning a barcode into the barcode add-to-cart field.

- Cart quantities are capped by available cached stock.
- A saved customer can be attached to the sale, or the sale can remain a walk-in receipt.
- Complete sale creates a receipt and reduces product stock.
- The backend consumes stock from positive batches and records `SALE` stock movements.
- Offline checkout creates a local receipt marked `Pending sync`.
- Offline sale sync uses the local sale ID as `offlineId`, making replay idempotent if the app retries after reconnect. Replaying the same sale returns the existing server sale and does not reduce stock twice.
- Receipt screens work from local SQLite cache first, then refresh from the API when reachable.
- Receipt headers and footers use the cached store settings when available.
- On Electron desktop, **Print Bill** sends the receipt to the Windows print API. If a receipt printer name is configured in Settings, Electron attempts silent printing to that device; otherwise the system print dialog is used.
- **Save PDF** and **Save image** save receipt files locally on desktop under `Documents/Inventory OS/receipts/<store-name-or-store-id>/`. On mobile/web fallback, use **Print Bill** and the platform print/share flow, such as browser "Save as PDF".

## Customer workflow

Open **Customers** from the side navigation.

- Customer list supports search by name, phone, address, or notes.
- Customer detail shows profile fields, credit/dues placeholder, and recent purchase history.
- Add/edit customer forms support offline use. Pending profiles are visibly marked until sync succeeds.
- Receipts attached to a customer appear in purchase history after checkout or after offline sync.

## Reports workflow

Open **Reports** from the side navigation as an Admin or Manager.

- The summary cards show net sales, estimated profit, low-stock count, and expiring batch count.
- Date filters use `YYYY-MM-DD` values and apply to sales/profit/top-product reports.
- Daily and monthly sales reports show sales count, revenue, average sale, and estimated profit.
- Low-stock and expiring reports use current inventory state.
- CSV export uses the selected report type and current date filters. On web, the browser downloads the CSV; on native targets, the generated CSV preview is shown for follow-up sharing or platform-specific saving.

## Settings workflow

Open **Settings** from the side navigation.

- All signed-in roles can read cached store settings.
- Admins can update app/software display name, store name, currency, expiry alert warning days, receipt title, receipt footer text, theme mode, auto-print, auto-save PDF, and receipt printer placeholder.
- Managers and Cashiers see the settings screen in read-only mode.
- The selected currency is applied by the mobile formatter after settings load.
- The selected app display name is shown in the dashboard/sidebar and applied to the Electron window title after settings load.
- Expiry alert warning days controls both the dashboard alert window and local notification schedule.
- Settings are cached in SQLite so receipts and preferences remain available offline.
- Admins can export products CSV, sales CSV, customers CSV, and a full JSON backup containing store data, catalog data, customers, sales, stock movements, and settings. Password hashes and refresh tokens are excluded.
- Backup/export requires an online API connection so the file contains the authoritative server copy.
- On Electron desktop, backup files are saved under `Documents/Inventory OS/backups/<store-name-or-store-id>/`. On web, the browser downloads the file.

## User management workflow

Open **Users** from the side navigation as an Admin.

- Admins can search/filter staff by name, email, role, and status.
- Admins can create Admin, Manager, or Cashier profiles with a temporary password.
- Admins can edit name, email, role, and status.
- Disabling a user revokes active refresh tokens and keeps historical sale/user references intact.
- The API blocks self-disable/self-demotion and prevents removing the last active Admin.
- Reset password is intentionally a placeholder until email/SMS delivery is configured.

## Staff onboarding and device management workflow

Open **Store Invites** from the side navigation as an Admin to view the store code and create revocable invite codes. A cashier can install the app, choose **Join an existing store**, enter the code or QR-provided value, and submit a request. The cashier stays on **Pending Approval** and receives no store data until an Admin approves the request.

Open **Requests** to approve or reject pending staff. Approval chooses the role and optional temporary password. Open **Devices** to review active devices, revoke access, mark devices trusted/untrusted, and approve pairing requests from new PCs or phones. The Dashboard shows an **Admin approvals** alert when staff or device requests are waiting.

Open **Permissions** to review the effective role permission matrix. Current overrides are stored per user and enforced by the API; the screen is read-only for the matrix so Admins can verify what each role can do.

Open **Audit Logs** to review store-scoped security and operational events.

## Expiry notifications workflow

Inventory OS schedules expiry reminders locally from cached SQLite data, so alerts still work when the shop device is offline.

- The notification window comes from Settings > Expiry alert warning days.
- The dashboard shows open expiry alerts, expired/urgent counts, and an expiring-soon list.
- Admins and Managers can mark a batch as `Checked` after physically reviewing it.
- Checked batches are dismissed locally, their individual scheduled notification is cancelled, and the summary schedule is refreshed.
- When the API is reachable, checked dismissals are stored server-side and excluded from future expiring-batch responses.

## Conflict handling

Every product has an integer `serverVersion`. Updates may include `baseServerVersion`:

```json
{
  "salePrice": 8.25,
  "baseServerVersion": 3
}
```

The server increments the version on every product or customer update. A stale product version returns HTTP `409` with code `PRODUCT_SYNC_CONFLICT`; a stale customer version returns `CUSTOMER_SYNC_CONFLICT`. Both include current version metadata.

During queued synchronization:

- A client edit newer than the current server timestamp retries once using the latest server version.
- Otherwise the server copy is retained and the queue item is marked as a visible conflict.
- Validation and uniqueness failures are also retained as conflicts instead of being silently discarded.
- Editing a conflicted product or customer creates a fresh retry from the current server version.

The checked-in development `.env.example` matches `docker-compose.yml`. Replace both JWT secrets before using the service outside local development.

## Seed administrator

The default development seed creates two isolated stores:

```text
Store: Pet Store
Email: admin@inventory-os.local
Password: ChangeMe123!
Role: ADMIN

Store: Electronics Store
Email: electronics-admin@inventory-os.local
Password: ChangeMe123!
Role: ADMIN
```

Override these values in `apps/api/.env` before running `npm run db:seed`:

```dotenv
SEED_STORE_NAME=My Store
SEED_ADMIN_NAME=Store Administrator
SEED_ADMIN_EMAIL=admin@example.com
SEED_ADMIN_PASSWORD=use-a-strong-development-password
SEED_ELECTRONICS_ADMIN_EMAIL=electronics-admin@example.com
```

The seed is idempotent. Running it again updates the store owners, store settings, catalog records, and demo customer records instead of creating duplicates. Pet Store and Electronics Store each receive independent categories, suppliers, products, batches, stock movements, customers, and settings.

## Multi-store tenant isolation

Each signup creates a Store workspace and the first user becomes that store's Admin/Owner. Login returns the user's store context, and JWT access tokens include `userId`, `role`, and `storeId`. The API never accepts `storeId` from request bodies for business data; controllers pass the authenticated `storeId` from the JWT/session into every service.

Tenant-scoped tables include users, categories, suppliers, products, batches, customers, sales, sale items, stock movements, settings, expiry dismissals, and local offline sync queues. Store A users cannot fetch, update, report on, or print receipts for Store B records because queries and mutations are filtered by the authenticated store.

If a user logs into another store on the same device, SQLite caches remain separated by `store_id`, pending queues sync only for the active store, and logout resets the active sync runtime so old-store changes cannot be sent with a new-store token.

## SaaS authentication and access controls

Inventory OS treats every shop as a store account. A new shopkeeper uses Signup, enters store name, business type, owner name, email or phone, and password. The API creates the store, assigns the first user as Admin/Owner, generates a unique store code, stores QR invite metadata, creates the first trusted device session, and returns a session containing store context and effective permissions.

Staff access is approval-based:

- Admin-created staff accounts receive credentials directly from the Admin.
- Invite/store codes and QR codes create `PendingStaffRequest` rows only. They never grant data access by themselves.
- Admins approve a request as Cashier, Manager, or Admin, or reject it.
- Device pairing codes create `DevicePairingRequest` rows. Admin approval assigns the device to a user and issues a device-bound session when the device polls again.

Device sessions are tracked per user and store with device name, device type, `isTrusted`, `lastSeenAt`, and optional `revokedAt`. Revoked devices lose refresh-token access and access tokens with that device session are rejected by the JWT strategy. Stores can also require trusted devices for non-admin logins.

Permissions are enforced server-side with the `@Permissions()` decorator:

- Admin: full access.
- Manager: inventory, POS, customers, reports, receipts, expiry actions, and cost/profit visibility.
- Cashier: POS, customer basics, limited inventory view, and receipt printing.
- Optional per-user permission overrides can add or remove specific permissions.

Audit logs are store-scoped and track sensitive actions including login, logout, product changes, sale completion, user creation/disable, role changes, staff approvals, device approval/revocation, settings changes, and backup export.

## API routes

| Method | Route | Authentication | Purpose |
|---|---|---|---|
| GET | `/api/v1/health` | Public | Basic process health |
| POST | `/api/v1/auth/signup` | Public | Create a store and first Admin |
| POST | `/api/v1/auth/login` | Public | Authenticate and issue token pair |
| POST | `/api/v1/auth/refresh` | Refresh token body | Rotate token pair |
| POST | `/api/v1/auth/logout` | Refresh token body | Revoke one refresh token |
| POST | `/api/v1/auth/logout-all` | Bearer access token | Revoke all user refresh tokens |
| GET | `/api/v1/auth/me` | Bearer access token | Return current user |
| GET | `/api/v1/users` | Admin bearer token | Search/filter users in the Admin's store |
| POST | `/api/v1/users` | Admin bearer token | Create a user profile |
| GET/PATCH/DELETE | `/api/v1/users/:id` | Admin bearer token | Read, edit, or disable a user |
| POST | `/api/v1/users/:id/reset-password` | Admin bearer token | Password reset placeholder |
| GET | `/api/v1/store/profile` | Admin bearer token | Store code, QR metadata, and invite policy |
| GET/POST | `/api/v1/store/invites` | Admin bearer token | List or create expiring/revocable join codes |
| POST | `/api/v1/store/invites/:id/revoke` | Admin bearer token | Revoke an invite code |
| POST | `/api/v1/store/join-requests` | Public | Submit a staff join request using store/invite code |
| GET | `/api/v1/store/join-requests/:id` | Public | Poll join request status without store data |
| GET | `/api/v1/staff-requests` | Admin bearer token | List pending/decided staff requests |
| POST | `/api/v1/staff-requests/:id/approve` | Admin bearer token | Approve staff and create the user account |
| POST | `/api/v1/staff-requests/:id/reject` | Admin bearer token | Reject a join request |
| POST | `/api/v1/device-pairings` | Public | Start device pairing and receive a code |
| GET | `/api/v1/device-pairings/:code` | Public | Poll pairing status; approved devices receive a session once |
| GET/PATCH | `/api/v1/devices` and `/api/v1/devices/:id` | Admin bearer token | List devices or mark trusted/untrusted |
| POST | `/api/v1/devices/:id/revoke` | Admin bearer token | Revoke a device session |
| GET | `/api/v1/devices/pairing-requests` | Admin bearer token | List pending/decided device pairing requests |
| POST | `/api/v1/devices/pairing-requests/:id/approve` | Admin bearer token | Approve and assign a pairing request |
| POST | `/api/v1/devices/pairing-requests/:id/reject` | Admin bearer token | Reject a pairing request |
| GET | `/api/v1/audit-logs` | Admin bearer token | Store-scoped audit log |

### Catalog and inventory routes

`ADMIN` and `MANAGER` can mutate inventory. `CASHIER` can read products, categories, suppliers, and batches, but purchase cost fields are omitted. Stock movement history is limited to Admin and Manager.

| Method | Route | Purpose |
|---|---|---|
| GET/POST | `/api/v1/categories` | List or create categories |
| GET/PATCH/DELETE | `/api/v1/categories/:id` | Read, edit, or soft-delete a category |
| GET/POST | `/api/v1/suppliers` | List or create suppliers |
| GET/PATCH/DELETE | `/api/v1/suppliers/:id` | Read, edit, or soft-delete a supplier |
| GET/POST | `/api/v1/products` | Search/list or create products |
| GET/PATCH/DELETE | `/api/v1/products/:id` | Read, edit, or archive a product |
| GET | `/api/v1/products/barcode/:barcode` | Exact barcode lookup |
| GET | `/api/v1/products/low-stock` | Products at or below minimum stock |
| GET | `/api/v1/products/expiring?days=30` | Positive-stock batches expiring within a window |
| GET/POST | `/api/v1/products/:productId/batches` | List batches or receive stock |
| GET/PATCH/DELETE | `/api/v1/batches/:id` | Read, edit, or soft-delete an empty batch |
| POST | `/api/v1/batches/:id/expiry-alert/dismiss` | Admin/Manager checked-dismissal for an expiry alert |
| POST | `/api/v1/inventory/adjustments` | Apply a signed quantity adjustment |
| GET | `/api/v1/inventory/movements` | Paginated stock ledger |
| GET | `/api/v1/customers` | List customers with search and pagination |
| GET | `/api/v1/customers/:id` | Fetch customer profile and recent purchase history |
| POST | `/api/v1/customers` | Create a customer profile |
| PATCH | `/api/v1/customers/:id` | Update a customer profile |
| POST | `/api/v1/sales` | Complete a sale and reduce stock |
| GET | `/api/v1/sales/:id` | Fetch receipt details |
| POST | `/api/v1/sales/:id/receipt/printed` | Record an audited receipt print event |
| POST | `/api/v1/sales/:id/receipt/exported` | Record an audited receipt PDF/image export event |
| GET | `/api/v1/reports/summary` | Sales/profit summary with stock alert counts |
| GET | `/api/v1/reports/daily-sales` | Daily sales, revenue, cost, and profit estimate |
| GET | `/api/v1/reports/monthly-sales` | Monthly sales, revenue, cost, and profit estimate |
| GET | `/api/v1/reports/low-stock` | Low-stock report rows |
| GET | `/api/v1/reports/expiring?days=30` | Expiring soon report rows |
| GET | `/api/v1/reports/top-products` | Top selling products with revenue and profit estimate |
| GET | `/api/v1/reports/export?type=summary` | Authenticated CSV export |
| GET | `/api/v1/settings` | Read store settings |
| PATCH | `/api/v1/settings` | Admin-only settings update |
| GET | `/api/v1/settings/export` | Admin-only JSON backup/export |

Product list filters include `query`, `categoryId`, `supplierId`, `lowStock`, `includeArchived`, `limit`, and `offset`. Customer list filters include `query`, `limit`, and `offset`. Movement filters include `productId`, `batchId`, `type`, `from`, `to`, `limit`, and `offset`. Report filters include `from`, `to`, `days`, and `limit`; CSV `type` can be `summary`, `daily-sales`, `monthly-sales`, `low-stock`, `expiring`, or `top-products`.

### Signup example

```powershell
$body = @{
  storeName = "Corner Store"
  businessType = "Grocery"
  name = "Store Owner"
  email = "owner@example.com"
  password = "StrongPassword123!"
} | ConvertTo-Json

Invoke-RestMethod `
  -Method Post `
  -Uri http://localhost:3000/api/v1/auth/signup `
  -ContentType "application/json" `
  -Body $body
```

### Login example

```powershell
$body = @{
  email = "admin@inventory-os.local"
  password = "ChangeMe123!"
} | ConvertTo-Json

$session = Invoke-RestMethod `
  -Method Post `
  -Uri http://localhost:3000/api/v1/auth/login `
  -ContentType "application/json" `
  -Body $body

$accessToken = $session.tokens.accessToken
```

### Protected route example

```powershell
Invoke-RestMethod `
  -Method Get `
  -Uri http://localhost:3000/api/v1/users `
  -Headers @{ Authorization = "Bearer $accessToken" }
```

### Receive expiring stock

```powershell
$body = @{
  batchNumber = "LOT-2026-001"
  supplierId = "<supplier-uuid>"
  expiryDate = "2026-12-31"
  quantity = 24
  purchasePrice = 4.25
} | ConvertTo-Json

Invoke-RestMethod `
  -Method Post `
  -Uri "http://localhost:3000/api/v1/products/<product-uuid>/batches" `
  -Headers @{ Authorization = "Bearer $accessToken" } `
  -ContentType "application/json" `
  -Body $body
```

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Start Nest in watch mode |
| `npm run build` | Generate Prisma Client and compile |
| `npm test` | Run Jest tests |
| `npm run test:cov` | Run tests with coverage |
| `npm run mobile:start` | Start Expo development tools |
| `npm run mobile:web` | Start the Expo web application |
| `npm run mobile:typecheck` | Type-check the Expo application |
| `npm run lint` | Lint the Expo application from the repository root |
| `npm run lint --workspace @inventory-os/mobile` | Lint the Expo application |
| `npm run mobile:export` | Build the static web export |
| `npm run mobile:export:prod` | Production mobile/web export; set `EXPO_PUBLIC_API_URL` first |
| `npm run mobile:android:apk` | Build an internal Android APK with EAS using the `preview` profile |
| `npm run mobile:android:aab` | Build a production Android App Bundle with EAS |
| `npm run desktop:dev` | Start Electron against the Expo web dev server |
| `npm run desktop:build` | Export the shared web UI and verify it for desktop |
| `npm run desktop:start` | Start Electron from the local exported web build |
| `npm run desktop:pack:win` | Build an unpacked Windows desktop app |
| `npm run desktop:dist:win` | Build Windows installer and portable desktop artifacts |
| `npm run desktop:dist:win:prod` | Production Windows artifacts using runtime API configuration |
| `npm run desktop:local-only` | Placeholder that explains local-only mode is not implemented |
| `npm run db:generate` | Generate Prisma Client |
| `npm run db:migrate -- --name <name>` | Create and apply a development migration |
| `npm run db:deploy` | Apply existing migrations in deployment |
| `npm run db:seed` | Seed the development stores and Admin users |
| `npm run db:studio` | Open Prisma Studio |

## Authentication design

- Passwords are hashed with Argon2id.
- Access and refresh tokens use different secrets.
- Only hashed refresh tokens are stored.
- Refresh tokens rotate on use.
- A reused or invalidated refresh token revokes its token family.
- Public signup cannot choose a role; it always creates the first Admin.
- JWT validation reloads the user and store so disabled accounts or inactive stores lose access.
- JWT `storeId` is checked against the persisted user record on every authenticated request.
- User responses never include password hashes.

Send refresh tokens in this body:

```json
{
  "refreshToken": "<token>"
}
```

Clients should keep token material in platform secure storage.

## Database workflow

Edit `apps/api/prisma/schema.prisma`, then create a migration:

```powershell
npm run db:migrate -- --name describe_the_change
```

Production deployments use:

```powershell
npm run db:deploy
```

Do not run `prisma migrate dev` in production.

## Backend deployment

Deploy `apps/api` as the authoritative server. Every desktop and mobile install should connect to this server over HTTPS.

### Railway or Render

1. Create a new PostgreSQL database on Railway/Render, or attach an external managed database such as Neon, Supabase, or AWS RDS.
2. Create a Node.js web service from this repository.
3. Set the root directory to the repository root if the host supports monorepos, or deploy with commands from the repository root.
4. Configure environment variables from `apps/api/.env.production.example`.
5. Use these commands:

```text
Build command: npm ci && npm run db:generate && npm run build
Start command: npm run start
```

6. Run migrations after each deploy:

```powershell
npm run db:deploy
```

Some hosts support a release phase or one-off shell command for migrations. If not, run the command from the host dashboard or CI before promoting the release.

### VPS

1. Install Node.js 24+, npm 11+, and PostgreSQL client tools on the server.
2. Clone the repository and set production environment variables.
3. Install and build:

```powershell
npm ci
npm run db:generate
npm run build
npm run db:deploy
npm start
```

4. Put the API behind Nginx, Caddy, or another reverse proxy with HTTPS enabled.
5. Keep the process alive with a service manager such as systemd or PM2.

### Required API environment

```dotenv
NODE_ENV=production
PORT=3000
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/DB?schema=public&sslmode=require
JWT_ACCESS_SECRET=replace-with-a-long-random-secret
JWT_REFRESH_SECRET=replace-with-another-long-random-secret
JWT_ACCESS_TTL_SECONDS=900
JWT_REFRESH_TTL_SECONDS=2592000
CORS_ORIGINS=https://your-web-client.example.com,inventory-os://app
```

Generate each JWT secret separately:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

For the first cloud store/admin seed, set these optional variables before running the seed:

```dotenv
SEED_STORE_NAME=Your Store Name
SEED_ADMIN_NAME=Store Administrator
SEED_ADMIN_EMAIL=admin@your-store.com
SEED_ADMIN_PASSWORD=replace-with-a-strong-temporary-password
```

Then run:

```powershell
npm run db:seed
```

Public signup can also create a new store and first Admin through the app. Keep seeded credentials secure and change the password after first login.

Verify the API before distributing apps:

```powershell
Invoke-RestMethod https://api.your-business.com/api/v1/health
```

Expected response:

```json
{
  "status": "ok",
  "service": "inventory-os-api"
}
```

Configure desktop and mobile clients with the public URL ending in `/api/v1`, for example `https://api.your-business.com/api/v1`.

PostgreSQL is never stored inside the Windows `.exe`. The `.exe` stores only local Electron data, the SQLite offline cache used by the Expo web runtime, and receipt exports.

## Production checklist

- Backend deployed and running 24/7.
- Cloud PostgreSQL database deployed and reachable only by trusted hosts.
- HTTPS/SSL enabled for the public API.
- `DATABASE_URL`, JWT secrets, and `CORS_ORIGINS` configured in the backend environment.
- Prisma migrations applied with `npm run db:deploy`.
- Initial store/Admin created by signup or `npm run db:seed`.
- `GET /api/v1/health` returns `status: ok`.
- Windows app installed on a laptop that does not have Node.js, Docker, or PostgreSQL.
- Desktop app configured with the production API URL from the Login screen.
- Mobile app built with `EXPO_PUBLIC_API_URL`.
- Login tested from another laptop and from a mobile device.
- Offline sale tested with internet disabled.
- Sync after reconnect tested and verified in reports.
- Receipt printing and PDF/image saving tested on the target Windows printer.
- Backup/export tested from an Admin account.
- Reinstall/reset test confirms synced cloud data restores after login.

## Inventory consistency rules

- Product stock cannot be patched directly.
- Product catalog updates use optional optimistic concurrency through `baseServerVersion`.
- A receipt creates a batch, increases product stock, and writes a `PURCHASE` movement in one serializable transaction.
- An adjustment updates batch stock, product stock, and the movement ledger in one serializable transaction.
- Serializable write conflicts are retried up to three times.
- Batch and product quantities cannot become negative at the service or database level.
- Expiry-tracked products require expiry dates when receiving stock.
- Products cannot be archived while stock remains.
- Categories and suppliers cannot be deleted while active inventory uses them.
- Catalog records are soft-deleted to preserve history.

## Test strategy

The current Jest suite covers:

- Environment validation
- Health response
- Admin signup behavior and password hashing
- Duplicate signup rejection
- Login success and generic invalid-credential errors
- Role guard allow/deny behavior
- Category, supplier, and product CRUD
- Duplicate name/barcode validation
- Required expiry dates
- Transactional batch receipt and stock adjustment
- Low-stock and expiry queries
- Negative-stock rejection
- Product deletion safeguards
- Cashier cost-field redaction and write denial
- Cross-store product, sale, customer, user-management, reports, settings, and JWT `storeId` isolation
- Settings defaults, admin update, receipt print/save preferences, read-only cashier access, backup export, and cross-store settings isolation
- Admin user management create, search/filter, update, disable, reset-password placeholder, and cashier denial
- Expiry alert dismissal persistence, cashier denial, and dismissed-batch filtering
- SaaS staff onboarding: invite codes do not grant access, approval activates staff, cashier admin denial, device pairing approval, revoked device rejection, expired invite rejection, and audit log creation

Start PostgreSQL before running the suite:

```powershell
docker compose up -d postgres
npm run db:deploy
npm test
```

The API tests create isolated stores and remove them after the suite.
