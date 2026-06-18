import * as Crypto from "expo-crypto";

import type {
  Category,
  Customer,
  CustomerPayload,
  CustomerUpdatePayload,
  CreateSalePayload,
  ExpiringBatch,
  MovementListResponse,
  Product,
  ProductListResponse,
  ProductPayload,
  ProductUpdatePayload,
  Sale,
  Supplier,
  SyncSummary,
} from "../../types/api";
import { getConnectivityState, isOnline } from "../connectivity";
import { ApiError, remoteApi } from "../remote-api";
import { getSession } from "../session-store";
import { setActiveCurrency } from "../../utils/format";
import { shouldRetryClientUpdate } from "./conflict-policy";
import {
  cacheRemoteProducts,
  cacheRemoteCustomers,
  cacheRemoteSales,
  completeCustomerCreateMutation,
  completeCustomerUpdateMutation,
  completeSaleMutation,
  cachedCategory,
  cachedSupplier,
  completeCreateMutation,
  completeUpdateMutation,
  markCustomerMutationConflict,
  markCustomerMutationErrorConflict,
  getCachedProduct,
  getCachedProductByBarcode,
  getReferenceCache,
  getSyncSummary,
  initializeOfflineDatabase,
  listCachedExpiringBatches,
  listCachedProducts,
  markExpiryAlertDismissalSynced,
  markExpiryAlertDismissed,
  markMutationConflict,
  markMutationErrorConflict,
  markStoreSynced,
  markSaleConflict,
  markQueueSyncing,
  pendingExpiryAlertDismissals,
  pendingQueueItems,
  reconcileRemoteProducts,
  reconcileRemoteCustomers,
  resolveEntityId,
  resolveProductId,
  returnQueueToPending,
  retryFailedQueueItems,
  saveLocalProductWithMutation,
  setReferenceCache,
} from "./database";
import type { SyncQueueItem } from "./types";

type RepositoryEvent = {
  dataChanged: boolean;
};

type RepositoryListener = (event: RepositoryEvent) => void;

const listeners = new Set<RepositoryListener>();
let syncPromise: Promise<void> | null = null;
let syncStoreId: string | null = null;
let syncGeneration = 0;
let syncing = false;

function storeId(): string {
  const id = getSession()?.user.storeId;
  if (!id) {
    throw new ApiError("Sign in to access inventory.", 401, "AUTH_REQUIRED");
  }
  return id;
}

async function prepare(): Promise<string> {
  await initializeOfflineDatabase();
  return storeId();
}

async function fallbackOrThrow<T>(
  loadCached: () => Promise<T | null>,
  error: unknown,
): Promise<T> {
  const cached = await loadCached();
  if (cached !== null) return cached;
  throw error;
}

async function products(
  filters: {
    query?: string;
    lowStock?: boolean;
    categoryId?: string;
    limit?: number;
    offset?: number;
  } = {},
): Promise<ProductListResponse> {
  const currentStoreId = await prepare();

  if (isOnline()) {
    try {
      const remote = await remoteApi.products(filters);
      await cacheRemoteProducts(currentStoreId, remote.items);
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 0) throw error;
    }
  }

  return listCachedProducts(currentStoreId, filters);
}

async function product(id: string): Promise<Product> {
  const currentStoreId = await prepare();
  const cached = await getCachedProduct(currentStoreId, id);

  if (cached?.syncStatus === "PENDING" || cached?.syncStatus === "CONFLICT") {
    return cached;
  }

  if (isOnline()) {
    const resolvedId = await resolveProductId(currentStoreId, id);
    try {
      const remote = await remoteApi.product(resolvedId);
      await cacheRemoteProducts(currentStoreId, [remote]);
      return (await getCachedProduct(currentStoreId, remote.id)) ?? remote;
    } catch (error) {
      return fallbackOrThrow(
        () => getCachedProduct(currentStoreId, id),
        error,
      );
    }
  }

  if (cached) return cached;
  throw new ApiError(
    "This product has not been saved on this device yet.",
    404,
    "OFFLINE_PRODUCT_NOT_CACHED",
  );
}

async function productByBarcode(barcode: string): Promise<Product | null> {
  const normalizedBarcode = barcode.trim();
  if (!normalizedBarcode) {
    throw new ApiError(
      "Enter or scan a barcode.",
      400,
      "BARCODE_REQUIRED",
    );
  }

  const currentStoreId = await prepare();
  const cached = await getCachedProductByBarcode(
    currentStoreId,
    normalizedBarcode,
  );

  if (cached?.syncStatus === "PENDING" || cached?.syncStatus === "CONFLICT") {
    return cached;
  }

  if (isOnline()) {
    try {
      const remote = await remoteApi.productByBarcode(normalizedBarcode);
      await cacheRemoteProducts(currentStoreId, [remote]);
      return (
        (await getCachedProduct(currentStoreId, remote.id)) ?? remote
      );
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        return null;
      }
      if (error instanceof ApiError && error.status === 0) {
        return cached;
      }
      throw error;
    }
  }

  return cached;
}

async function createProduct(payload: ProductPayload): Promise<Product> {
  const currentStoreId = await prepare();
  const now = new Date().toISOString();
  const localId = Crypto.randomUUID();
  const [categories, suppliers] = await Promise.all([
    getReferenceCache<Category[]>(currentStoreId, "categories"),
    getReferenceCache<Supplier[]>(currentStoreId, "suppliers"),
  ]);
  const localProduct: Product = {
    id: localId,
    name: payload.name,
    description: payload.description ?? null,
    brand: payload.brand ?? null,
    sku: payload.sku ?? null,
    barcode: payload.barcode ?? null,
    unit: payload.unit ?? "unit",
    purchasePrice: String(payload.purchasePrice),
    salePrice: String(payload.salePrice),
    stockQuantity: "0",
    minimumStock: String(payload.minimumStock ?? 0),
    trackExpiry: payload.trackExpiry ?? false,
    status: "ACTIVE",
    serverVersion: 0,
    syncStatus: "PENDING",
    category: cachedCategory(categories ?? [], payload.categoryId),
    defaultSupplier: cachedSupplier(
      suppliers ?? [],
      payload.defaultSupplierId,
    ),
    batches: [],
    createdAt: now,
    updatedAt: now,
  };

  await saveLocalProductWithMutation(
    currentStoreId,
    localProduct,
    "CREATE",
    payload,
    null,
    Crypto.randomUUID(),
  );
  notify(true);

  if (isOnline()) {
    await synchronize();
    return (await getCachedProduct(currentStoreId, localId)) ?? localProduct;
  }

  return localProduct;
}

async function updateProduct(
  id: string,
  payload: ProductUpdatePayload,
): Promise<Product> {
  const currentStoreId = await prepare();
  const current = await product(id);
  const now = new Date().toISOString();
  const [categories, suppliers] = await Promise.all([
    getReferenceCache<Category[]>(currentStoreId, "categories"),
    getReferenceCache<Supplier[]>(currentStoreId, "suppliers"),
  ]);
  const localProduct: Product = {
    ...current,
    ...payload,
    description:
      payload.description !== undefined
        ? payload.description || null
        : current.description,
    brand:
      payload.brand !== undefined ? payload.brand || null : current.brand,
    sku: payload.sku !== undefined ? payload.sku || null : current.sku,
    barcode:
      payload.barcode !== undefined ? payload.barcode || null : current.barcode,
    purchasePrice:
      payload.purchasePrice !== undefined
        ? String(payload.purchasePrice)
        : current.purchasePrice,
    salePrice:
      payload.salePrice !== undefined
        ? String(payload.salePrice)
        : current.salePrice,
    minimumStock:
      payload.minimumStock !== undefined
        ? String(payload.minimumStock)
        : current.minimumStock,
    category:
      payload.categoryId !== undefined
        ? cachedCategory(categories ?? [], payload.categoryId)
        : current.category,
    defaultSupplier:
      payload.defaultSupplierId !== undefined
        ? cachedSupplier(suppliers ?? [], payload.defaultSupplierId)
        : current.defaultSupplier,
    updatedAt: now,
    syncStatus: "PENDING",
  };
  const { baseServerVersion: _ignoredVersion, ...queuedPayload } = payload;

  await saveLocalProductWithMutation(
    currentStoreId,
    localProduct,
    "UPDATE",
    queuedPayload,
    current.serverVersion || null,
    Crypto.randomUUID(),
  );
  notify(true);

  if (isOnline()) {
    await synchronize();
    return (await getCachedProduct(currentStoreId, id)) ?? localProduct;
  }

  return localProduct;
}

async function referenceData<T>(
  key: string,
  loader: () => Promise<T>,
): Promise<T> {
  const currentStoreId = await prepare();

  if (isOnline()) {
    try {
      const remote = await loader();
      await setReferenceCache(currentStoreId, key, remote);
      return remote;
    } catch (error) {
      return fallbackOrThrow(
        () => getReferenceCache<T>(currentStoreId, key),
        error,
      );
    }
  }

  const cached = await getReferenceCache<T>(currentStoreId, key);
  if (cached !== null) return cached;
  throw new ApiError(
    "This information has not been saved on this device yet.",
    404,
    "OFFLINE_DATA_NOT_CACHED",
  );
}

async function lowStock(): Promise<Product[]> {
  const result = await products({ lowStock: true, limit: 200 });
  return result.items;
}

async function expiring(days = 30) {
  const currentStoreId = await prepare();

  if (isOnline()) {
    try {
      const remote = await remoteApi.expiring(days);
      await setReferenceCache(currentStoreId, `expiring:${days}`, remote);
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 0) throw error;
    }
  }

  const cached = await listCachedExpiringBatches(currentStoreId, days);
  return cached;
}

async function cachedExpiring(days = 30): Promise<ExpiringBatch[]> {
  const currentStoreId = await prepare();
  return listCachedExpiringBatches(currentStoreId, days);
}

async function dismissExpiryAlert(batchId: string): Promise<void> {
  const currentStoreId = await prepare();
  await markExpiryAlertDismissed(currentStoreId, batchId);
  notify(true);

  if (isOnline()) {
    await remoteApi
      .dismissExpiryAlert(batchId)
      .then(() => markExpiryAlertDismissalSynced(currentStoreId, batchId))
      .catch(() => undefined);
  }
}

async function movements(limit = 8): Promise<MovementListResponse> {
  const currentStoreId = await prepare();
  const cacheKey = `movements:${limit}`;
  const emptyMovements: MovementListResponse = {
    items: [],
    pagination: { total: 0, limit, offset: 0 },
  };

  if (isOnline()) {
    try {
      const remote = await remoteApi.movements(limit);
      await setReferenceCache(currentStoreId, cacheKey, remote);
      return remote;
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 0) throw error;
    }
  }

  return (
    (await getReferenceCache<MovementListResponse>(
      currentStoreId,
      cacheKey,
    )) ?? emptyMovements
  );
}

async function refreshOfflineSnapshot(): Promise<void> {
  const currentStoreId = await prepare();
  const session = getSession();
  const [allProducts, allCustomers, categories, suppliers, settings] =
    await Promise.all([
      fetchAllRemoteProducts(),
      fetchAllRemoteCustomers(),
      remoteApi.categories(),
      remoteApi.suppliers(),
      remoteApi.settings(),
    ]);
  const [allSales, expiringItems, movementResult] = await Promise.all([
    fetchAllRemoteSales(),
    remoteApi.expiring(settings.expiryAlertDays),
    session?.user.role === "CASHIER"
      ? Promise.resolve<MovementListResponse>({
          items: [],
          pagination: { total: 0, limit: 0, offset: 0 },
        })
      : remoteApi.movements(8),
  ]);

  await cacheRemoteProducts(currentStoreId, allProducts);
  await cacheRemoteCustomers(currentStoreId, allCustomers);
  await cacheRemoteSales(currentStoreId, allSales);
  await reconcileRemoteProducts(
    currentStoreId,
    allProducts.map((product) => product.id),
  );
  await reconcileRemoteCustomers(
    currentStoreId,
    allCustomers.map((customer) => customer.id),
  );

  await Promise.all([
    setReferenceCache(currentStoreId, "categories", categories),
    setReferenceCache(currentStoreId, "suppliers", suppliers),
    setReferenceCache(currentStoreId, "settings", settings),
    setReferenceCache(
      currentStoreId,
      `expiring:${settings.expiryAlertDays}`,
      expiringItems,
    ),
    setReferenceCache(currentStoreId, "movements:8", movementResult),
  ]);
  setActiveCurrency(settings.currency);
  await markStoreSynced(currentStoreId);
}

async function fetchAllRemoteCustomers(): Promise<Customer[]> {
  const limit = 200;
  let offset = 0;
  const items: Customer[] = [];

  while (true) {
    const page = await remoteApi.customers({ limit, offset });
    items.push(...page.items);
    offset += page.items.length;
    if (offset >= page.pagination.total || page.items.length === 0) break;
  }

  return items;
}

async function fetchAllRemoteProducts(): Promise<Product[]> {
  const limit = 200;
  let offset = 0;
  const items: Product[] = [];

  while (true) {
    const page = await remoteApi.products({ limit, offset });
    items.push(...page.items);
    offset += page.items.length;
    if (offset >= page.pagination.total || page.items.length === 0) break;
  }

  return items;
}

async function fetchAllRemoteSales(): Promise<Sale[]> {
  const limit = 200;
  let offset = 0;
  const items: Sale[] = [];

  while (true) {
    const page = await remoteApi.sales({ limit, offset });
    items.push(...page.items);
    offset += page.items.length;
    if (offset >= page.pagination.total || page.items.length === 0) break;
  }

  return items;
}

async function synchronize(): Promise<void> {
  if (!isOnline() || !getSession()) return;

  const currentStoreId = await prepare();
  if (syncPromise) {
    if (syncStoreId === currentStoreId) return syncPromise;
    return;
  }

  const generation = syncGeneration;
  syncStoreId = currentStoreId;
  const promise = runSynchronization(currentStoreId, generation).finally(() => {
    if (syncPromise === promise) {
      syncPromise = null;
    }
    if (syncStoreId === currentStoreId && syncGeneration === generation) {
      syncStoreId = null;
      syncing = false;
    }
  });
  syncPromise = promise;
  return promise;
}

async function runSynchronization(
  currentStoreId: string,
  generation: number,
): Promise<void> {
  syncing = true;
  notify(false);

  try {
    if (!syncStillValid(currentStoreId, generation)) return;

    const items = await pendingQueueItems(currentStoreId);
    for (const item of items) {
      if (!isOnline() || !syncStillValid(currentStoreId, generation)) break;
      await markQueueSyncing(item.id);
      if (!syncStillValid(currentStoreId, generation)) {
        await returnQueueToPending(
          item.id,
          "Sync paused because the active store changed.",
        );
        break;
      }
      try {
        await synchronizeItem(item, generation);
      } catch (error) {
        if (error instanceof ApiError && error.status === 0) {
          await returnQueueToPending(item.id, error.message);
          break;
        }

        await handlePermanentSyncError(item, error);
      }
    }

    if (isOnline() && syncStillValid(currentStoreId, generation)) {
      await synchronizeExpiryAlertDismissals(currentStoreId);
    }
  } finally {
    if (syncGeneration === generation) {
      syncing = false;
      notify(true);
    }
  }
}

async function synchronizeExpiryAlertDismissals(
  currentStoreId: string,
): Promise<void> {
  const batchIds = await pendingExpiryAlertDismissals(currentStoreId);

  for (const batchId of batchIds) {
    if (!isOnline()) break;

    try {
      await remoteApi.dismissExpiryAlert(batchId);
      await markExpiryAlertDismissalSynced(currentStoreId, batchId);
    } catch (error) {
      if (error instanceof ApiError && error.status === 0) break;
      if (error instanceof ApiError && error.status === 404) {
        await markExpiryAlertDismissalSynced(currentStoreId, batchId);
        continue;
      }
      break;
    }
  }
}

async function synchronizeItem(
  item: SyncQueueItem,
  generation: number,
): Promise<void> {
  if (!syncStillValid(item.storeId, generation)) {
    await returnQueueToPending(
      item.id,
      "Sync paused because the active store changed.",
    );
    return;
  }

  if (item.entityType === "SALE") {
    await synchronizeSaleItem(item, generation);
    return;
  }

  if (item.entityType === "CUSTOMER") {
    await synchronizeCustomerItem(item, generation);
    return;
  }

  if (item.operation === "CREATE") {
    const created = await remoteApi.createProduct(
      cleanCreatePayload(item.payload as ProductPayload),
    );
    await completeCreateMutation(item, created);
    return;
  }

  const serverId = await resolveProductId(item.storeId, item.entityId);
  try {
    if (await pauseQueueIfInvalid(item, generation)) return;
    const updated = await remoteApi.updateProduct(serverId, {
      ...item.payload,
      baseServerVersion: item.baseServerVersion ?? undefined,
    });
    await completeUpdateMutation(item, updated);
  } catch (error) {
    if (
      error instanceof ApiError &&
      error.status === 409 &&
      error.code === "PRODUCT_SYNC_CONFLICT"
    ) {
      await resolveUpdateConflict(item, serverId, generation);
      return;
    }
    throw error;
  }
}

async function synchronizeSaleItem(
  item: SyncQueueItem,
  generation: number,
): Promise<void> {
  const payload = item.payload as CreateSalePayload;
  const resolvedPayload: CreateSalePayload = {
    ...payload,
    offlineId: payload.offlineId ?? item.entityId,
    customerId: payload.customerId
      ? await resolveEntityId(item.storeId, payload.customerId)
      : undefined,
    items: await Promise.all(
      payload.items.map(async (saleItem) => ({
        ...saleItem,
        productId: await resolveProductId(item.storeId, saleItem.productId),
      })),
    ),
  };
  if (await pauseQueueIfInvalid(item, generation)) return;
  const created = await remoteApi.createSale(resolvedPayload);
  await completeSaleMutation(item, created);
  if (syncStillValid(item.storeId, generation)) {
    await refreshOfflineSnapshot().catch(() => undefined);
  }
}

async function synchronizeCustomerItem(
  item: SyncQueueItem,
  generation: number,
): Promise<void> {
  if (item.operation === "CREATE") {
    const created = await remoteApi.createCustomer(
      cleanCustomerPayload(item.payload as CustomerPayload),
    );
    await completeCustomerCreateMutation(item, created);
    return;
  }

  const serverId = await resolveEntityId(item.storeId, item.entityId);
  try {
    if (await pauseQueueIfInvalid(item, generation)) return;
    const updated = await remoteApi.updateCustomer(serverId, {
      ...(item.payload as CustomerUpdatePayload),
      baseServerVersion: item.baseServerVersion ?? undefined,
    });
    await completeCustomerUpdateMutation(item, updated);
  } catch (error) {
    if (
      error instanceof ApiError &&
      error.status === 409 &&
      error.code === "CUSTOMER_SYNC_CONFLICT"
    ) {
      const current = await remoteApi.customer(serverId);
      await markCustomerMutationConflict(
        item,
        current,
        "Another device has a newer version. The server copy was kept.",
      );
      return;
    }
    throw error;
  }
}

async function resolveUpdateConflict(
  item: SyncQueueItem,
  serverId: string,
  generation: number,
): Promise<void> {
  if (await pauseQueueIfInvalid(item, generation)) return;
  const currentServerProduct = await remoteApi.product(serverId);

  if (
    shouldRetryClientUpdate(
      item.clientUpdatedAt,
      currentServerProduct.updatedAt,
    )
  ) {
    try {
      if (await pauseQueueIfInvalid(item, generation)) return;
      const updated = await remoteApi.updateProduct(serverId, {
        ...item.payload,
        baseServerVersion: currentServerProduct.serverVersion,
      });
      await completeUpdateMutation(item, updated);
      return;
    } catch {
      // A second concurrent write falls through to a visible conflict.
    }
  }

  await markMutationConflict(
    item,
    currentServerProduct,
    "Another device has a newer version. The server copy was kept.",
  );
}

async function handlePermanentSyncError(
  item: SyncQueueItem,
  error: unknown,
): Promise<void> {
  const message =
    error instanceof Error ? error.message : "The change could not be synced.";

  if (item.entityType === "SALE") {
    await markSaleConflict(item, message);
    if (isOnline()) {
      await refreshOfflineSnapshot().catch(() => undefined);
    }
    return;
  }

  if (item.entityType === "CUSTOMER") {
    if (item.operation === "UPDATE") {
      try {
        const serverId = await resolveEntityId(item.storeId, item.entityId);
        const current = await remoteApi.customer(serverId);
        await markCustomerMutationConflict(item, current, message);
        return;
      } catch {
        // Keep the optimistic copy when the server record cannot be loaded.
      }
    }

    await markCustomerMutationErrorConflict(item, message);
    return;
  }

  if (item.operation === "UPDATE") {
    try {
      const serverId = await resolveProductId(item.storeId, item.entityId);
      const current = await remoteApi.product(serverId);
      await markMutationConflict(item, current, message);
      return;
    } catch {
      // Keep the optimistic copy when the server record cannot be loaded.
    }
  }

  await markMutationErrorConflict(item, message);
}

function cleanCreatePayload(payload: ProductPayload): ProductPayload {
  return {
    ...payload,
    categoryId: payload.categoryId || undefined,
    defaultSupplierId: payload.defaultSupplierId || undefined,
  };
}

function cleanCustomerPayload(payload: CustomerPayload): CustomerPayload {
  return {
    ...payload,
    phone: payload.phone || undefined,
    address: payload.address || undefined,
    notes: payload.notes || undefined,
  };
}

async function summary(): Promise<SyncSummary> {
  const currentStoreId = await prepare();
  const value = await getSyncSummary(currentStoreId);
  return { ...value, syncing };
}

async function retryFailedSync(): Promise<number> {
  const currentStoreId = await prepare();
  const retryCount = await retryFailedQueueItems(currentStoreId);
  notify(true);
  if (retryCount > 0 && isOnline()) {
    await synchronize();
  }
  return retryCount;
}

function subscribe(listener: RepositoryListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify(dataChanged: boolean): void {
  listeners.forEach((listener) => listener({ dataChanged }));
}

function notifyOfflineChange(): void {
  notify(true);
}

function resetRuntimeState(): void {
  syncGeneration += 1;
  syncPromise = null;
  syncStoreId = null;
  syncing = false;
  notify(true);
}

function syncStillValid(store: string, generation: number): boolean {
  return (
    syncGeneration === generation &&
    getSession()?.user.storeId === store
  );
}

async function pauseQueueIfInvalid(
  item: SyncQueueItem,
  generation: number,
): Promise<boolean> {
  if (syncStillValid(item.storeId, generation)) return false;
  await returnQueueToPending(
    item.id,
    "Sync paused because the active store changed.",
  );
  return true;
}

export const inventoryRepository = {
  products,
  product,
  productByBarcode,
  createProduct,
  updateProduct,
  categories: () => referenceData("categories", remoteApi.categories),
  suppliers: () => referenceData("suppliers", remoteApi.suppliers),
  lowStock,
  expiring,
  cachedExpiring,
  dismissExpiryAlert,
  movements,
  refreshOfflineSnapshot,
  synchronize,
  summary,
  retryFailedSync,
  subscribe,
  notifyOfflineChange,
  resetRuntimeState,
  connectivity: getConnectivityState,
};
