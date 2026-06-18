import * as Crypto from "expo-crypto";

import type {
  Customer,
  CustomerListResponse,
  CustomerPayload,
  CustomerUpdatePayload,
  Sale,
} from "../../types/api";
import { isOnline } from "../connectivity";
import { ApiError, remoteApi } from "../remote-api";
import { getSession } from "../session-store";
import {
  cacheRemoteCustomers,
  getCachedCustomer,
  getCachedSalesForCustomer,
  initializeOfflineDatabase,
  listCachedCustomers,
  resolveEntityId,
  saveLocalCustomerWithMutation,
} from "./database";
import { inventoryRepository } from "./inventory-repository";

function storeId(): string {
  const id = getSession()?.user.storeId;
  if (!id) {
    throw new ApiError("Sign in to access customers.", 401, "AUTH_REQUIRED");
  }
  return id;
}

async function prepare(): Promise<string> {
  await initializeOfflineDatabase();
  return storeId();
}

async function customers(
  filters: {
    query?: string;
    limit?: number;
    offset?: number;
  } = {},
): Promise<CustomerListResponse> {
  const currentStoreId = await prepare();

  if (isOnline()) {
    try {
      const remote = await remoteApi.customers(filters);
      await cacheRemoteCustomers(currentStoreId, remote.items);
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 0) throw error;
    }
  }

  return listCachedCustomers(currentStoreId, filters);
}

async function customer(id: string): Promise<Customer> {
  const currentStoreId = await prepare();
  const cached = await getCachedCustomer(currentStoreId, id);

  if (cached?.syncStatus === "PENDING" || cached?.syncStatus === "CONFLICT") {
    return withCachedSales(currentStoreId, cached);
  }

  if (isOnline()) {
    const resolvedId = await resolveEntityId(currentStoreId, id);
    try {
      const remote = await remoteApi.customer(resolvedId);
      await cacheRemoteCustomers(currentStoreId, [remote]);
      const next = (await getCachedCustomer(currentStoreId, remote.id)) ?? remote;
      return withCachedSales(currentStoreId, next);
    } catch (error) {
      if (cached) return withCachedSales(currentStoreId, cached);
      throw error;
    }
  }

  if (cached) return withCachedSales(currentStoreId, cached);
  throw new ApiError(
    "This customer has not been saved on this device yet.",
    404,
    "OFFLINE_CUSTOMER_NOT_CACHED",
  );
}

async function createCustomer(payload: CustomerPayload): Promise<Customer> {
  const currentStoreId = await prepare();
  const now = new Date().toISOString();
  const localId = Crypto.randomUUID();
  const localCustomer: Customer = {
    id: localId,
    name: payload.name,
    phone: optional(payload.phone) ?? null,
    address: optional(payload.address) ?? null,
    notes: optional(payload.notes) ?? null,
    creditDue: String(payload.creditDue ?? 0),
    serverVersion: 0,
    syncStatus: "PENDING",
    purchaseCount: 0,
    sales: [],
    createdAt: now,
    updatedAt: now,
  };

  await saveLocalCustomerWithMutation(
    currentStoreId,
    localCustomer,
    "CREATE",
    cleanPayload(payload),
    null,
    Crypto.randomUUID(),
  );
  inventoryRepository.notifyOfflineChange();

  if (isOnline()) {
    await inventoryRepository.synchronize();
    return (await getCachedCustomer(currentStoreId, localId)) ?? localCustomer;
  }

  return localCustomer;
}

async function updateCustomer(
  id: string,
  payload: CustomerUpdatePayload,
): Promise<Customer> {
  const currentStoreId = await prepare();
  const current = await customer(id);
  const now = new Date().toISOString();
  const localCustomer: Customer = {
    ...current,
    ...payload,
    phone:
      payload.phone !== undefined ? optional(payload.phone) ?? null : current.phone,
    address:
      payload.address !== undefined
        ? optional(payload.address) ?? null
        : current.address,
    notes:
      payload.notes !== undefined ? optional(payload.notes) ?? null : current.notes,
    creditDue:
      payload.creditDue !== undefined
        ? String(payload.creditDue)
        : current.creditDue,
    updatedAt: now,
    syncStatus: "PENDING",
  };
  const { baseServerVersion: _ignoredVersion, ...queuedPayload } = payload;

  await saveLocalCustomerWithMutation(
    currentStoreId,
    localCustomer,
    "UPDATE",
    cleanPayload(queuedPayload),
    current.serverVersion || null,
    Crypto.randomUUID(),
  );
  inventoryRepository.notifyOfflineChange();

  if (isOnline()) {
    await inventoryRepository.synchronize();
    return (await getCachedCustomer(currentStoreId, id)) ?? localCustomer;
  }

  return localCustomer;
}

async function withCachedSales(
  store: string,
  customerValue: Customer,
): Promise<Customer> {
  const cachedSales = await getCachedSalesForCustomer(store, customerValue.id);
  const byId = new Map<string, Sale>();
  for (const sale of [...cachedSales, ...(customerValue.sales ?? [])]) {
    byId.set(sale.id, sale);
  }
  const sales = [...byId.values()].sort(
    (left, right) =>
      new Date(right.paidAt).getTime() - new Date(left.paidAt).getTime(),
  );

  return {
    ...customerValue,
    sales,
    purchaseCount: Math.max(customerValue.purchaseCount ?? 0, sales.length),
  };
}

function optional(value?: string | null): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function cleanPayload<T extends CustomerPayload | CustomerUpdatePayload>(
  payload: T,
): T {
  return {
    ...payload,
    phone: optional(payload.phone),
    address: optional(payload.address),
    notes: optional(payload.notes),
  };
}

export const customersRepository = {
  customers,
  customer,
  createCustomer,
  updateCustomer,
};
