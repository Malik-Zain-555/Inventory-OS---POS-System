-- Phase 9: Store-level application settings and backup/export support.
DO $$ BEGIN
  CREATE TYPE "ThemeMode" AS ENUM ('LIGHT', 'DARK', 'SYSTEM');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS "AppSettings" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "storeId" UUID NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'USD',
  "expiryAlertDays" INTEGER NOT NULL DEFAULT 30,
  "receiptFooterText" TEXT NOT NULL DEFAULT 'Thank you for shopping with us.',
  "themeMode" "ThemeMode" NOT NULL DEFAULT 'SYSTEM',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AppSettings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "AppSettings_storeId_key"
  ON "AppSettings"("storeId");

DO $$ BEGIN
  ALTER TABLE "AppSettings"
    ADD CONSTRAINT "AppSettings_storeId_fkey"
    FOREIGN KEY ("storeId") REFERENCES "Store"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

INSERT INTO "AppSettings" ("storeId")
SELECT "id"
FROM "Store"
ON CONFLICT ("storeId") DO NOTHING;
