ALTER TABLE "AppSettings"
ADD COLUMN "appDisplayName" TEXT NOT NULL DEFAULT 'Inventory OS',
ADD COLUMN "receiptTitle" TEXT NOT NULL DEFAULT 'Sales Receipt',
ADD COLUMN "autoPrintReceipt" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "autoSaveReceiptPdf" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "receiptPrinterName" TEXT;
