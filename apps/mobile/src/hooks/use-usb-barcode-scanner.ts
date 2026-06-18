import { useEffect, useRef } from "react";
import { Platform } from "react-native";

const DEFAULT_MIN_LENGTH = 4;
const DEFAULT_MAX_GAP_MS = 65;
const MAX_BUFFER_LENGTH = 128;

type UsbBarcodeScannerOptions = {
  enabled?: boolean;
  minLength?: number;
  maxGapMs?: number;
};

export function useUsbBarcodeScanner(
  onScan: (barcode: string) => void,
  options: UsbBarcodeScannerOptions = {},
): void {
  const onScanRef = useRef(onScan);
  const enabled = options.enabled ?? true;
  const minLength = options.minLength ?? DEFAULT_MIN_LENGTH;
  const maxGapMs = options.maxGapMs ?? DEFAULT_MAX_GAP_MS;

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined" || !enabled) {
      return;
    }

    let buffer = "";
    let lastKeyAt = 0;

    function resetBuffer() {
      buffer = "";
      lastKeyAt = 0;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        isEditableTarget(event.target)
      ) {
        return;
      }

      const now = Date.now();
      if (lastKeyAt && now - lastKeyAt > maxGapMs) {
        buffer = "";
      }

      if (event.key === "Enter") {
        const barcode = buffer.trim();
        resetBuffer();

        if (barcode.length >= minLength) {
          event.preventDefault();
          onScanRef.current(barcode);
        }
        return;
      }

      if (event.key === "Escape") {
        resetBuffer();
        return;
      }

      if (event.key.length !== 1) return;

      buffer += event.key;
      lastKeyAt = now;

      if (buffer.length > MAX_BUFFER_LENGTH) {
        resetBuffer();
      }
    }

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [enabled, maxGapMs, minLength]);
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === "undefined") return false;
  if (!(target instanceof HTMLElement)) return false;

  return Boolean(
    target.closest("input, textarea, select, [contenteditable='true']"),
  );
}
