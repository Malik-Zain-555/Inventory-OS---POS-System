import * as Crypto from "expo-crypto";

import type {
  Customer,
  CreateSalePayload,
  Product,
  Sale,
  SaleItem,
} from "../../types/api";
import { isOnline } from "../connectivity";
import { ApiError, remoteApi } from "../remote-api";
import { getSession } from "../session-store";
import {
  cacheRemoteSale,
  getCachedCustomer,
  getCachedProduct,
  getCachedSale,
  resolveEntityId,
  saveLocalSaleWithMutation,
} from "./database";
import { inventoryRepository } from "./inventory-repository";

function storeId(): string {
  const id = getSession()?.user.storeId;
  if (!id) {
    throw new ApiError("Sign in to access POS.", 401, "AUTH_REQUIRED");
  }
  return id;
}

async function createSale(payload: CreateSalePayload): Promise<Sale> {
  const currentStoreId = storeId();
  const localId = Crypto.randomUUID();
  const now = new Date().toISOString();
  const salePayload: CreateSalePayload = {
    ...payload,
    offlineId: payload.offlineId ?? localId,
  };
  const sale = await buildLocalSale(currentStoreId, localId, now, salePayload);

  await saveLocalSaleWithMutation(
    currentStoreId,
    sale,
    salePayload,
    Crypto.randomUUID(),
  );
  inventoryRepository.notifyOfflineChange();

  if (isOnline()) {
    await inventoryRepository.synchronize();
    return (await getCachedSale(currentStoreId, localId)) ?? sale;
  }

  return sale;
}

async function sale(id: string): Promise<Sale> {
  const currentStoreId = storeId();
  const cached = await getCachedSale(currentStoreId, id);

  if (cached?.syncStatus === "PENDING" || cached?.syncStatus === "CONFLICT") {
    return cached;
  }

  if (isOnline()) {
    const resolvedId = await resolveEntityId(currentStoreId, id);
    try {
      const remote = await remoteApi.sale(resolvedId);
      await cacheRemoteSale(currentStoreId, remote);
      return (await getCachedSale(currentStoreId, remote.id)) ?? remote;
    } catch (error) {
      if (cached) return cached;
      throw error;
    }
  }

  if (cached) return cached;
  throw new ApiError(
    "This receipt has not been saved on this device yet.",
    404,
    "OFFLINE_SALE_NOT_CACHED",
  );
}

async function buildLocalSale(
  store: string,
  id: string,
  now: string,
  payload: CreateSalePayload,
): Promise<Sale> {
  const products = new Map<string, Product>();
  const saleItems: SaleItem[] = [];
  let customer: Customer | null = null;
  let subtotal = 0;
  let itemDiscountTotal = 0;
  let itemTaxTotal = 0;

  for (const item of payload.items) {
    const product = await getCachedProduct(store, item.productId);
    if (!product) {
      throw new ApiError(
        "This product is not cached on this device.",
        404,
        "OFFLINE_PRODUCT_NOT_CACHED",
      );
    }

    products.set(item.productId, product);
  }

  if (payload.customerId) {
    customer = await getCachedCustomer(store, payload.customerId);
    if (!customer) {
      throw new ApiError(
        "This customer is not cached on this device.",
        404,
        "OFFLINE_CUSTOMER_NOT_CACHED",
      );
    }
  }

  for (const item of payload.items) {
    const product = products.get(item.productId);
    if (!product) {
      throw new ApiError(
        "This product is not cached on this device.",
        404,
        "OFFLINE_PRODUCT_NOT_CACHED",
      );
    }

    const quantity = item.quantity;
    const unitPrice = item.unitPrice ?? Number(product.salePrice);
    const discountAmount = item.discountAmount ?? 0;
    const taxAmount = item.taxAmount ?? 0;
    const grossTotal = unitPrice * quantity;
    const lineTotal = grossTotal - discountAmount + taxAmount;

    if (quantity <= 0 || !Number.isFinite(quantity)) {
      throw new ApiError(
        "Sale quantity must be greater than zero.",
        400,
        "SALE_QUANTITY_INVALID",
      );
    }

    if (Number(product.stockQuantity) < quantity) {
      throw new ApiError(
        `${product.name} does not have enough stock.`,
        409,
        "INSUFFICIENT_STOCK",
      );
    }

    if (lineTotal < 0) {
      throw new ApiError(
        "Line discounts cannot exceed the line subtotal.",
        400,
        "SALE_LINE_TOTAL_NEGATIVE",
      );
    }

    subtotal += grossTotal;
    itemDiscountTotal += discountAmount;
    itemTaxTotal += taxAmount;
    saleItems.push({
      id: Crypto.randomUUID(),
      productId: product.id,
      productName: product.name,
      sku: product.sku,
      barcode: product.barcode,
      quantity: formatMoney(quantity),
      unitPrice: formatMoney(unitPrice),
      discountAmount: formatMoney(discountAmount),
      taxAmount: formatMoney(taxAmount),
      lineTotal: formatMoney(lineTotal),
    });
  }

  const saleDiscount = payload.discountAmount ?? 0;
  const saleTax = payload.taxAmount ?? 0;
  const discountTotal = itemDiscountTotal + saleDiscount;
  const taxTotal = itemTaxTotal + saleTax;
  const total = subtotal - discountTotal + taxTotal;

  if (total < 0) {
    throw new ApiError(
      "Discounts cannot exceed the sale subtotal.",
      400,
      "SALE_TOTAL_NEGATIVE",
    );
  }

  const session = getSession();

  return {
    id,
    offlineId: id,
    customerId: customer?.id ?? null,
    receiptNumber: localReceiptNumber(now),
    subtotal: formatMoney(subtotal),
    discountTotal: formatMoney(discountTotal),
    taxTotal: formatMoney(taxTotal),
    total: formatMoney(total),
    paymentMethod: payload.paymentMethod ?? "cash",
    status: "COMPLETED",
    syncStatus: "PENDING",
    paidAt: now,
    createdAt: now,
    cashier: session
      ? {
          id: session.user.id,
          name: session.user.name,
          email: session.user.email,
        }
      : undefined,
    customer,
    items: saleItems,
  };
}

function localReceiptNumber(timestamp: string): string {
  return `LOCAL-${timestamp.replace(/[-:.TZ]/g, "").slice(0, 14)}`;
}

function formatMoney(value: number): string {
  return Number(value.toFixed(4)).toString();
}

export const salesRepository = {
  createSale,
  sale,
};
