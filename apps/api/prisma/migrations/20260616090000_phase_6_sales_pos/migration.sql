-- Phase 6: POS sales, receipt records, and sale-linked stock movements.
ALTER TYPE "StockMovementType" ADD VALUE IF NOT EXISTS 'SALE';

DO $$ BEGIN
  CREATE TYPE "SaleStatus" AS ENUM ('COMPLETED', 'SYNC_CONFLICT');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS "Sale" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "storeId" UUID NOT NULL,
  "cashierId" UUID NOT NULL,
  "offlineId" TEXT,
  "receiptNumber" TEXT NOT NULL,
  "subtotal" DECIMAL(14,4) NOT NULL DEFAULT 0,
  "discountTotal" DECIMAL(14,4) NOT NULL DEFAULT 0,
  "taxTotal" DECIMAL(14,4) NOT NULL DEFAULT 0,
  "total" DECIMAL(14,4) NOT NULL DEFAULT 0,
  "paymentMethod" TEXT NOT NULL DEFAULT 'cash',
  "status" "SaleStatus" NOT NULL DEFAULT 'COMPLETED',
  "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "Sale_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "SaleItem" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "storeId" UUID NOT NULL,
  "saleId" UUID NOT NULL,
  "productId" UUID NOT NULL,
  "productName" TEXT NOT NULL,
  "sku" TEXT,
  "barcode" TEXT,
  "quantity" DECIMAL(14,3) NOT NULL,
  "unitPrice" DECIMAL(14,4) NOT NULL,
  "discountAmount" DECIMAL(14,4) NOT NULL DEFAULT 0,
  "taxAmount" DECIMAL(14,4) NOT NULL DEFAULT 0,
  "lineTotal" DECIMAL(14,4) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "SaleItem_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "StockMovement"
  ADD COLUMN IF NOT EXISTS "saleId" UUID,
  ADD COLUMN IF NOT EXISTS "saleItemId" UUID;

CREATE UNIQUE INDEX IF NOT EXISTS "Sale_storeId_receiptNumber_key"
  ON "Sale"("storeId", "receiptNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "Sale_storeId_offlineId_key"
  ON "Sale"("storeId", "offlineId");
CREATE INDEX IF NOT EXISTS "Sale_storeId_paidAt_idx"
  ON "Sale"("storeId", "paidAt");
CREATE INDEX IF NOT EXISTS "Sale_storeId_cashierId_paidAt_idx"
  ON "Sale"("storeId", "cashierId", "paidAt");
CREATE INDEX IF NOT EXISTS "SaleItem_storeId_saleId_idx"
  ON "SaleItem"("storeId", "saleId");
CREATE INDEX IF NOT EXISTS "SaleItem_storeId_productId_idx"
  ON "SaleItem"("storeId", "productId");
CREATE INDEX IF NOT EXISTS "StockMovement_storeId_saleId_idx"
  ON "StockMovement"("storeId", "saleId");

DO $$ BEGIN
  ALTER TABLE "Sale"
    ADD CONSTRAINT "Sale_storeId_fkey"
    FOREIGN KEY ("storeId") REFERENCES "Store"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "Sale"
    ADD CONSTRAINT "Sale_cashierId_fkey"
    FOREIGN KEY ("cashierId") REFERENCES "User"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "SaleItem"
    ADD CONSTRAINT "SaleItem_storeId_fkey"
    FOREIGN KEY ("storeId") REFERENCES "Store"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "SaleItem"
    ADD CONSTRAINT "SaleItem_saleId_fkey"
    FOREIGN KEY ("saleId") REFERENCES "Sale"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "SaleItem"
    ADD CONSTRAINT "SaleItem_productId_fkey"
    FOREIGN KEY ("productId") REFERENCES "Product"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "StockMovement"
    ADD CONSTRAINT "StockMovement_saleId_fkey"
    FOREIGN KEY ("saleId") REFERENCES "Sale"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "StockMovement"
    ADD CONSTRAINT "StockMovement_saleItemId_fkey"
    FOREIGN KEY ("saleItemId") REFERENCES "SaleItem"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
