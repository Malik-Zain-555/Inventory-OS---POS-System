ALTER TABLE "Store"
ADD COLUMN "businessType" TEXT NOT NULL DEFAULT 'Retail',
ADD COLUMN "ownerId" UUID,
ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true;

UPDATE "Store" AS store
SET "ownerId" = owner."id"
FROM (
  SELECT DISTINCT ON ("storeId") "storeId", "id"
  FROM "User"
  WHERE "role" = 'ADMIN' AND "status" = 'ACTIVE'
  ORDER BY "storeId", "createdAt" ASC
) AS owner
WHERE store."id" = owner."storeId"
  AND store."ownerId" IS NULL;

UPDATE "Store" AS store
SET "ownerId" = owner."id"
FROM (
  SELECT DISTINCT ON ("storeId") "storeId", "id"
  FROM "User"
  ORDER BY "storeId", "createdAt" ASC
) AS owner
WHERE store."id" = owner."storeId"
  AND store."ownerId" IS NULL;

CREATE INDEX "Store_ownerId_idx" ON "Store"("ownerId");
CREATE INDEX "Store_isActive_idx" ON "Store"("isActive");

ALTER TABLE "Store"
ADD CONSTRAINT "Store_ownerId_fkey"
FOREIGN KEY ("ownerId") REFERENCES "User"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
