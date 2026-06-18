import * as SQLite from "expo-sqlite";

import type {
  Category,
  Customer,
  CustomerListResponse,
  CustomerPayload,
  CustomerUpdatePayload,
  CreateSalePayload,
  ExpiringBatch,
  Product,
  ProductListResponse,
  ProductPayload,
  Sale,
  Supplier,
  SyncQueueItemSummary,
  SyncSummary,
} from "../../types/api";
import type { SyncOperation, SyncQueueItem } from "./types";

const DATABASE_NAME = "inventory-os.db";

type ProductRow = {
  id: string;
  payload: string;
  sync_status: "SYNCED" | "PENDING" | "CONFLICT";
};

type SaleRow = {
  id: string;
  payload: string;
  sync_status: "SYNCED" | "PENDING" | "CONFLICT";
};

type CustomerRow = {
  id: string;
  payload: string;
  sync_status: "SYNCED" | "PENDING" | "CONFLICT";
};

type TableColumnRow = {
  name: string;
};

type QueueRow = {
  id: string;
  store_id: string;
  entity_type: "PRODUCT" | "SALE" | "CUSTOMER";
  entity_id: string;
  operation: SyncOperation;
  payload: string;
  base_server_version: number | null;
  client_updated_at: string;
  status: "PENDING" | "SYNCING" | "CONFLICT";
  attempts: number;
  last_error: string | null;
  created_at: string;
};

type ReferenceRow = {
  payload: string;
};

type CountRow = {
  count: number;
};

type ValueRow = {
  value: string;
};

type DismissedExpiryRow = {
  batch_id: string;
  dismissed_at: string;
  synced_at: string | null;
};

let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;

export async function initializeOfflineDatabase(): Promise<void> {
  await database();
}

async function database(): Promise<SQLite.SQLiteDatabase> {
  if (!databasePromise) {
    databasePromise = SQLite.openDatabaseAsync(DATABASE_NAME).then(
      async (db) => {
        await db.execAsync(`
          PRAGMA journal_mode = WAL;
          PRAGMA foreign_keys = ON;

          CREATE TABLE IF NOT EXISTS product_cache (
            store_id TEXT NOT NULL,
            id TEXT NOT NULL,
            barcode TEXT,
            payload TEXT NOT NULL,
            sync_status TEXT NOT NULL DEFAULT 'SYNCED',
            server_version INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL,
            PRIMARY KEY (store_id, id)
          );

          CREATE INDEX IF NOT EXISTS product_cache_store_updated_idx
            ON product_cache (store_id, updated_at);

          CREATE TABLE IF NOT EXISTS reference_cache (
            store_id TEXT NOT NULL,
            cache_key TEXT NOT NULL,
            payload TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            PRIMARY KEY (store_id, cache_key)
          );

          CREATE TABLE IF NOT EXISTS sync_queue (
            id TEXT PRIMARY KEY NOT NULL,
            store_id TEXT NOT NULL,
            entity_type TEXT NOT NULL,
            entity_id TEXT NOT NULL,
            operation TEXT NOT NULL,
            payload TEXT NOT NULL,
            base_server_version INTEGER,
            client_updated_at TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'PENDING',
            attempts INTEGER NOT NULL DEFAULT 0,
            last_error TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );

          CREATE INDEX IF NOT EXISTS sync_queue_store_status_idx
            ON sync_queue (store_id, status, created_at);

          CREATE TABLE IF NOT EXISTS sale_cache (
            store_id TEXT NOT NULL,
            id TEXT NOT NULL,
            payload TEXT NOT NULL,
            sync_status TEXT NOT NULL DEFAULT 'SYNCED',
            created_at TEXT NOT NULL,
            PRIMARY KEY (store_id, id)
          );

          CREATE INDEX IF NOT EXISTS sale_cache_store_created_idx
            ON sale_cache (store_id, created_at);

          CREATE TABLE IF NOT EXISTS customer_cache (
            store_id TEXT NOT NULL,
            id TEXT NOT NULL,
            phone TEXT,
            payload TEXT NOT NULL,
            sync_status TEXT NOT NULL DEFAULT 'SYNCED',
            server_version INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL,
            PRIMARY KEY (store_id, id)
          );

          CREATE INDEX IF NOT EXISTS customer_cache_store_updated_idx
            ON customer_cache (store_id, updated_at);

          CREATE INDEX IF NOT EXISTS customer_cache_store_phone_idx
            ON customer_cache (store_id, phone);

          CREATE TABLE IF NOT EXISTS id_alias (
            store_id TEXT NOT NULL,
            local_id TEXT NOT NULL,
            server_id TEXT NOT NULL,
            created_at TEXT NOT NULL,
            PRIMARY KEY (store_id, local_id)
          );

          CREATE TABLE IF NOT EXISTS sync_metadata (
            store_id TEXT NOT NULL,
            meta_key TEXT NOT NULL,
            value TEXT NOT NULL,
            PRIMARY KEY (store_id, meta_key)
          );

          CREATE TABLE IF NOT EXISTS expiry_alert_dismissal (
            store_id TEXT NOT NULL,
            batch_id TEXT NOT NULL,
            dismissed_at TEXT NOT NULL,
            synced_at TEXT,
            PRIMARY KEY (store_id, batch_id)
          );

          CREATE INDEX IF NOT EXISTS expiry_alert_dismissal_store_idx
            ON expiry_alert_dismissal (store_id, dismissed_at);
        `);

        const productColumns = await db.getAllAsync<TableColumnRow>(
          "PRAGMA table_info(product_cache)",
        );
        if (!productColumns.some((column) => column.name === "barcode")) {
          await db.execAsync("ALTER TABLE product_cache ADD COLUMN barcode TEXT");
        }

        const productsWithoutIndexedBarcode =
          await db.getAllAsync<ProductRow>(
            `SELECT id, payload, sync_status
             FROM product_cache
             WHERE barcode IS NULL`,
          );
        for (const row of productsWithoutIndexedBarcode) {
          const product = JSON.parse(row.payload) as Product;
          if (product.barcode) {
            await db.runAsync(
              `UPDATE product_cache
               SET barcode = ?
               WHERE id = ?`,
              product.barcode.trim(),
              row.id,
            );
          }
        }

        await db.execAsync(`
          CREATE INDEX IF NOT EXISTS product_cache_store_barcode_idx
            ON product_cache (store_id, barcode);
        `);

        const expiryDismissalColumns = await db.getAllAsync<TableColumnRow>(
          "PRAGMA table_info(expiry_alert_dismissal)",
        );
        if (
          !expiryDismissalColumns.some(
            (column) => column.name === "synced_at",
          )
        ) {
          await db.execAsync(
            "ALTER TABLE expiry_alert_dismissal ADD COLUMN synced_at TEXT",
          );
        }
        return db;
      },
    );
  }

  return databasePromise;
}

export async function cacheRemoteProducts(
  storeId: string,
  products: Product[],
): Promise<void> {
  const db = await database();
  for (const incoming of products) {
    const existing = await db.getFirstAsync<ProductRow>(
      `SELECT id, payload, sync_status
       FROM product_cache
       WHERE store_id = ? AND id = ?`,
      storeId,
      incoming.id,
    );

    if (existing && existing.sync_status !== "SYNCED") {
      continue;
    }

    const previous = existing
      ? (JSON.parse(existing.payload) as Product)
      : null;
    const product = {
      ...incoming,
      ...(incoming.batches === undefined && previous?.batches
        ? { batches: previous.batches }
        : {}),
      syncStatus: "SYNCED" as const,
    };
    await upsertProduct(db, storeId, product, "SYNCED");
  }
}

export async function reconcileRemoteProducts(
  storeId: string,
  serverProductIds: string[],
): Promise<void> {
  const db = await database();
  const cachedProducts = await db.getAllAsync<ProductRow>(
    `SELECT id, payload, sync_status
     FROM product_cache
     WHERE store_id = ?`,
    storeId,
  );
  const serverIds = new Set(serverProductIds);

  for (const product of cachedProducts) {
    if (product.sync_status === "SYNCED" && !serverIds.has(product.id)) {
      await db.runAsync(
        `DELETE FROM product_cache
         WHERE store_id = ? AND id = ?`,
        storeId,
        product.id,
      );
    }
  }
}

export async function cacheRemoteCustomers(
  storeId: string,
  customers: Customer[],
): Promise<void> {
  const db = await database();
  for (const incoming of customers) {
    const existing = await db.getFirstAsync<CustomerRow>(
      `SELECT id, payload, sync_status
       FROM customer_cache
       WHERE store_id = ? AND id = ?`,
      storeId,
      incoming.id,
    );

    if (existing && existing.sync_status !== "SYNCED") {
      continue;
    }

    const previous = existing
      ? (JSON.parse(existing.payload) as Customer)
      : null;
    const customer = {
      ...incoming,
      ...(incoming.sales === undefined && previous?.sales
        ? { sales: previous.sales }
        : {}),
      syncStatus: "SYNCED" as const,
    };
    await upsertCustomer(db, storeId, customer, "SYNCED");
  }
}

export async function reconcileRemoteCustomers(
  storeId: string,
  serverCustomerIds: string[],
): Promise<void> {
  const db = await database();
  const cachedCustomers = await db.getAllAsync<CustomerRow>(
    `SELECT id, payload, sync_status
     FROM customer_cache
     WHERE store_id = ?`,
    storeId,
  );
  const serverIds = new Set(serverCustomerIds);

  for (const customer of cachedCustomers) {
    if (customer.sync_status === "SYNCED" && !serverIds.has(customer.id)) {
      await db.runAsync(
        `DELETE FROM customer_cache
         WHERE store_id = ? AND id = ?`,
        storeId,
        customer.id,
      );
    }
  }
}

export async function saveLocalProductWithMutation(
  storeId: string,
  product: Product,
  operation: SyncOperation,
  payload: ProductPayload | Partial<ProductPayload>,
  baseServerVersion: number | null,
  queueId: string,
): Promise<void> {
  const db = await database();
  const now = product.updatedAt;

  await db.withTransactionAsync(async () => {
    await upsertProduct(db, storeId, product, "PENDING");
    const existing = await db.getFirstAsync<QueueRow>(
      `SELECT *
       FROM sync_queue
       WHERE store_id = ? AND entity_id = ?
         AND status IN ('PENDING', 'CONFLICT')
       ORDER BY created_at ASC
       LIMIT 1`,
      storeId,
      product.id,
    );

    if (existing) {
      const existingPayload =
        existing.status === "CONFLICT" && existing.operation === "UPDATE"
          ? {}
          : (JSON.parse(existing.payload) as Record<string, unknown>);
      const mergedPayload = {
        ...existingPayload,
        ...payload,
      };
      await db.runAsync(
        `UPDATE sync_queue
         SET payload = ?, base_server_version = ?, client_updated_at = ?,
             status = 'PENDING', attempts = 0, updated_at = ?, last_error = NULL
         WHERE id = ?`,
        JSON.stringify(mergedPayload),
        baseServerVersion,
        now,
        now,
        existing.id,
      );
      return;
    }

    await db.runAsync(
      `INSERT INTO sync_queue (
        id, store_id, entity_type, entity_id, operation, payload,
        base_server_version, client_updated_at, status, attempts,
        last_error, created_at, updated_at
      ) VALUES (?, ?, 'PRODUCT', ?, ?, ?, ?, ?, 'PENDING', 0, NULL, ?, ?)`,
      queueId,
      storeId,
      product.id,
      operation,
      JSON.stringify(payload),
      baseServerVersion,
      now,
      now,
      now,
    );
  });
}

export async function saveLocalCustomerWithMutation(
  storeId: string,
  customer: Customer,
  operation: SyncOperation,
  payload: CustomerPayload | CustomerUpdatePayload,
  baseServerVersion: number | null,
  queueId: string,
): Promise<void> {
  const db = await database();
  const now = customer.updatedAt;

  await db.withTransactionAsync(async () => {
    await upsertCustomer(db, storeId, customer, "PENDING");
    const existing = await db.getFirstAsync<QueueRow>(
      `SELECT *
       FROM sync_queue
       WHERE store_id = ? AND entity_type = 'CUSTOMER' AND entity_id = ?
         AND status IN ('PENDING', 'CONFLICT')
       ORDER BY created_at ASC
       LIMIT 1`,
      storeId,
      customer.id,
    );

    if (existing) {
      const existingPayload =
        existing.status === "CONFLICT" && existing.operation === "UPDATE"
          ? {}
          : (JSON.parse(existing.payload) as Record<string, unknown>);
      const mergedPayload = {
        ...existingPayload,
        ...payload,
      };
      await db.runAsync(
        `UPDATE sync_queue
         SET payload = ?, base_server_version = ?, client_updated_at = ?,
             status = 'PENDING', attempts = 0, updated_at = ?, last_error = NULL
         WHERE id = ?`,
        JSON.stringify(mergedPayload),
        baseServerVersion,
        now,
        now,
        existing.id,
      );
      return;
    }

    await db.runAsync(
      `INSERT INTO sync_queue (
        id, store_id, entity_type, entity_id, operation, payload,
        base_server_version, client_updated_at, status, attempts,
        last_error, created_at, updated_at
      ) VALUES (?, ?, 'CUSTOMER', ?, ?, ?, ?, ?, 'PENDING', 0, NULL, ?, ?)`,
      queueId,
      storeId,
      customer.id,
      operation,
      JSON.stringify(payload),
      baseServerVersion,
      now,
      now,
      now,
    );
  });
}

export async function saveLocalSaleWithMutation(
  storeId: string,
  sale: Sale,
  payload: CreateSalePayload,
  queueId: string,
): Promise<void> {
  const db = await database();
  const now = sale.createdAt;

  await db.withTransactionAsync(async () => {
    await upsertSale(db, storeId, sale, "PENDING");

    for (const item of sale.items) {
      const row = await db.getFirstAsync<ProductRow>(
        `SELECT id, payload, sync_status
         FROM product_cache
         WHERE store_id = ? AND id = ?`,
        storeId,
        item.productId,
      );

      if (!row) {
        throw new Error(`${item.productName} is not cached on this device.`);
      }

      const product = JSON.parse(row.payload) as Product;
      const quantity = Number(item.quantity);
      const currentStock = Number(product.stockQuantity);
      const nextStock = currentStock - quantity;

      if (nextStock < 0) {
        throw new Error(`${product.name} does not have enough stock.`);
      }

      const nextProduct: Product = {
        ...product,
        stockQuantity: formatQuantityValue(nextStock),
        updatedAt: now,
        batches: consumeCachedBatches(product.batches, quantity),
      };

      await upsertProduct(db, storeId, nextProduct, row.sync_status);
    }

    await db.runAsync(
      `INSERT INTO sync_queue (
        id, store_id, entity_type, entity_id, operation, payload,
        base_server_version, client_updated_at, status, attempts,
        last_error, created_at, updated_at
      ) VALUES (?, ?, 'SALE', ?, 'CREATE', ?, NULL, ?, 'PENDING', 0, NULL, ?, ?)`,
      queueId,
      storeId,
      sale.id,
      JSON.stringify(payload),
      now,
      now,
      now,
    );
  });
}

export async function getCachedProduct(
  storeId: string,
  requestedId: string,
): Promise<Product | null> {
  const db = await database();
  const id = await resolveProductId(storeId, requestedId);
  const row = await db.getFirstAsync<ProductRow>(
    `SELECT id, payload, sync_status
     FROM product_cache
     WHERE store_id = ? AND id = ?`,
    storeId,
    id,
  );

  if (!row) return null;
  return {
    ...(JSON.parse(row.payload) as Product),
    syncStatus: row.sync_status,
  };
}

export async function getCachedProductByBarcode(
  storeId: string,
  barcode: string,
): Promise<Product | null> {
  const db = await database();
  const row = await db.getFirstAsync<ProductRow>(
    `SELECT id, payload, sync_status
     FROM product_cache
     WHERE store_id = ? AND barcode = ?
     LIMIT 1`,
    storeId,
    barcode.trim(),
  );

  if (!row) return null;
  return {
    ...(JSON.parse(row.payload) as Product),
    syncStatus: row.sync_status,
  };
}

export async function getCachedCustomer(
  storeId: string,
  requestedId: string,
): Promise<Customer | null> {
  const db = await database();
  const id = await resolveEntityId(storeId, requestedId);
  const row = await db.getFirstAsync<CustomerRow>(
    `SELECT id, payload, sync_status
     FROM customer_cache
     WHERE store_id = ? AND id = ?`,
    storeId,
    id,
  );

  if (!row) return null;
  return {
    ...(JSON.parse(row.payload) as Customer),
    syncStatus: row.sync_status,
  };
}

export async function getCachedSalesForCustomer(
  storeId: string,
  requestedCustomerId: string,
): Promise<Sale[]> {
  const db = await database();
  const customerId = await resolveEntityId(storeId, requestedCustomerId);
  const rows = await db.getAllAsync<SaleRow>(
    `SELECT id, payload, sync_status
     FROM sale_cache
     WHERE store_id = ?
     ORDER BY created_at DESC`,
    storeId,
  );

  return rows
    .map((row) => ({
      ...(JSON.parse(row.payload) as Sale),
      syncStatus: row.sync_status,
    }))
    .filter((sale) => sale.customerId === customerId || sale.customer?.id === customerId);
}

export async function cacheRemoteSale(
  storeId: string,
  sale: Sale,
): Promise<void> {
  const db = await database();
  await upsertSale(db, storeId, sale, "SYNCED");
}

export async function cacheRemoteSales(
  storeId: string,
  sales: Sale[],
): Promise<void> {
  const db = await database();
  await db.withTransactionAsync(async () => {
    for (const sale of sales) {
      await upsertSale(db, storeId, sale, "SYNCED");
    }
  });
}

export async function getCachedSale(
  storeId: string,
  requestedId: string,
): Promise<Sale | null> {
  const db = await database();
  const id = await resolveProductId(storeId, requestedId);
  const row = await db.getFirstAsync<SaleRow>(
    `SELECT id, payload, sync_status
     FROM sale_cache
     WHERE store_id = ? AND id = ?`,
    storeId,
    id,
  );

  if (!row) return null;
  return {
    ...(JSON.parse(row.payload) as Sale),
    syncStatus: row.sync_status,
  };
}

export async function listCachedProducts(
  storeId: string,
  filters: {
    query?: string;
    lowStock?: boolean;
    limit?: number;
    offset?: number;
  },
): Promise<ProductListResponse> {
  const db = await database();
  const rows = await db.getAllAsync<ProductRow>(
    `SELECT id, payload, sync_status
     FROM product_cache
     WHERE store_id = ?
     ORDER BY updated_at DESC`,
    storeId,
  );
  const query = filters.query?.trim().toLocaleLowerCase();
  const filtered = rows
    .map((row) => ({
      ...(JSON.parse(row.payload) as Product),
      syncStatus: row.sync_status,
    }))
    .filter((product) => product.status === "ACTIVE")
    .filter((product) => {
      if (!query) return true;
      return [
        product.name,
        product.brand,
        product.sku,
        product.barcode,
      ].some((value) => value?.toLocaleLowerCase().includes(query));
    })
    .filter((product) => {
      if (!filters.lowStock) return true;
      const minimum = Number(product.minimumStock);
      return minimum > 0 && Number(product.stockQuantity) <= minimum;
    })
    .sort((left, right) => left.name.localeCompare(right.name));
  const offset = filters.offset ?? 0;
  const limit = filters.limit ?? 50;

  return {
    items: filtered.slice(offset, offset + limit),
    pagination: {
      total: filtered.length,
      limit,
      offset,
    },
  };
}

export async function listCachedCustomers(
  storeId: string,
  filters: {
    query?: string;
    limit?: number;
    offset?: number;
  },
): Promise<CustomerListResponse> {
  const db = await database();
  const rows = await db.getAllAsync<CustomerRow>(
    `SELECT id, payload, sync_status
     FROM customer_cache
     WHERE store_id = ?
     ORDER BY updated_at DESC`,
    storeId,
  );
  const query = filters.query?.trim().toLocaleLowerCase();
  const filtered = rows
    .map((row) => ({
      ...(JSON.parse(row.payload) as Customer),
      syncStatus: row.sync_status,
    }))
    .filter((customer) => {
      if (!query) return true;
      return [
        customer.name,
        customer.phone,
        customer.address,
        customer.notes,
      ].some((value) => value?.toLocaleLowerCase().includes(query));
    })
    .sort((left, right) => left.name.localeCompare(right.name));
  const offset = filters.offset ?? 0;
  const limit = filters.limit ?? 50;

  return {
    items: filtered.slice(offset, offset + limit),
    pagination: {
      total: filtered.length,
      limit,
      offset,
    },
  };
}

export async function setReferenceCache(
  storeId: string,
  key: string,
  value: unknown,
): Promise<void> {
  const db = await database();
  await db.runAsync(
    `INSERT INTO reference_cache (store_id, cache_key, payload, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(store_id, cache_key) DO UPDATE SET
       payload = excluded.payload,
       updated_at = excluded.updated_at`,
    storeId,
    key,
    JSON.stringify(value),
    new Date().toISOString(),
  );
}

export async function getReferenceCache<T>(
  storeId: string,
  key: string,
): Promise<T | null> {
  const db = await database();
  const row = await db.getFirstAsync<ReferenceRow>(
    `SELECT payload
     FROM reference_cache
     WHERE store_id = ? AND cache_key = ?`,
    storeId,
    key,
  );
  return row ? (JSON.parse(row.payload) as T) : null;
}

export async function markExpiryAlertDismissed(
  storeId: string,
  batchId: string,
  synced = false,
): Promise<void> {
  const db = await database();
  const now = new Date().toISOString();
  await db.runAsync(
    `INSERT INTO expiry_alert_dismissal (store_id, batch_id, dismissed_at, synced_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(store_id, batch_id) DO UPDATE SET
       dismissed_at = excluded.dismissed_at,
       synced_at = excluded.synced_at`,
    storeId,
    batchId,
    now,
    synced ? now : null,
  );
}

export async function pendingExpiryAlertDismissals(
  storeId: string,
): Promise<string[]> {
  const db = await database();
  const rows = await db.getAllAsync<DismissedExpiryRow>(
    `SELECT batch_id, dismissed_at, synced_at
     FROM expiry_alert_dismissal
     WHERE store_id = ? AND synced_at IS NULL
     ORDER BY dismissed_at ASC`,
    storeId,
  );
  return rows.map((row) => row.batch_id);
}

export async function markExpiryAlertDismissalSynced(
  storeId: string,
  batchId: string,
): Promise<void> {
  const db = await database();
  await db.runAsync(
    `UPDATE expiry_alert_dismissal
     SET synced_at = ?
     WHERE store_id = ? AND batch_id = ?`,
    new Date().toISOString(),
    storeId,
    batchId,
  );
}

export async function dismissedExpiryAlertIds(
  storeId: string,
): Promise<Set<string>> {
  const db = await database();
  const rows = await db.getAllAsync<DismissedExpiryRow>(
    `SELECT batch_id, dismissed_at, synced_at
     FROM expiry_alert_dismissal
     WHERE store_id = ?`,
    storeId,
  );
  return new Set(rows.map((row) => row.batch_id));
}

export async function listCachedExpiringBatches(
  storeId: string,
  days: number,
): Promise<ExpiringBatch[]> {
  const dismissed = await dismissedExpiryAlertIds(storeId);
  const byBatchId = new Map<string, ExpiringBatch>();
  const reference = await getReferenceCache<ExpiringBatch[]>(
    storeId,
    `expiring:${days}`,
  );

  for (const batch of reference ?? []) {
    if (!dismissed.has(batch.id) && isBatchInsideWindow(batch, days)) {
      byBatchId.set(batch.id, batch);
    }
  }

  const db = await database();
  const rows = await db.getAllAsync<ProductRow>(
    `SELECT id, payload, sync_status
     FROM product_cache
     WHERE store_id = ?`,
    storeId,
  );

  for (const row of rows) {
    const product = {
      ...(JSON.parse(row.payload) as Product),
      syncStatus: row.sync_status,
    };
    if (product.status !== "ACTIVE" || !product.batches) continue;

    for (const batch of product.batches) {
      const expiryDate = batch.expiryDate;
      if (!expiryDate || dismissed.has(batch.id)) continue;

      const candidate: ExpiringBatch = {
        id: batch.id,
        batchNumber: batch.batchNumber,
        expiryDate,
        quantityOnHand: batch.quantityOnHand,
        product,
        supplier: batch.supplier,
      };

      if (isBatchInsideWindow(candidate, days)) {
        byBatchId.set(candidate.id, candidate);
      }
    }
  }

  return [...byBatchId.values()].sort((left, right) => {
    const byExpiry = left.expiryDate.localeCompare(right.expiryDate);
    if (byExpiry !== 0) return byExpiry;
    return left.product.name.localeCompare(right.product.name);
  });
}

export function cachedCategory(
  categories: Category[],
  id?: string | null,
): Category | null {
  return categories.find((category) => category.id === id) ?? null;
}

export function cachedSupplier(
  suppliers: Supplier[],
  id?: string | null,
): Supplier | null {
  return suppliers.find((supplier) => supplier.id === id) ?? null;
}

export async function pendingQueueItems(
  storeId: string,
): Promise<SyncQueueItem[]> {
  const db = await database();
  await db.runAsync(
    `UPDATE sync_queue
     SET status = 'PENDING',
         last_error = COALESCE(last_error, 'Sync was interrupted; retrying.'),
         updated_at = ?
     WHERE store_id = ? AND status = 'SYNCING'`,
    new Date().toISOString(),
    storeId,
  );
  const rows = await db.getAllAsync<QueueRow>(
    `SELECT *
     FROM sync_queue
     WHERE store_id = ? AND status = 'PENDING'
     ORDER BY created_at ASC`,
    storeId,
  );
  return rows.map(queueRow);
}

export async function markQueueSyncing(id: string): Promise<void> {
  const db = await database();
  await db.runAsync(
    `UPDATE sync_queue
     SET status = 'SYNCING', attempts = attempts + 1, updated_at = ?
     WHERE id = ?`,
    new Date().toISOString(),
    id,
  );
}

export async function returnQueueToPending(
  id: string,
  error: string,
): Promise<void> {
  const db = await database();
  await db.runAsync(
    `UPDATE sync_queue
     SET status = 'PENDING', last_error = ?, updated_at = ?
     WHERE id = ?`,
    error,
    new Date().toISOString(),
    id,
  );
}

export async function completeCreateMutation(
  item: SyncQueueItem,
  product: Product,
): Promise<void> {
  const db = await database();
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `DELETE FROM product_cache WHERE store_id = ? AND id = ?`,
      item.storeId,
      item.entityId,
    );
    await upsertProduct(db, item.storeId, product, "SYNCED");
    await db.runAsync(
      `INSERT INTO id_alias (store_id, local_id, server_id, created_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(store_id, local_id) DO UPDATE SET
         server_id = excluded.server_id`,
      item.storeId,
      item.entityId,
      product.id,
      now,
    );
    await db.runAsync(`DELETE FROM sync_queue WHERE id = ?`, item.id);
    await setLastSyncedAt(db, item.storeId, now);
  });
}

export async function completeUpdateMutation(
  item: SyncQueueItem,
  product: Product,
): Promise<void> {
  const db = await database();
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    await upsertProduct(db, item.storeId, product, "SYNCED");
    await db.runAsync(`DELETE FROM sync_queue WHERE id = ?`, item.id);
    await setLastSyncedAt(db, item.storeId, now);
  });
}

export async function completeCustomerCreateMutation(
  item: SyncQueueItem,
  customer: Customer,
): Promise<void> {
  const db = await database();
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `DELETE FROM customer_cache WHERE store_id = ? AND id = ?`,
      item.storeId,
      item.entityId,
    );
    await upsertCustomer(db, item.storeId, customer, "SYNCED");
    await db.runAsync(
      `INSERT INTO id_alias (store_id, local_id, server_id, created_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(store_id, local_id) DO UPDATE SET
         server_id = excluded.server_id`,
      item.storeId,
      item.entityId,
      customer.id,
      now,
    );
    await db.runAsync(`DELETE FROM sync_queue WHERE id = ?`, item.id);
    await setLastSyncedAt(db, item.storeId, now);
  });
}

export async function completeCustomerUpdateMutation(
  item: SyncQueueItem,
  customer: Customer,
): Promise<void> {
  const db = await database();
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    await upsertCustomer(db, item.storeId, customer, "SYNCED");
    await db.runAsync(`DELETE FROM sync_queue WHERE id = ?`, item.id);
    await setLastSyncedAt(db, item.storeId, now);
  });
}

export async function completeSaleMutation(
  item: SyncQueueItem,
  sale: Sale,
): Promise<void> {
  const db = await database();
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `DELETE FROM sale_cache WHERE store_id = ? AND id = ?`,
      item.storeId,
      item.entityId,
    );
    await upsertSale(db, item.storeId, sale, "SYNCED");
    await db.runAsync(
      `INSERT INTO id_alias (store_id, local_id, server_id, created_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(store_id, local_id) DO UPDATE SET
         server_id = excluded.server_id`,
      item.storeId,
      item.entityId,
      sale.id,
      now,
    );
    await db.runAsync(`DELETE FROM sync_queue WHERE id = ?`, item.id);
    await setLastSyncedAt(db, item.storeId, now);
  });
}

export async function markSaleConflict(
  item: SyncQueueItem,
  message: string,
): Promise<void> {
  const db = await database();
  await db.withTransactionAsync(async () => {
    const row = await db.getFirstAsync<SaleRow>(
      `SELECT id, payload, sync_status
       FROM sale_cache
       WHERE store_id = ? AND id = ?`,
      item.storeId,
      item.entityId,
    );
    if (row) {
      const sale = JSON.parse(row.payload) as Sale;
      await upsertSale(db, item.storeId, sale, "CONFLICT");
    }
    await db.runAsync(
      `UPDATE sync_queue
       SET status = 'CONFLICT', last_error = ?, updated_at = ?
       WHERE id = ?`,
      message,
      new Date().toISOString(),
      item.id,
    );
  });
}

export async function markMutationConflict(
  item: SyncQueueItem,
  serverProduct: Product,
  message: string,
): Promise<void> {
  const db = await database();
  await db.withTransactionAsync(async () => {
    await upsertProduct(db, item.storeId, serverProduct, "CONFLICT");
    await db.runAsync(
      `UPDATE sync_queue
       SET status = 'CONFLICT', last_error = ?, updated_at = ?
       WHERE id = ?`,
      message,
      new Date().toISOString(),
      item.id,
    );
  });
}

export async function markCustomerMutationConflict(
  item: SyncQueueItem,
  serverCustomer: Customer,
  message: string,
): Promise<void> {
  const db = await database();
  await db.withTransactionAsync(async () => {
    await upsertCustomer(db, item.storeId, serverCustomer, "CONFLICT");
    await db.runAsync(
      `UPDATE sync_queue
       SET status = 'CONFLICT', last_error = ?, updated_at = ?
       WHERE id = ?`,
      message,
      new Date().toISOString(),
      item.id,
    );
  });
}

export async function markCustomerMutationErrorConflict(
  item: SyncQueueItem,
  message: string,
): Promise<void> {
  const db = await database();
  await db.withTransactionAsync(async () => {
    const row = await db.getFirstAsync<CustomerRow>(
      `SELECT id, payload, sync_status
       FROM customer_cache
       WHERE store_id = ? AND id = ?`,
      item.storeId,
      item.entityId,
    );
    if (row) {
      const customer = JSON.parse(row.payload) as Customer;
      await upsertCustomer(db, item.storeId, customer, "CONFLICT");
    }
    await db.runAsync(
      `UPDATE sync_queue
       SET status = 'CONFLICT', last_error = ?, updated_at = ?
       WHERE id = ?`,
      message,
      new Date().toISOString(),
      item.id,
    );
  });
}

export async function markMutationErrorConflict(
  item: SyncQueueItem,
  message: string,
): Promise<void> {
  const db = await database();
  await db.withTransactionAsync(async () => {
    const row = await db.getFirstAsync<ProductRow>(
      `SELECT id, payload, sync_status
       FROM product_cache
       WHERE store_id = ? AND id = ?`,
      item.storeId,
      item.entityId,
    );
    if (row) {
      const product = JSON.parse(row.payload) as Product;
      await upsertProduct(db, item.storeId, product, "CONFLICT");
    }
    await db.runAsync(
      `UPDATE sync_queue
       SET status = 'CONFLICT', last_error = ?, updated_at = ?
       WHERE id = ?`,
      message,
      new Date().toISOString(),
      item.id,
    );
  });
}

export async function getSyncSummary(storeId: string): Promise<SyncSummary> {
  const db = await database();
  const [pending, conflicts, lastSync, lastError, failedRows] =
    await Promise.all([
    db.getFirstAsync<CountRow>(
      `SELECT COUNT(*) AS count
       FROM sync_queue
       WHERE store_id = ? AND status IN ('PENDING', 'SYNCING')`,
      storeId,
    ),
    db.getFirstAsync<CountRow>(
      `SELECT COUNT(*) AS count
       FROM sync_queue
       WHERE store_id = ? AND status = 'CONFLICT'`,
      storeId,
    ),
    db.getFirstAsync<ValueRow>(
      `SELECT value
       FROM sync_metadata
       WHERE store_id = ? AND meta_key = 'last_synced_at'`,
      storeId,
    ),
    db.getFirstAsync<ValueRow>(
      `SELECT last_error AS value
       FROM sync_queue
       WHERE store_id = ? AND last_error IS NOT NULL
       ORDER BY updated_at DESC, created_at DESC
       LIMIT 1`,
      storeId,
    ),
    db.getAllAsync<QueueRow>(
      `SELECT *
       FROM sync_queue
       WHERE store_id = ? AND status = 'CONFLICT'
       ORDER BY updated_at DESC, created_at DESC
       LIMIT 10`,
      storeId,
    ),
  ]);

  return {
    pendingCount: pending?.count ?? 0,
    conflictCount: conflicts?.count ?? 0,
    syncing: false,
    lastSyncedAt: lastSync?.value ?? null,
    lastError: lastError?.value ?? null,
    failedItems: failedRows.map(queueItemSummary),
  };
}

export async function retryFailedQueueItems(storeId: string): Promise<number> {
  const db = await database();
  const now = new Date().toISOString();
  const failedRows = await db.getAllAsync<QueueRow>(
    `SELECT *
     FROM sync_queue
     WHERE store_id = ? AND status = 'CONFLICT'`,
    storeId,
  );

  await db.withTransactionAsync(async () => {
    for (const row of failedRows) {
      if (row.entity_type === "PRODUCT") {
        const cached = await db.getFirstAsync<ProductRow>(
          `SELECT id, payload, sync_status
           FROM product_cache
           WHERE store_id = ? AND id = ?`,
          storeId,
          row.entity_id,
        );
        if (cached) {
          await db.runAsync(
            `UPDATE product_cache
             SET sync_status = 'PENDING', payload = ?
             WHERE store_id = ? AND id = ?`,
            JSON.stringify({
              ...(JSON.parse(cached.payload) as Product),
              syncStatus: "PENDING",
            }),
            storeId,
            row.entity_id,
          );
        }
      } else if (row.entity_type === "CUSTOMER") {
        const cached = await db.getFirstAsync<CustomerRow>(
          `SELECT id, payload, sync_status
           FROM customer_cache
           WHERE store_id = ? AND id = ?`,
          storeId,
          row.entity_id,
        );
        if (cached) {
          await db.runAsync(
            `UPDATE customer_cache
             SET sync_status = 'PENDING', payload = ?
             WHERE store_id = ? AND id = ?`,
            JSON.stringify({
              ...(JSON.parse(cached.payload) as Customer),
              syncStatus: "PENDING",
            }),
            storeId,
            row.entity_id,
          );
        }
      } else if (row.entity_type === "SALE") {
        const cached = await db.getFirstAsync<SaleRow>(
          `SELECT id, payload, sync_status
           FROM sale_cache
           WHERE store_id = ? AND id = ?`,
          storeId,
          row.entity_id,
        );
        if (cached) {
          await db.runAsync(
            `UPDATE sale_cache
             SET sync_status = 'PENDING', payload = ?
             WHERE store_id = ? AND id = ?`,
            JSON.stringify({
              ...(JSON.parse(cached.payload) as Sale),
              syncStatus: "PENDING",
            }),
            storeId,
            row.entity_id,
          );
        }
      }
    }

    await db.runAsync(
      `UPDATE sync_queue
       SET status = 'PENDING',
           last_error = 'Manual retry requested.',
           updated_at = ?
       WHERE store_id = ? AND status = 'CONFLICT'`,
      now,
      storeId,
    );
  });

  return failedRows.length;
}

export async function markStoreSynced(storeId: string): Promise<void> {
  const db = await database();
  await setLastSyncedAt(db, storeId, new Date().toISOString());
}

export async function resolveProductId(
  storeId: string,
  id: string,
): Promise<string> {
  return resolveEntityId(storeId, id);
}

export async function resolveEntityId(
  storeId: string,
  id: string,
): Promise<string> {
  const db = await database();
  const row = await db.getFirstAsync<{ server_id: string }>(
    `SELECT server_id
     FROM id_alias
     WHERE store_id = ? AND local_id = ?`,
    storeId,
    id,
  );
  return row?.server_id ?? id;
}

async function upsertProduct(
  db: SQLite.SQLiteDatabase,
  storeId: string,
  product: Product,
  syncStatus: "SYNCED" | "PENDING" | "CONFLICT",
): Promise<void> {
  const stored = { ...product, syncStatus };
  await db.runAsync(
    `INSERT INTO product_cache (
      store_id, id, barcode, payload, sync_status, server_version, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(store_id, id) DO UPDATE SET
      barcode = excluded.barcode,
      payload = excluded.payload,
      sync_status = excluded.sync_status,
      server_version = excluded.server_version,
      updated_at = excluded.updated_at`,
    storeId,
    product.id,
    product.barcode?.trim() || null,
    JSON.stringify(stored),
    syncStatus,
    product.serverVersion,
    product.updatedAt,
  );
}

async function upsertSale(
  db: SQLite.SQLiteDatabase,
  storeId: string,
  sale: Sale,
  syncStatus: "SYNCED" | "PENDING" | "CONFLICT",
): Promise<void> {
  const stored = { ...sale, syncStatus };
  await db.runAsync(
    `INSERT INTO sale_cache (
      store_id, id, payload, sync_status, created_at
    ) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(store_id, id) DO UPDATE SET
      payload = excluded.payload,
      sync_status = excluded.sync_status,
      created_at = excluded.created_at`,
    storeId,
    sale.id,
    JSON.stringify(stored),
    syncStatus,
    sale.createdAt,
  );
}

async function upsertCustomer(
  db: SQLite.SQLiteDatabase,
  storeId: string,
  customer: Customer,
  syncStatus: "SYNCED" | "PENDING" | "CONFLICT",
): Promise<void> {
  const stored = { ...customer, syncStatus };
  await db.runAsync(
    `INSERT INTO customer_cache (
      store_id, id, phone, payload, sync_status, server_version, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(store_id, id) DO UPDATE SET
      phone = excluded.phone,
      payload = excluded.payload,
      sync_status = excluded.sync_status,
      server_version = excluded.server_version,
      updated_at = excluded.updated_at`,
    storeId,
    customer.id,
    customer.phone?.trim() || null,
    JSON.stringify(stored),
    syncStatus,
    customer.serverVersion,
    customer.updatedAt,
  );
}

function consumeCachedBatches(
  batches: Product["batches"],
  quantity: number,
): Product["batches"] {
  if (!batches || batches.length === 0) return batches;

  let remaining = quantity;
  return batches.map((batch) => {
    if (remaining <= 0) return batch;
    const current = Number(batch.quantityOnHand);
    const consumed = Math.min(current, remaining);
    remaining -= consumed;
    return {
      ...batch,
      quantityOnHand: formatQuantityValue(current - consumed),
    };
  });
}

function formatQuantityValue(value: number): string {
  return Number(value.toFixed(3)).toString();
}

function isBatchInsideWindow(batch: ExpiringBatch, days: number): boolean {
  if (Number(batch.quantityOnHand) <= 0) return false;
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const cutoff = new Date(today);
  cutoff.setUTCDate(cutoff.getUTCDate() + days);
  const expiry = new Date(`${batch.expiryDate.slice(0, 10)}T00:00:00.000Z`);

  return expiry <= cutoff;
}

async function setLastSyncedAt(
  db: SQLite.SQLiteDatabase,
  storeId: string,
  value: string,
): Promise<void> {
  await db.runAsync(
    `INSERT INTO sync_metadata (store_id, meta_key, value)
     VALUES (?, 'last_synced_at', ?)
     ON CONFLICT(store_id, meta_key) DO UPDATE SET
       value = excluded.value`,
    storeId,
    value,
  );
}

function queueRow(row: QueueRow): SyncQueueItem {
  return {
    id: row.id,
    storeId: row.store_id,
    entityType: row.entity_type,
    entityId: row.entity_id,
    operation: row.operation,
    payload: JSON.parse(row.payload) as SyncQueueItem["payload"],
    baseServerVersion: row.base_server_version,
    clientUpdatedAt: row.client_updated_at,
    status: row.status,
    attempts: row.attempts,
    lastError: row.last_error,
    createdAt: row.created_at,
  };
}

function queueItemSummary(row: QueueRow): SyncQueueItemSummary {
  return {
    id: row.id,
    entityType: row.entity_type,
    entityId: row.entity_id,
    operation: row.operation,
    status: row.status,
    attempts: row.attempts,
    lastError: row.last_error,
    createdAt: row.created_at,
  };
}
