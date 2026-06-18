import Constants from "expo-constants";
import { Platform } from "react-native";

import type {
  Category,
  CreatedDevicePairing,
  CreatedStoreInvite,
  Customer,
  CustomerListResponse,
  CustomerPayload,
  CustomerUpdatePayload,
  CreateSalePayload,
  DevicePairingRequest,
  DeviceSession,
  AppSettings,
  AppSettingsPayload,
  ExpiringBatch,
  ExpiryAlertDismissal,
  MovementListResponse,
  ExpiringReport,
  LowStockReportItem,
  Product,
  ProductListResponse,
  ProductPayload,
  ProductUpdatePayload,
  PeriodSalesReport,
  ReportExportType,
  ReportFilters,
  ReportSummary,
  Sale,
  SaleListResponse,
  Session,
  SignupPayload,
  StaffRequest,
  StoreInvite,
  StoreProfile,
  Supplier,
  TopProductsReport,
  User,
  UserListResponse,
  UserPayload,
  UserUpdatePayload,
  JoinRequestPayload,
  AuditLog,
  PollDevicePairingResult,
  DeviceType,
} from "../types/api";
import {
  reportApiReachable,
  reportApiUnavailable,
} from "./connectivity";
import { desktopBridge } from "./desktop";
import { getSession, setSession } from "./session-store";
import {
  clearStoredValue,
  readStoredValue,
  writeStoredValue,
} from "./storage";

const API_PATH = "/api/v1";
const API_CONFIG_STORAGE_KEY = "inventory_os_api_url";
const LEGACY_API_CONFIG_STORAGE_KEY = "inventory-os-api-base-url-v1";
const rawBundledApiUrl =
  process.env.EXPO_PUBLIC_API_URL?.trim() ||
  String(Constants.expoConfig?.extra?.apiUrl ?? "").trim();
const isDevelopmentBuild = process.env.NODE_ENV !== "production";

let apiConfigLoaded = false;

export let API_URL: string | null = normalizeApiBaseUrl(
  rawBundledApiUrl || (isDevelopmentBuild ? developmentApiRoot() : null),
);

export type ApiConfiguration = {
  apiBaseUrl: string | null;
  configured: boolean;
  source: "desktop-config" | "desktop-runtime" | "stored" | "env" | "development-default" | "missing";
  configPath?: string | null;
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code = "REQUEST_FAILED",
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type RequestOptions = RequestInit & {
  authenticated?: boolean;
  retryAfterRefresh?: boolean;
};

export async function initializeApiConfiguration(): Promise<ApiConfiguration> {
  if (apiConfigLoaded) return apiConfiguration();

  const desktop = desktopBridge();
  if (desktop) {
    const config = await desktop.getApiConfig();
    const desktopUrl = normalizeApiBaseUrl(config.apiBaseUrl);
    const bundledUrl = normalizeApiBaseUrl(rawBundledApiUrl);
    const nextUrl =
      desktopUrl ||
      bundledUrl ||
      (!config.isPackaged && isDevelopmentBuild
        ? normalizeApiBaseUrl(developmentApiRoot())
        : null);

    API_URL = nextUrl;
    apiConfigLoaded = true;

    return {
      apiBaseUrl: API_URL,
      configured: Boolean(API_URL),
      source: desktopUrl
        ? config.source
        : bundledUrl
          ? "env"
          : API_URL
            ? "development-default"
            : "missing",
      configPath: config.configPath,
    };
  }

  const storedUrl = normalizeApiBaseUrl(
    (await readStoredValue(API_CONFIG_STORAGE_KEY)) ||
      (await readStoredValue(LEGACY_API_CONFIG_STORAGE_KEY)),
  );
  if (storedUrl) {
    API_URL = storedUrl;
    apiConfigLoaded = true;
    return apiConfiguration("stored");
  }

  apiConfigLoaded = true;
  return apiConfiguration(rawBundledApiUrl ? "env" : API_URL ? "development-default" : "missing");
}

export async function setApiBaseUrl(value: string): Promise<ApiConfiguration> {
  const normalized = normalizeApiBaseUrl(value);
  API_URL = normalized;
  apiConfigLoaded = true;

  const desktop = desktopBridge();
  if (desktop) {
    const config = await desktop.setApiConfig({ apiBaseUrl: normalized });
    return {
      apiBaseUrl: normalizeApiBaseUrl(config.apiBaseUrl),
      configured: Boolean(config.apiBaseUrl),
      source: config.source,
      configPath: config.configPath,
    };
  }

  if (normalized) {
    await writeStoredValue(API_CONFIG_STORAGE_KEY, normalized);
    await clearStoredValue(LEGACY_API_CONFIG_STORAGE_KEY);
  } else {
    await clearStoredValue(API_CONFIG_STORAGE_KEY);
    await clearStoredValue(LEGACY_API_CONFIG_STORAGE_KEY);
  }

  return apiConfiguration(normalized ? "stored" : "missing");
}

export function getApiBaseUrl(): string | null {
  return API_URL;
}

export function apiConfiguration(
  source?: ApiConfiguration["source"],
): ApiConfiguration {
  return {
    apiBaseUrl: API_URL,
    configured: Boolean(API_URL),
    source:
      source ??
      (rawBundledApiUrl
        ? "env"
        : API_URL
          ? "development-default"
          : "missing"),
  };
}

function normalizeApiBaseUrl(value?: string | null): string | null {
  const trimmed = value?.trim().replace(/\/+$/, "");
  if (!trimmed) return null;

  if (/\/api\/v\d+$/i.test(trimmed)) {
    return trimmed;
  }

  return `${trimmed}${API_PATH}`;
}

function developmentApiRoot(): string {
  const host =
    Platform.OS === "android" ? "10.0.2.2" : ["local", "host"].join("");
  return ["http://", host, ":3000"].join("");
}

function requireApiBaseUrl(): string {
  if (API_URL) return API_URL;

  reportApiUnavailable();
  throw new ApiError(
    "Server connection required for first login. Configure the Inventory OS API URL.",
    0,
    "API_URL_NOT_CONFIGURED",
  );
}

async function parseError(response: Response): Promise<ApiError> {
  try {
    const body = (await response.json()) as {
      error?: {
        code?: string;
        message?: string | string[];
        details?: unknown;
      };
    };
    const message = Array.isArray(body.error?.message)
      ? body.error.message.join("\n")
      : body.error?.message;

    return new ApiError(
      message ?? "The request could not be completed.",
      response.status,
      body.error?.code,
      body.error?.details,
    );
  } catch {
    return new ApiError(
      "The request could not be completed.",
      response.status,
    );
  }
}

async function request<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const {
    authenticated = true,
    retryAfterRefresh = true,
    headers,
    ...init
  } = options;
  const session = getSession();
  const apiBaseUrl = requireApiBaseUrl();
  let response: Response;

  try {
    response = await fetch(`${apiBaseUrl}${path}`, {
      ...init,
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        ...(authenticated && session
          ? { Authorization: `Bearer ${session.tokens.accessToken}` }
          : {}),
        ...headers,
      },
    });
    reportApiReachable();
  } catch {
    reportApiUnavailable();
    throw new ApiError(
      "Inventory OS is offline. Your saved data is still available.",
      0,
      "NETWORK_UNAVAILABLE",
    );
  }

  if (response.status === 401 && authenticated && retryAfterRefresh && session) {
    const refreshed = await refreshSession(session);
    if (refreshed) {
      return request<T>(path, {
        ...options,
        retryAfterRefresh: false,
      });
    }
  }

  if (!response.ok) {
    throw await parseError(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}

async function requestText(
  path: string,
  options: RequestOptions = {},
): Promise<string> {
  const {
    authenticated = true,
    retryAfterRefresh = true,
    headers,
    ...init
  } = options;
  const session = getSession();
  const apiBaseUrl = requireApiBaseUrl();
  let response: Response;

  try {
    response = await fetch(`${apiBaseUrl}${path}`, {
      ...init,
      headers: {
        Accept: "text/csv, text/plain, */*",
        ...(authenticated && session
          ? { Authorization: `Bearer ${session.tokens.accessToken}` }
          : {}),
        ...headers,
      },
    });
    reportApiReachable();
  } catch {
    reportApiUnavailable();
    throw new ApiError(
      "Inventory OS is offline. Your saved data is still available.",
      0,
      "NETWORK_UNAVAILABLE",
    );
  }

  if (response.status === 401 && authenticated && retryAfterRefresh && session) {
    const refreshed = await refreshSession(session);
    if (refreshed) {
      return requestText(path, {
        ...options,
        retryAfterRefresh: false,
      });
    }
  }

  if (!response.ok) {
    throw await parseError(response);
  }

  return response.text();
}

async function refreshSession(session: Session): Promise<boolean> {
  const apiBaseUrl = requireApiBaseUrl();
  try {
    const response = await fetch(`${apiBaseUrl}/auth/refresh`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        refreshToken: session.tokens.refreshToken,
      }),
    });

    if (!response.ok) {
      await setSession(null);
      return false;
    }

    reportApiReachable();
    await setSession((await response.json()) as Session);
    return true;
  } catch {
    reportApiUnavailable();
    return false;
  }
}

function queryString(
  values: Record<string, string | number | boolean | undefined>,
): string {
  const params = new URLSearchParams();
  Object.entries(values).forEach(([key, value]) => {
    if (value !== undefined && value !== "") {
      params.set(key, String(value));
    }
  });
  const query = params.toString();
  return query ? `?${query}` : "";
}

export const remoteApi = {
  health() {
    return request<{ status: "ok" }>("/health", {
      authenticated: false,
      retryAfterRefresh: false,
    });
  },

  signup(payload: SignupPayload) {
    return request<Session>("/auth/signup", {
      method: "POST",
      authenticated: false,
      body: JSON.stringify(payload),
    });
  },

  login(email: string, password: string) {
    return request<Session>("/auth/login", {
      method: "POST",
      authenticated: false,
      body: JSON.stringify({
        email,
        password,
        ...deviceMetadata(),
      }),
    });
  },

  logout(refreshToken: string) {
    return request<{ success: true }>("/auth/logout", {
      method: "POST",
      authenticated: false,
      body: JSON.stringify({ refreshToken }),
    });
  },

  users(filters: {
    query?: string;
    role?: string;
    status?: string;
    limit?: number;
    offset?: number;
  } = {}) {
    return request<UserListResponse>(`/users${queryString(filters)}`);
  },

  user(id: string) {
    return request<User>(`/users/${id}`);
  },

  createUser(payload: UserPayload) {
    return request<User>("/users", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateUser(id: string, payload: UserUpdatePayload) {
    return request<User>(`/users/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  disableUser(id: string) {
    return request<User>(`/users/${id}`, {
      method: "DELETE",
    });
  },

  resetUserPassword(id: string) {
    return request<{ success: true; message: string }>(
      `/users/${id}/reset-password`,
      { method: "POST" },
    );
  },

  storeProfile() {
    return request<StoreProfile>("/store/profile");
  },

  storeInvites() {
    return request<StoreInvite[]>("/store/invites");
  },

  createStoreInvite(payload: {
    label?: string;
    expiresInHours?: number;
    maxUses?: number;
  }) {
    return request<CreatedStoreInvite>("/store/invites", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  revokeStoreInvite(id: string) {
    return request<{ success: true }>(`/store/invites/${id}/revoke`, {
      method: "POST",
    });
  },

  createJoinRequest(payload: JoinRequestPayload) {
    return request<{
      id: string;
      status: string;
      createdAt: string;
      message: string;
    }>("/store/join-requests", {
      method: "POST",
      authenticated: false,
      body: JSON.stringify(payload),
    });
  },

  joinRequestStatus(id: string) {
    return request<{
      id: string;
      status: string;
      decidedAt?: string | null;
      updatedAt: string;
    }>(`/store/join-requests/${id}`, {
      authenticated: false,
    });
  },

  staffRequests(status?: string) {
    return request<StaffRequest[]>(
      `/staff-requests${queryString({ status })}`,
    );
  },

  approveStaffRequest(
    id: string,
    payload: { role: string; temporaryPassword?: string },
  ) {
    return request<{
      user: User;
      temporaryPassword: string;
      message: string;
    }>(`/staff-requests/${id}/approve`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  rejectStaffRequest(id: string) {
    return request<{ success: true }>(`/staff-requests/${id}/reject`, {
      method: "POST",
    });
  },

  devices(userId?: string) {
    return request<DeviceSession[]>(`/devices${queryString({ userId })}`);
  },

  updateDevice(id: string, payload: { isTrusted?: boolean }) {
    return request<DeviceSession>(`/devices/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  revokeDevice(id: string) {
    return request<{ success: true }>(`/devices/${id}/revoke`, {
      method: "POST",
    });
  },

  createDevicePairing(payload?: { requestedEmail?: string }) {
    return request<CreatedDevicePairing>("/device-pairings", {
      method: "POST",
      authenticated: false,
      body: JSON.stringify({
        ...deviceMetadata(),
        ...payload,
      }),
    });
  },

  pollDevicePairing(code: string) {
    return request<PollDevicePairingResult>(
      `/device-pairings/${encodeURIComponent(code.trim())}`,
      { authenticated: false },
    );
  },

  devicePairingRequests(status?: string) {
    return request<DevicePairingRequest[]>(
      `/devices/pairing-requests${queryString({ status })}`,
    );
  },

  approveDevicePairing(
    id: string,
    payload: { userId: string; isTrusted?: boolean },
  ) {
    return request<DevicePairingRequest>(
      `/devices/pairing-requests/${id}/approve`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    );
  },

  rejectDevicePairing(id: string) {
    return request<{ success: true }>(
      `/devices/pairing-requests/${id}/reject`,
      { method: "POST" },
    );
  },

  auditLogs(limit = 100) {
    return request<AuditLog[]>(`/audit-logs?limit=${limit}`);
  },

  products(filters: {
    query?: string;
    lowStock?: boolean;
    categoryId?: string;
    limit?: number;
    offset?: number;
  } = {}) {
    return request<ProductListResponse>(
      `/products${queryString(filters)}`,
    );
  },

  product(id: string) {
    return request<Product>(`/products/${id}`);
  },

  productByBarcode(barcode: string) {
    return request<Product>(
      `/products/barcode/${encodeURIComponent(barcode.trim())}`,
    );
  },

  createProduct(payload: ProductPayload) {
    return request<Product>("/products", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateProduct(id: string, payload: ProductUpdatePayload) {
    return request<Product>(`/products/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  customers(filters: {
    query?: string;
    limit?: number;
    offset?: number;
  } = {}) {
    return request<CustomerListResponse>(
      `/customers${queryString(filters)}`,
    );
  },

  customer(id: string) {
    return request<Customer>(`/customers/${id}`);
  },

  createCustomer(payload: CustomerPayload) {
    return request<Customer>("/customers", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateCustomer(id: string, payload: CustomerUpdatePayload) {
    return request<Customer>(`/customers/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  createSale(payload: CreateSalePayload) {
    return request<Sale>("/sales", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  sales(filters: { limit?: number; offset?: number } = {}) {
    return request<SaleListResponse>(`/sales${queryString(filters)}`);
  },

  sale(id: string) {
    return request<Sale>(`/sales/${id}`);
  },

  recordReceiptPrinted(
    id: string,
    payload: { format?: "PRINT" | "PDF" | "IMAGE"; filePath?: string } = {},
  ) {
    return request<{ ok: true }>(`/sales/${id}/receipt/printed`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  recordReceiptExported(
    id: string,
    payload: { format?: "PRINT" | "PDF" | "IMAGE"; filePath?: string } = {},
  ) {
    return request<{ ok: true }>(`/sales/${id}/receipt/exported`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  categories() {
    return request<Category[]>("/categories");
  },

  suppliers() {
    return request<Supplier[]>("/suppliers");
  },

  lowStock() {
    return request<Product[]>("/products/low-stock");
  },

  expiring(days = 30) {
    return request<ExpiringBatch[]>(`/products/expiring?days=${days}`);
  },

  dismissExpiryAlert(batchId: string) {
    return request<ExpiryAlertDismissal>(
      `/batches/${batchId}/expiry-alert/dismiss`,
      { method: "POST" },
    );
  },

  movements(limit = 8) {
    return request<MovementListResponse>(
      `/inventory/movements?limit=${limit}`,
    );
  },

  reportSummary(filters: ReportFilters = {}) {
    return request<ReportSummary>(`/reports/summary${queryString(filters)}`);
  },

  dailySalesReport(filters: ReportFilters = {}) {
    return request<PeriodSalesReport>(
      `/reports/daily-sales${queryString(filters)}`,
    );
  },

  monthlySalesReport(filters: ReportFilters = {}) {
    return request<PeriodSalesReport>(
      `/reports/monthly-sales${queryString(filters)}`,
    );
  },

  lowStockReport() {
    return request<LowStockReportItem[]>("/reports/low-stock");
  },

  expiringReport(filters: ReportFilters = {}) {
    return request<ExpiringReport>(
      `/reports/expiring${queryString(filters)}`,
    );
  },

  topProductsReport(filters: ReportFilters = {}) {
    return request<TopProductsReport>(
      `/reports/top-products${queryString(filters)}`,
    );
  },

  exportReportCsv(type: ReportExportType, filters: ReportFilters = {}) {
    return requestText(
      `/reports/export${queryString({ ...filters, type })}`,
    );
  },

  settings() {
    return request<AppSettings>("/settings");
  },

  updateSettings(payload: AppSettingsPayload) {
    return request<AppSettings>("/settings", {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  exportSettingsBackup() {
    return requestText("/settings/export", {
      headers: { Accept: "application/json" },
    });
  },

  exportProductsCsv() {
    return requestText("/settings/export/products.csv", {
      headers: { Accept: "text/csv" },
    });
  },

  exportSalesCsv() {
    return requestText("/settings/export/sales.csv", {
      headers: { Accept: "text/csv" },
    });
  },

  exportCustomersCsv() {
    return requestText("/settings/export/customers.csv", {
      headers: { Accept: "text/csv" },
    });
  },
};

function deviceMetadata(): { deviceName: string; deviceType: DeviceType } {
  const desktop = desktopBridge();
  if (desktop) {
    return {
      deviceName: `${desktop.platform} desktop`,
      deviceType: "DESKTOP",
    };
  }

  if (Platform.OS === "web") {
    return {
      deviceName: "Web browser",
      deviceType: "WEB",
    };
  }

  return {
    deviceName: `${Platform.OS} device`,
    deviceType: "MOBILE",
  };
}
