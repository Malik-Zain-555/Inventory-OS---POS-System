import type {
  Product,
  ProductPayload,
  CustomerPayload,
  CustomerUpdatePayload,
  CreateSalePayload,
  SyncQueueStatus,
} from "../../types/api";

export type SyncOperation = "CREATE" | "UPDATE";
export type SyncEntityType = "PRODUCT" | "SALE" | "CUSTOMER";

export type SyncQueueItem = {
  id: string;
  storeId: string;
  entityType: SyncEntityType;
  entityId: string;
  operation: SyncOperation;
  payload:
    | ProductPayload
    | Partial<ProductPayload>
    | CustomerPayload
    | CustomerUpdatePayload
    | CreateSalePayload;
  baseServerVersion: number | null;
  clientUpdatedAt: string;
  status: SyncQueueStatus;
  attempts: number;
  lastError: string | null;
  createdAt: string;
};

export type CachedProduct = {
  product: Product;
  syncStatus: Product["syncStatus"];
};
