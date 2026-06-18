export type Role = "ADMIN" | "MANAGER" | "CASHIER";
export type DeviceType = "DESKTOP" | "MOBILE" | "WEB" | "UNKNOWN";
export type StaffRequestStatus = "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED";
export type DevicePairingStatus = "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED";

export type Permission =
  | "inventory.view"
  | "inventory.create"
  | "inventory.update"
  | "inventory.delete"
  | "product.costPrice.view"
  | "pos.sell"
  | "pos.discount"
  | "pos.refund"
  | "customers.view"
  | "customers.create"
  | "customers.update"
  | "reports.view"
  | "reports.profit.view"
  | "users.manage"
  | "settings.manage"
  | "receipts.print"
  | "receipts.export"
  | "expiry.dismiss"
  | "devices.manage"
  | "audit.view"
  | "store.invites.manage";

export type User = {
  id: string;
  storeId: string;
  name: string;
  email: string;
  phone?: string | null;
  role: Role;
  permissions: Permission[];
  status: "ACTIVE" | "DISABLED";
  store?: {
    id: string;
    name: string;
    storeCode?: string | null;
    businessType: string;
    isActive: boolean;
    requireTrustedDevices?: boolean;
    maxActiveDevices?: number;
  };
  deviceSessionId?: string | null;
  lastLoginAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
};

export type UserListResponse = {
  items: User[];
  pagination: {
    total: number;
    limit: number;
    offset: number;
  };
};

export type UserPayload = {
  name: string;
  email: string;
  phone?: string;
  password: string;
  role: Role;
  status?: "ACTIVE" | "DISABLED";
  permissionOverrides?: {
    grant?: Permission[];
    revoke?: Permission[];
  };
};

export type UserUpdatePayload = Partial<Omit<UserPayload, "password">>;

export type Tokens = {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresIn: number;
  refreshTokenExpiresIn: number;
};

export type Session = {
  user: User;
  tokens: Tokens;
};

export type SignupPayload = {
  storeName: string;
  businessType?: string;
  name: string;
  email: string;
  phone?: string;
  password: string;
};

export type StoreProfile = {
  id: string;
  name: string;
  businessType: string;
  storeCode?: string | null;
  inviteQrCode?: string | null;
  requireTrustedDevices: boolean;
  maxActiveDevices: number;
  isActive: boolean;
};

export type StoreInvite = {
  id: string;
  codePrefix: string;
  label?: string | null;
  expiresAt: string;
  revokedAt?: string | null;
  maxUses: number;
  useCount: number;
  createdAt: string;
};

export type CreatedStoreInvite = {
  id: string;
  code: string;
  qrPayload: string;
  expiresAt: string;
  maxUses: number;
};

export type JoinRequestPayload = {
  code: string;
  name: string;
  email?: string;
  phone?: string;
  requestedRole?: Role;
  message?: string;
};

export type StaffRequest = {
  id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  requestedRole: Role;
  status: StaffRequestStatus;
  message?: string | null;
  decidedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  inviteCode?: {
    id: string;
    codePrefix: string;
    label?: string | null;
  } | null;
};

export type DeviceSession = {
  id: string;
  userId: string;
  storeId: string;
  deviceName: string;
  deviceType: DeviceType;
  lastSeenAt: string;
  createdAt: string;
  revokedAt?: string | null;
  isTrusted: boolean;
  user?: Pick<User, "id" | "name" | "email" | "role" | "status">;
};

export type DevicePairingRequest = {
  id: string;
  codePrefix: string;
  deviceName: string;
  deviceType: DeviceType;
  requestedEmail?: string | null;
  status: DevicePairingStatus;
  expiresAt: string;
  createdAt: string;
  approvedUser?: Pick<User, "id" | "name" | "email" | "role"> | null;
};

export type CreatedDevicePairing = {
  id: string;
  code: string;
  codePrefix: string;
  status: DevicePairingStatus;
  expiresAt: string;
  message: string;
};

export type PollDevicePairingResult =
  | { status: Exclude<DevicePairingStatus, "APPROVED"> }
  | { status: "APPROVED"; claimed?: boolean; session?: Session };

export type AuditLog = {
  id: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
  user?: Pick<User, "id" | "name" | "email" | "role"> | null;
};

export type Category = {
  id: string;
  name: string;
  description?: string | null;
};

export type Supplier = {
  id: string;
  name: string;
  contactName?: string | null;
  email?: string | null;
  phone?: string | null;
};

export type ProductBatch = {
  id: string;
  batchNumber?: string | null;
  expiryDate?: string | null;
  receivedAt: string;
  purchasePrice?: string;
  initialQuantity: string;
  quantityOnHand: string;
  supplier?: Supplier | null;
};

export type ExpiringBatch = {
  id: string;
  batchNumber?: string | null;
  expiryDate: string;
  quantityOnHand: string;
  product: Product;
  supplier?: Supplier | null;
};

export type Product = {
  id: string;
  name: string;
  description?: string | null;
  brand?: string | null;
  sku?: string | null;
  barcode?: string | null;
  imageUrl?: string | null;
  unit: string;
  purchasePrice?: string;
  salePrice: string;
  stockQuantity: string;
  minimumStock: string;
  trackExpiry: boolean;
  status: "ACTIVE" | "ARCHIVED";
  serverVersion: number;
  syncStatus?: "SYNCED" | "PENDING" | "CONFLICT";
  category?: Category | null;
  defaultSupplier?: Supplier | null;
  batches?: ProductBatch[];
  createdAt: string;
  updatedAt: string;
};

export type ProductListResponse = {
  items: Product[];
  pagination: {
    total: number;
    limit: number;
    offset: number;
  };
};

export type Customer = {
  id: string;
  name: string;
  phone?: string | null;
  address?: string | null;
  notes?: string | null;
  creditDue: string;
  serverVersion: number;
  syncStatus?: "SYNCED" | "PENDING" | "CONFLICT";
  purchaseCount?: number;
  sales?: Sale[];
  createdAt: string;
  updatedAt: string;
};

export type CustomerListResponse = {
  items: Customer[];
  pagination: {
    total: number;
    limit: number;
    offset: number;
  };
};

export type StockMovement = {
  id: string;
  type:
    | "OPENING_STOCK"
    | "PURCHASE"
    | "ADJUSTMENT_IN"
    | "ADJUSTMENT_OUT"
    | "SALE";
  quantityDelta: string;
  quantityAfter: string;
  reason?: string | null;
  occurredAt: string;
  product: Product;
  createdBy: {
    id: string;
    name: string;
    email: string;
  };
};

export type MovementListResponse = {
  items: StockMovement[];
  pagination: {
    total: number;
    limit: number;
    offset: number;
  };
};

export type ReportRange = {
  from: string;
  to: string;
};

export type ReportTotals = {
  saleCount: number;
  itemCount: string;
  grossSales: string;
  discounts: string;
  tax: string;
  netSales: string;
  costOfGoods: string;
  profitEstimate: string;
  averageSale: string;
};

export type TopProductReportItem = {
  productId: string;
  productName: string;
  sku?: string | null;
  barcode?: string | null;
  quantitySold: string;
  revenue: string;
  profitEstimate: string;
};

export type ReportSummary = {
  range: ReportRange;
  totals: ReportTotals;
  lowStockCount: number;
  expiringSoonCount: number;
  topProducts: TopProductReportItem[];
};

export type PeriodSalesReportItem = ReportTotals & {
  date?: string;
  month?: string;
};

export type PeriodSalesReport = {
  range: ReportRange;
  items: PeriodSalesReportItem[];
};

export type LowStockReportItem = {
  id: string;
  name: string;
  sku?: string | null;
  barcode?: string | null;
  categoryName?: string | null;
  supplierName?: string | null;
  stockQuantity: string;
  minimumStock: string;
  reorderGap: string;
  salePrice: string;
  purchasePrice: string;
};

export type ExpiringReportItem = {
  id: string;
  productId: string;
  productName: string;
  sku?: string | null;
  barcode?: string | null;
  batchNumber?: string | null;
  supplierName?: string | null;
  expiryDate?: string | null;
  quantityOnHand: string;
  purchasePrice: string;
  estimatedCostAtRisk: string;
};

export type ExpiringReport = {
  range: ReportRange;
  items: ExpiringReportItem[];
};

export type TopProductsReport = {
  range: ReportRange;
  items: TopProductReportItem[];
};

export type ReportFilters = {
  from?: string;
  to?: string;
  days?: number;
  limit?: number;
};

export type ReportExportType =
  | "summary"
  | "daily-sales"
  | "monthly-sales"
  | "low-stock"
  | "expiring"
  | "top-products";

export type ThemeMode = "LIGHT" | "DARK" | "SYSTEM";

export type AppSettings = {
  storeId: string;
  storeName: string;
  businessType?: string | null;
  appDisplayName: string;
  currency: string;
  expiryAlertDays: number;
  receiptTitle: string;
  receiptFooterText: string;
  autoPrintReceipt: boolean;
  autoSaveReceiptPdf: boolean;
  receiptPrinterName?: string | null;
  themeMode: ThemeMode;
  updatedAt: string | null;
};

export type AppSettingsPayload = {
  storeName?: string;
  appDisplayName?: string;
  currency?: string;
  expiryAlertDays?: number;
  receiptTitle?: string;
  receiptFooterText?: string;
  autoPrintReceipt?: boolean;
  autoSaveReceiptPdf?: boolean;
  receiptPrinterName?: string;
  themeMode?: ThemeMode;
};

export type SettingsBackup = {
  schemaVersion: number;
  generatedAt: string;
  store: {
    id: string;
    name: string;
    slug: string;
    businessType: string;
    ownerId?: string | null;
    isActive: boolean;
    createdAt: string;
    updatedAt: string;
  };
  settings: AppSettings;
  counts: Record<string, number>;
  data: Record<string, unknown[]>;
};

export type ProductPayload = {
  name: string;
  description?: string;
  brand?: string;
  sku?: string;
  barcode?: string;
  unit?: string;
  categoryId?: string | null;
  defaultSupplierId?: string | null;
  purchasePrice: number;
  salePrice: number;
  minimumStock?: number;
  trackExpiry?: boolean;
};

export type ProductUpdatePayload = Partial<ProductPayload> & {
  baseServerVersion?: number;
};

export type SaleItem = {
  id: string;
  productId: string;
  productName: string;
  sku?: string | null;
  barcode?: string | null;
  quantity: string;
  unitPrice: string;
  discountAmount: string;
  taxAmount: string;
  lineTotal: string;
};

export type Sale = {
  id: string;
  offlineId?: string | null;
  customerId?: string | null;
  receiptNumber: string;
  subtotal: string;
  discountTotal: string;
  taxTotal: string;
  total: string;
  paymentMethod: string;
  status: "COMPLETED" | "SYNC_CONFLICT";
  syncStatus?: "SYNCED" | "PENDING" | "CONFLICT";
  paidAt: string;
  createdAt: string;
  cashier?: {
    id: string;
    name: string;
    email: string;
  };
  customer?: Customer | null;
  items: SaleItem[];
};

export type SaleListResponse = {
  items: Sale[];
  pagination: {
    total: number;
    limit: number;
    offset: number;
  };
};

export type CreateSalePayload = {
  offlineId?: string;
  customerId?: string | null;
  items: {
    productId: string;
    quantity: number;
    unitPrice?: number;
    discountAmount?: number;
    taxAmount?: number;
  }[];
  discountAmount?: number;
  taxAmount?: number;
  paymentMethod?: string;
};

export type CustomerPayload = {
  name: string;
  phone?: string;
  address?: string;
  notes?: string;
  creditDue?: number;
};

export type CustomerUpdatePayload = Partial<CustomerPayload> & {
  baseServerVersion?: number;
};

export type SyncQueueStatus = "PENDING" | "SYNCING" | "CONFLICT";

export type SyncQueueItemSummary = {
  id: string;
  entityType: "PRODUCT" | "SALE" | "CUSTOMER";
  entityId: string;
  operation: "CREATE" | "UPDATE";
  status: SyncQueueStatus;
  attempts: number;
  lastError: string | null;
  createdAt: string;
};

export type SyncSummary = {
  pendingCount: number;
  conflictCount: number;
  syncing: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
  failedItems: SyncQueueItemSummary[];
};

export type ExpiryAlertDismissal = {
  success: true;
  batchId: string;
  productId: string;
  checkedAt: string;
  dismissedBy?: {
    id: string;
    name: string;
    email: string;
  } | null;
};
