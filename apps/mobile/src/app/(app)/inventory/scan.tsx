import {
  CameraView,
  type BarcodeScanningResult,
  useCameraPermissions,
} from "expo-camera";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { PageHeader } from "../../../components/page-header";
import { Button } from "../../../components/ui/button";
import { Field } from "../../../components/ui/field";
import { Icon } from "../../../components/ui/icon";
import { useUsbBarcodeScanner } from "../../../hooks/use-usb-barcode-scanner";
import { api, ApiError } from "../../../lib/api";
import { useAuth } from "../../../providers/auth-provider";
import { useTheme } from "../../../providers/theme-provider";
import { safeBack } from "../../../utils/navigation";

const BARCODE_TYPES = [
  "ean13",
  "ean8",
  "upc_a",
  "upc_e",
  "code39",
  "code93",
  "code128",
  "itf14",
  "codabar",
  "qr",
  "datamatrix",
  "pdf417",
] as const;

export default function BarcodeScannerScreen() {
  const { session } = useAuth();
  const { colors, radius, shadow, spacing } = useTheme();
  const styles = createStyles(colors, radius, shadow, spacing);
  const [permission, requestPermission] = useCameraPermissions();
  const [screenFocused, setScreenFocused] = useState(false);
  const [manualBarcode, setManualBarcode] = useState("");
  const [scanLocked, setScanLocked] = useState(false);
  const [error, setError] = useState("");
  const canCreate = session?.user.role !== "CASHIER";

  useFocusEffect(
    useCallback(() => {
      setScreenFocused(true);
      return () => setScreenFocused(false);
    }, []),
  );

  const findProduct = useCallback(
    async (rawBarcode: string) => {
      const barcode = rawBarcode.trim();
      if (!barcode) {
        setError("Enter or scan a barcode.");
        return;
      }

      setScanLocked(true);
      setError("");
      try {
        const product = await api.productByBarcode(barcode);
        if (product) {
          router.replace({
            pathname: "/inventory/[id]",
            params: { id: product.id },
          });
          return;
        }

        if (!canCreate) {
          setError(
            "No product uses this barcode. Ask an Admin or Manager to add it.",
          );
          setScanLocked(false);
          return;
        }

        router.replace({
          pathname: "/inventory/new",
          params: { barcode },
        });
      } catch (caught) {
        setError(
          caught instanceof ApiError
            ? caught.message
            : "The barcode could not be checked.",
        );
        setScanLocked(false);
      }
    },
    [canCreate],
  );

  const handleBarcodeScanned = useCallback(
    (result: BarcodeScanningResult) => {
      if (!scanLocked) void findProduct(result.data);
    },
    [findProduct, scanLocked],
  );

  useUsbBarcodeScanner(
    (barcode) => {
      setManualBarcode(barcode);
      void findProduct(barcode);
    },
    { enabled: !scanLocked },
  );

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <PageHeader
        title="Scan barcode"
        subtitle="Find a product instantly, or start a new catalog record."
      >
        <Button variant="secondary" onPress={() => safeBack(router, "/inventory")}>
          Back
        </Button>
      </PageHeader>

      <View style={styles.layout}>
        <View style={styles.cameraCard}>
          <View style={styles.cameraHeading}>
            <View style={styles.headingIcon}>
              <Icon name="camera-outline" size={22} color={colors.blue600} />
            </View>
            <View style={styles.headingCopy}>
              <Text style={styles.cardTitle}>Camera scanner</Text>
              <Text style={styles.cardCopy}>
                Hold the product barcode inside the frame.
              </Text>
            </View>
          </View>

          {!permission ? (
            <View style={styles.permissionState}>
              <ActivityIndicator color={colors.blue600} />
              <Text style={styles.permissionCopy}>
                Checking camera access...
              </Text>
            </View>
          ) : permission.granted && screenFocused ? (
            <View style={styles.cameraShell}>
              <CameraView
                active={screenFocused}
                barcodeScannerSettings={{ barcodeTypes: [...BARCODE_TYPES] }}
                facing="back"
                onBarcodeScanned={
                  scanLocked ? undefined : handleBarcodeScanned
                }
                style={styles.camera}
              />
              <View pointerEvents="none" style={styles.cameraOverlay}>
                <View style={styles.scanFrame} />
                <View style={styles.cameraInstruction}>
                  {scanLocked ? (
                    <ActivityIndicator color={colors.white} size="small" />
                  ) : (
                    <Icon
                      name="barcode-outline"
                      size={20}
                      color={colors.white}
                    />
                  )}
                  <Text style={styles.cameraInstructionText}>
                    {scanLocked ? "Checking barcode..." : "Ready to scan"}
                  </Text>
                </View>
              </View>
            </View>
          ) : (
            <View style={styles.permissionState}>
              <View style={styles.permissionIcon}>
                <Icon
                  name="camera-outline"
                  size={30}
                  color={colors.blue600}
                />
              </View>
              <Text style={styles.permissionTitle}>Camera access needed</Text>
              <Text style={styles.permissionCopy}>
                Inventory OS only uses the camera while this scanner is open.
              </Text>
              <Button
                icon="camera-outline"
                onPress={() =>
                  void (permission.canAskAgain
                    ? requestPermission()
                    : Linking.openSettings())
                }
              >
                {permission.canAskAgain ? "Enable camera" : "Open settings"}
              </Button>
            </View>
          )}
        </View>

        <View style={styles.manualCard}>
          <View style={styles.manualHeading}>
            <Text style={styles.cardTitle}>Enter barcode manually</Text>
            <Text style={styles.cardCopy}>
              Useful on desktop, with a USB barcode scanner, or when a label is
              difficult to scan.
            </Text>
          </View>
          <Field
            autoCapitalize="none"
            autoCorrect={false}
            icon="barcode-outline"
            label="Barcode"
            placeholder="Type the complete barcode"
            returnKeyType="search"
            value={manualBarcode}
            onChangeText={(value) => {
              setManualBarcode(value);
              setError("");
            }}
            onSubmitEditing={() => void findProduct(manualBarcode)}
          />
          {error ? (
            <View style={styles.errorBox}>
              <Icon
                name="alert-circle-outline"
                size={18}
                color={colors.red600}
              />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}
          <Button
            icon="search-outline"
            loading={scanLocked}
            onPress={() => void findProduct(manualBarcode)}
          >
            Find product
          </Button>
          <Text style={styles.manualNote}>
            Unknown barcodes open the add-product form with the barcode already
            filled in.
          </Text>
        </View>
      </View>
    </ScrollView>
  );
}

function createStyles(
  colors: ReturnType<typeof useTheme>["colors"],
  radius: ReturnType<typeof useTheme>["radius"],
  shadow: ReturnType<typeof useTheme>["shadow"],
  spacing: ReturnType<typeof useTheme>["spacing"],
) {
  return StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  content: {
    padding: spacing.xl,
    paddingBottom: spacing.xxxl,
    gap: spacing.xl,
  },
  layout: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
    gap: spacing.xl,
  },
  cameraCard: {
    flex: 1.55,
    minWidth: 300,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    overflow: "hidden",
    ...shadow,
  },
  cameraHeading: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.xl,
  },
  headingIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.blue50,
  },
  headingCopy: { flex: 1, gap: 4 },
  cardTitle: { color: colors.text, fontSize: 17, fontWeight: "800" },
  cardCopy: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
  cameraShell: {
    minHeight: 430,
    backgroundColor: colors.navy950,
    position: "relative",
  },
  camera: { flex: 1, minHeight: 430 },
  cameraOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
    backgroundColor: "rgba(7, 20, 38, 0.16)",
  },
  scanFrame: {
    width: "86%",
    maxWidth: 480,
    height: 190,
    borderWidth: 3,
    borderColor: colors.white,
    borderRadius: radius.lg,
    backgroundColor: "transparent",
  },
  cameraInstruction: {
    marginTop: spacing.xl,
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    backgroundColor: "rgba(7, 20, 38, 0.82)",
  },
  cameraInstructionText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: "800",
  },
  permissionState: {
    minHeight: 430,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xxl,
    gap: spacing.md,
    backgroundColor: colors.navy950,
  },
  permissionIcon: {
    width: 64,
    height: 64,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.blue50,
  },
  permissionTitle: {
    marginTop: spacing.sm,
    color: colors.white,
    fontSize: 19,
    fontWeight: "900",
  },
  permissionCopy: {
    maxWidth: 380,
    color: "#B9C6D8",
    fontSize: 13,
    lineHeight: 20,
    textAlign: "center",
  },
  manualCard: {
    flex: 1,
    minWidth: 280,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.xl,
    gap: spacing.lg,
    ...shadow,
  },
  manualHeading: { gap: 4 },
  errorBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    borderRadius: radius.md,
    padding: spacing.md,
    backgroundColor: colors.red100,
  },
  errorText: {
    flex: 1,
    color: colors.red600,
    fontSize: 13,
    lineHeight: 19,
  },
  manualNote: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
  },
  });
}
