# Inventory OS Mobile Build Guide

## Install EAS CLI

```powershell
npm install -g eas-cli
eas login
```

## Configure API URL

Use your deployed Railway API URL ending in `/api/v1`:

```text
https://your-railway-url.up.railway.app/api/v1
```

Option A: edit `apps/mobile/eas.json`:

```json
{
  "build": {
    "preview": {
      "env": {
        "EXPO_PUBLIC_API_URL": "https://your-railway-url.up.railway.app/api/v1"
      }
    }
  }
}
```

Option B: set an EAS environment variable in Expo:

```powershell
cd apps/mobile
eas env:create --name EXPO_PUBLIC_API_URL --value https://your-railway-url.up.railway.app/api/v1 --environment preview --visibility plaintext
eas env:create --name EXPO_PUBLIC_API_URL --value https://your-railway-url.up.railway.app/api/v1 --environment production --visibility plaintext
```

## Build APK For Testing

From the repository root:

```powershell
npm run mobile:android:apk
```

Or from `apps/mobile`:

```powershell
eas build --platform android --profile preview
```

The `preview` profile creates an APK for direct install/testing.

## Install APK On Android Phone

1. Open the EAS build URL after the build finishes.
2. Download the APK on the Android phone.
3. Allow installation from the browser or file manager.
4. Install the APK.
5. Open Inventory OS.
6. Enter the API URL if prompted.
7. Tap **Test connection**.
8. Tap **Save server**.
9. Sign in.

## Build Production AAB For Play Store

From the repository root:

```powershell
npm run mobile:android:aab
```

Or from `apps/mobile`:

```powershell
eas build --platform android --profile production
```

The `production` profile creates an Android App Bundle for Play Store upload.

## Development Testing With Expo Go

```powershell
$env:EXPO_PUBLIC_API_URL="http://192.168.1.20:3000/api/v1"
npm run mobile:start
```

Use your computer LAN IP for a physical phone. Use `http://10.0.2.2:3000/api/v1` for Android Emulator.
