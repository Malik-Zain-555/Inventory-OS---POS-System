CREATE TABLE IF NOT EXISTS "Customer" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "storeId" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "normalizedName" TEXT NOT NULL,
  "phone" TEXT,
  "address" TEXT,
  "notes" TEXT,
  "creditDue" DECIMAL(14,4) NOT NULL DEFAULT 0,
  "serverVersion" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deletedAt" TIMESTAMP(3),
  CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "Customer_storeId_phone_key"
  ON "Customer"("storeId", "phone");
CREATE INDEX IF NOT EXISTS "Customer_storeId_normalizedName_idx"
  ON "Customer"("storeId", "normalizedName");
CREATE INDEX IF NOT EXISTS "Customer_storeId_deletedAt_idx"
  ON "Customer"("storeId", "deletedAt");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.table_constraints
    WHERE constraint_name = 'Customer_storeId_fkey'
      AND table_name = 'Customer'
  ) THEN
    ALTER TABLE "Customer"
      ADD CONSTRAINT "Customer_storeId_fkey"
      FOREIGN KEY ("storeId") REFERENCES "Store"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "Sale"
  ADD COLUMN IF NOT EXISTS "customerId" UUID;

CREATE INDEX IF NOT EXISTS "Sale_storeId_customerId_paidAt_idx"
  ON "Sale"("storeId", "customerId", "paidAt");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.table_constraints
    WHERE constraint_name = 'Sale_customerId_fkey'
      AND table_name = 'Sale'
  ) THEN
    ALTER TABLE "Sale"
      ADD CONSTRAINT "Sale_customerId_fkey"
      FOREIGN KEY ("customerId") REFERENCES "Customer"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
