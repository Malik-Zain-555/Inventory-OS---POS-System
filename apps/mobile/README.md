# Inventory OS Mobile

Expo 56 app for Inventory OS on iOS, Android, and web.

## Run

```powershell
Copy-Item .env.example .env
npm run start
```

Set `EXPO_PUBLIC_API_URL` in `.env` when testing on a physical phone:

```dotenv
EXPO_PUBLIC_API_URL=http://192.168.1.20:3000/api/v1
EXPO_PUBLIC_CURRENCY=USD
```

## Barcode workflow

- Open Inventory, then choose **Scan barcode**.
- Camera scanning uses `expo-camera` `CameraView` with barcode scanning enabled in `app.json`.
- Existing barcodes open the product detail screen.
- Unknown barcodes open the add-product screen with the barcode prefilled for Admin and Manager users.
- Cashiers can look up existing products but cannot create unknown products.
- Manual entry is always available for desktop, simulators, damaged labels, and denied camera permissions.

Camera hardware requires a physical device or a browser with camera access. Manual barcode entry works everywhere the app runs.
