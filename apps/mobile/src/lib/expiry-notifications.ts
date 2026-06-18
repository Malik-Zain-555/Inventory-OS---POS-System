import { Platform } from "react-native";
import * as Notifications from "expo-notifications";

import { inventoryRepository } from "./offline/inventory-repository";
import { settingsRepository } from "./offline/settings-repository";
import { getSession } from "./session-store";
import { formatDate, formatQuantity } from "../utils/format";
import type { ExpiringBatch } from "../types/api";

const EXPIRY_CHANNEL_ID = "inventory-os-expiry-alerts";
const MAX_BATCH_NOTIFICATIONS = 3;

if (Platform.OS !== "web") {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

export async function scheduleExpiryNotificationsFromCache(): Promise<{
  scheduled: number;
  permissionGranted: boolean;
}> {
  const session = getSession();
  if (!session || Platform.OS === "web") {
    return { scheduled: 0, permissionGranted: false };
  }

  const settings = await settingsRepository.settings();
  const batches = await inventoryRepository.cachedExpiring(
    settings.expiryAlertDays,
  );

  await cancelScheduledExpiryNotifications(session.user.storeId);

  if (batches.length === 0) {
    return { scheduled: 0, permissionGranted: true };
  }

  const permissionGranted = await ensureNotificationPermission();
  if (!permissionGranted) {
    return { scheduled: 0, permissionGranted: false };
  }

  await ensureAndroidChannel();

  let scheduled = 0;
  await Notifications.scheduleNotificationAsync({
    identifier: notificationId(session.user.storeId, "summary"),
    content: {
      title: "Expiry alerts need a look",
      body: `${batches.length} batch${batches.length === 1 ? "" : "es"} expiring within ${settings.expiryAlertDays} days.`,
      data: {
        type: "EXPIRY_ALERT_SUMMARY",
        storeId: session.user.storeId,
      },
    },
    trigger: dateTrigger(0),
  });
  scheduled += 1;

  for (const [index, batch] of batches
    .slice(0, MAX_BATCH_NOTIFICATIONS)
    .entries()) {
    await Notifications.scheduleNotificationAsync({
      identifier: notificationId(session.user.storeId, batch.id),
      content: {
        title: `${batch.product.name} is near expiry`,
        body: `${formatQuantity(batch.quantityOnHand)} ${batch.product.unit} expire on ${formatDate(batch.expiryDate)}.`,
        data: {
          type: "EXPIRY_ALERT_BATCH",
          storeId: session.user.storeId,
          batchId: batch.id,
          productId: batch.product.id,
        },
      },
      trigger: dateTrigger(index + 1),
    });
    scheduled += 1;
  }

  return { scheduled, permissionGranted: true };
}

export async function cancelExpiryNotificationForBatch(
  batchId: string,
): Promise<void> {
  const storeId = getSession()?.user.storeId;
  if (!storeId || Platform.OS === "web") return;
  await Notifications.cancelScheduledNotificationAsync(
    notificationId(storeId, batchId),
  );
}

async function cancelScheduledExpiryNotifications(
  storeId: string,
): Promise<void> {
  const prefix = notificationId(storeId, "");
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();

  await Promise.all(
    scheduled
      .filter((request) => request.identifier.startsWith(prefix))
      .map((notification) =>
        Notifications.cancelScheduledNotificationAsync(notification.identifier),
      ),
  );
}

async function ensureNotificationPermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  const requested = await Notifications.requestPermissionsAsync();
  return requested.granted;
}

async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== "android") return;

  await Notifications.setNotificationChannelAsync(EXPIRY_CHANNEL_ID, {
    name: "Expiry alerts",
    importance: Notifications.AndroidImportance.HIGH,
    description: "Local reminders for batches that are close to expiry.",
  });
}

function dateTrigger(offsetMinutes: number) {
  return {
    type: Notifications.SchedulableTriggerInputTypes.DATE,
    date: nextAlertTime(offsetMinutes),
    channelId: EXPIRY_CHANNEL_ID,
  };
}

function nextAlertTime(offsetMinutes: number): Date {
  const now = new Date();
  const target = new Date(now);
  target.setHours(9, offsetMinutes, 0, 0);

  if (target.getTime() <= now.getTime() + 60_000) {
    target.setDate(target.getDate() + 1);
  }

  return target;
}

function notificationId(storeId: string, suffix: string): string {
  return `inventory-os-expiry-${storeId}-${suffix}`;
}

export function expiryAlertSeverity(batch: ExpiringBatch): "expired" | "urgent" | "soon" {
  const expiry = new Date(`${batch.expiryDate.slice(0, 10)}T00:00:00.000Z`);
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const daysUntil = Math.ceil(
    (expiry.getTime() - today.getTime()) / (24 * 60 * 60 * 1000),
  );

  if (daysUntil < 0) return "expired";
  if (daysUntil <= 7) return "urgent";
  return "soon";
}
