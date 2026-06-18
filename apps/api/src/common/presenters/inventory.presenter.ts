import { Role } from "../../generated/prisma/enums";

type AccessInput = Role | { canViewCostPrice: boolean };

type WithPurchasePrice = {
  purchasePrice: unknown;
  [key: string]: unknown;
};

function withoutPurchasePrice<T extends WithPurchasePrice>(
  value: T,
): Omit<T, "purchasePrice"> {
  const { purchasePrice: _purchasePrice, ...safeValue } = value;
  return safeValue;
}

export function presentProduct<T extends WithPurchasePrice>(
  product: T,
  access: AccessInput,
) {
  if (canViewCostPrice(access)) {
    return product;
  }

  const safeProduct = withoutPurchasePrice(product);

  if (Array.isArray(safeProduct.batches)) {
    return {
      ...safeProduct,
      batches: safeProduct.batches.map((batch) =>
        typeof batch === "object" && batch !== null && "purchasePrice" in batch
          ? withoutPurchasePrice(batch as WithPurchasePrice)
          : batch,
      ),
    };
  }

  return safeProduct;
}

export function presentBatch<T extends WithPurchasePrice>(
  batch: T,
  access: AccessInput,
) {
  return canViewCostPrice(access) ? batch : withoutPurchasePrice(batch);
}

function canViewCostPrice(access: AccessInput): boolean {
  if (typeof access === "string") {
    return access !== Role.CASHIER;
  }

  return access.canViewCostPrice;
}
