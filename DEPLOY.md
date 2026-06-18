# Inventory OS Production Deployment

This guide deploys Inventory OS as a production client/server system:

- Railway runs the NestJS API.
- Neon runs PostgreSQL.
- Windows and Android apps are clients only.
- SQLite/local storage on devices is offline cache only.
- First login requires internet. After first login, the app can work offline and sync later.

## 1. Neon PostgreSQL Setup

1. Create a Neon account at https://neon.tech.
2. Create a new project, for example `inventory-os-prod`.
3. Create or use the default production branch.
4. Open **Connection details**.
5. Select **Pooled connection** for app traffic.
6. Copy the PostgreSQL connection string.
7. Make sure the URL includes SSL:

```text
postgresql://USER:PASSWORD@HOST/DB?sslmode=require
```

Keep this URL private. It is the production `DATABASE_URL` for Railway.

## 2. Railway Backend Setup

Install Railway CLI:

```powershell
npm install -g @railway/cli
railway login
```

Create the Railway project:

```powershell
railway init
```

Deploy from the repository root:

```powershell
railway up
```

Railway reads:

- `railway.json`
- `nixpacks.toml`
- root `package.json`

The service build command is:

```powershell
npm ci && npm run db:generate && npm run build
```

The service start command is:

```powershell
npm run start
```

## 3. Railway Environment Variables

Set these in Railway project settings or with the CLI:

```powershell
railway variables set NODE_ENV=production
railway variables set PORT=3000
railway variables set DATABASE_URL="postgresql://USER:PASSWORD@HOST/DB?sslmode=require"
railway variables set JWT_ACCESS_SECRET="replace-with-64-char-random-hex"
railway variables set JWT_REFRESH_SECRET="replace-with-another-64-char-random-hex"
railway variables set JWT_ACCESS_TTL_SECONDS=900
railway variables set JWT_REFRESH_TTL_SECONDS=2592000
railway variables set CORS_ORIGINS="*"
railway variables set SEED_STORE_NAME="My Store"
railway variables set SEED_ADMIN_NAME="Store Owner"
railway variables set SEED_ADMIN_EMAIL="admin@mystore.com"
railway variables set SEED_ADMIN_PASSWORD="StrongPass123!"
```

Generate JWT secrets:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## 4. Environment Variables Table

| Variable | Required | Purpose |
|---|---:|---|
| `NODE_ENV` | Yes | Must be `production` on Railway. |
| `PORT` | Yes | Railway injects or uses the API port. The app binds to `0.0.0.0`. |
| `DATABASE_URL` | Yes | Neon PostgreSQL connection string with `sslmode=require`. |
| `JWT_ACCESS_SECRET` | Yes | Secret for short-lived access tokens. Use a 64-char random hex value. |
| `JWT_REFRESH_SECRET` | Yes | Secret for refresh tokens. Use a different 64-char random hex value. |
| `JWT_ACCESS_TTL_SECONDS` | Yes | Access token lifetime. Recommended: `900`. |
| `JWT_REFRESH_TTL_SECONDS` | Yes | Refresh token lifetime. Recommended: `2592000`. |
| `CORS_ORIGINS` | Yes | Allowed origins. Use `*` for packaged apps, or comma-separated trusted origins. |
| `SEED_STORE_NAME` | Optional | Initial seeded store name. |
| `SEED_ADMIN_NAME` | Optional | Initial seeded admin display name. |
| `SEED_ADMIN_EMAIL` | Optional | Initial seeded admin email. |
| `SEED_ADMIN_PASSWORD` | Optional | Initial seeded admin password. Change after first login. |

## 5. Run Migrations and Seed

After the first Railway deploy succeeds, run:

```powershell
railway run npm run db:deploy
railway run npm run db:seed
```

Run migrations again after every schema deploy:

```powershell
railway run npm run db:deploy
```

## 6. Verify Backend

Open your Railway public domain:

```powershell
Invoke-RestMethod https://your-railway-url.up.railway.app/api/v1/health
```

Expected:

```json
{
  "status": "ok",
  "service": "inventory-os-api"
}
```

Use this full API URL in apps:

```text
https://your-railway-url.up.railway.app/api/v1
```

## 7. Build Windows EXE

From the repository root:

```powershell
npm install
$env:EXPO_PUBLIC_API_URL="https://your-railway-url.up.railway.app/api/v1"
npm run desktop:dist:win
```

Outputs:

```text
apps/desktop/release/Inventory OS Setup 1.0.0.exe
apps/desktop/release/Inventory OS 1.0.0.exe
apps/desktop/release/win-unpacked/Inventory OS.exe
```

For an unpacked test build:

```powershell
$env:EXPO_PUBLIC_API_URL="https://your-railway-url.up.railway.app/api/v1"
npm run desktop:pack:win
```

## 8. Build Android APK

Install EAS CLI:

```powershell
npm install -g eas-cli
eas login
```

Set the API URL in `apps/mobile/eas.json` or through EAS environment variables.

Build an internal APK:

```powershell
npm run mobile:android:apk
```

Build a production Android App Bundle:

```powershell
npm run mobile:android:aab
```

## 9. Install APK on Android Phone

1. Download the APK from the EAS build link.
2. Copy it to the Android phone, or open the EAS install link on the phone.
3. Allow installation from the browser or file manager when Android asks.
4. Install the APK.
5. Open Inventory OS.
6. Enter the API URL once if prompted:

```text
https://your-railway-url.up.railway.app/api/v1
```

7. Tap **Test connection**.
8. Tap **Save server**.
9. Sign in.

## 10. Shopkeeper End-User Guide

1. Install the Windows app or Android app.
2. Open Inventory OS.
3. If prompted, enter the server URL from the store admin or installer.
4. Confirm the connection shows green/connected.
5. Sign in with the store account.
6. Use Inventory, POS, Customers, Reports, and Settings.
7. If internet drops, keep working offline.
8. When internet returns, use **Sync Now** or let the app sync automatically.
9. Do not reset the device while pending sync changes exist.

## 11. What To Test Before Real Shop Use

- `GET /api/v1/health` works over HTTPS.
- Railway deploy boots without local Docker or localhost.
- Prisma migrations are applied.
- Seed admin login works.
- Create a new store through Signup.
- Login from a second laptop using only the Windows installer and API URL.
- Login from Android APK using only the API URL.
- Create product, customer, and sale online.
- Create sale offline, reconnect, verify sync once.
- Verify receipt printing on the real Windows printer.
- Verify receipt PDF/image saving.
- Verify dark/light theme after restart.
- Verify Admin can create/edit/disable staff.
- Verify Cashier cannot access Admin pages.
- Verify backup/export works.
- Verify fresh install restores synced store data after login.

## 12. Known Limitations

- Local-only mode is not implemented. The backend and PostgreSQL must run in the cloud/server.
- First login requires internet and a reachable API URL.
- Unsynced offline changes live only on that device until sync succeeds.
- Android production API URL is embedded at build time, but the login screen can still save a replacement server URL on the device.
- QR invite payloads are generated and displayed, but visual QR rendering is not bundled yet.
- Push notifications are local-device notifications, not cloud push campaigns.
