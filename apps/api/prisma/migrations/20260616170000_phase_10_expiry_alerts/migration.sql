-- Phase 10: Expiry alert dismissal state.
CREATE TABLE IF NOT EXISTS "ExpiryAlertDismissal" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "storeId" UUID NOT NULL,
  "batchId" UUID NOT NULL,
  "dismissedById" UUID,
  "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ExpiryAlertDismissal_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ExpiryAlertDismissal_storeId_batchId_key"
  ON "ExpiryAlertDismissal"("storeId", "batchId");

CREATE INDEX IF NOT EXISTS "ExpiryAlertDismissal_storeId_checkedAt_idx"
  ON "ExpiryAlertDismissal"("storeId", "checkedAt");

CREATE INDEX IF NOT EXISTS "ExpiryAlertDismissal_dismissedById_idx"
  ON "ExpiryAlertDismissal"("dismissedById");

DO $$ BEGIN
  ALTER TABLE "ExpiryAlertDismissal"
    ADD CONSTRAINT "ExpiryAlertDismissal_storeId_fkey"
    FOREIGN KEY ("storeId") REFERENCES "Store"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "ExpiryAlertDismissal"
    ADD CONSTRAINT "ExpiryAlertDismissal_batchId_fkey"
    FOREIGN KEY ("batchId") REFERENCES "ProductBatch"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "ExpiryAlertDismissal"
    ADD CONSTRAINT "ExpiryAlertDismissal_dismissedById_fkey"
    FOREIGN KEY ("dismissedById") REFERENCES "User"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
