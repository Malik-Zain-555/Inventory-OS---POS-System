-- SaaS authentication, onboarding, device sessions, and audit trail.

CREATE TYPE "DeviceType" AS ENUM ('DESKTOP', 'MOBILE', 'WEB', 'UNKNOWN');
CREATE TYPE "StaffRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED');
CREATE TYPE "DevicePairingStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED');

ALTER TABLE "Store"
  ADD COLUMN "storeCode" TEXT,
  ADD COLUMN "inviteQrCode" TEXT,
  ADD COLUMN "requireTrustedDevices" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "maxActiveDevices" INTEGER NOT NULL DEFAULT 5;

UPDATE "Store"
SET "storeCode" = 'STORE-' || upper(substr(md5("id"::text), 1, 8))
WHERE "storeCode" IS NULL;

ALTER TABLE "User"
  ADD COLUMN "phone" TEXT,
  ADD COLUMN "permissionOverrides" JSONB;

ALTER TABLE "RefreshToken"
  ADD COLUMN "deviceSessionId" UUID;

CREATE TABLE "StoreInviteCode" (
  "id" UUID NOT NULL,
  "storeId" UUID NOT NULL,
  "codeHash" TEXT NOT NULL,
  "codePrefix" TEXT NOT NULL,
  "label" TEXT,
  "createdById" UUID,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "maxUses" INTEGER NOT NULL DEFAULT 1,
  "useCount" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "StoreInviteCode_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PendingStaffRequest" (
  "id" UUID NOT NULL,
  "storeId" UUID NOT NULL,
  "inviteCodeId" UUID,
  "name" TEXT NOT NULL,
  "email" TEXT,
  "phone" TEXT,
  "requestedRole" "Role" NOT NULL DEFAULT 'CASHIER',
  "status" "StaffRequestStatus" NOT NULL DEFAULT 'PENDING',
  "message" TEXT,
  "approvedById" UUID,
  "rejectedById" UUID,
  "approvedUserId" UUID,
  "decidedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "PendingStaffRequest_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DeviceSession" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "storeId" UUID NOT NULL,
  "deviceName" TEXT NOT NULL,
  "deviceType" "DeviceType" NOT NULL DEFAULT 'UNKNOWN',
  "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revokedAt" TIMESTAMP(3),
  "isTrusted" BOOLEAN NOT NULL DEFAULT false,

  CONSTRAINT "DeviceSession_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DevicePairingRequest" (
  "id" UUID NOT NULL,
  "codeHash" TEXT NOT NULL,
  "codePrefix" TEXT NOT NULL,
  "deviceName" TEXT NOT NULL,
  "deviceType" "DeviceType" NOT NULL DEFAULT 'UNKNOWN',
  "requestedEmail" TEXT,
  "status" "DevicePairingStatus" NOT NULL DEFAULT 'PENDING',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "storeId" UUID,
  "approvedById" UUID,
  "approvedUserId" UUID,
  "deviceSessionId" UUID,
  "decidedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "DevicePairingRequest_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AuditLog" (
  "id" UUID NOT NULL,
  "storeId" UUID NOT NULL,
  "userId" UUID,
  "action" TEXT NOT NULL,
  "entityType" TEXT NOT NULL,
  "entityId" TEXT,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Store_storeCode_key" ON "Store"("storeCode");
CREATE UNIQUE INDEX "User_storeId_phone_key" ON "User"("storeId", "phone");
CREATE INDEX "RefreshToken_deviceSessionId_idx" ON "RefreshToken"("deviceSessionId");

CREATE UNIQUE INDEX "StoreInviteCode_codeHash_key" ON "StoreInviteCode"("codeHash");
CREATE INDEX "StoreInviteCode_storeId_revokedAt_expiresAt_idx" ON "StoreInviteCode"("storeId", "revokedAt", "expiresAt");

CREATE INDEX "PendingStaffRequest_storeId_status_createdAt_idx" ON "PendingStaffRequest"("storeId", "status", "createdAt");
CREATE INDEX "PendingStaffRequest_email_idx" ON "PendingStaffRequest"("email");
CREATE INDEX "PendingStaffRequest_phone_idx" ON "PendingStaffRequest"("phone");

CREATE INDEX "DeviceSession_storeId_userId_revokedAt_idx" ON "DeviceSession"("storeId", "userId", "revokedAt");
CREATE INDEX "DeviceSession_lastSeenAt_idx" ON "DeviceSession"("lastSeenAt");

CREATE UNIQUE INDEX "DevicePairingRequest_codeHash_key" ON "DevicePairingRequest"("codeHash");
CREATE INDEX "DevicePairingRequest_status_expiresAt_idx" ON "DevicePairingRequest"("status", "expiresAt");
CREATE INDEX "DevicePairingRequest_storeId_status_idx" ON "DevicePairingRequest"("storeId", "status");

CREATE INDEX "AuditLog_storeId_createdAt_idx" ON "AuditLog"("storeId", "createdAt");
CREATE INDEX "AuditLog_storeId_action_idx" ON "AuditLog"("storeId", "action");
CREATE INDEX "AuditLog_storeId_entityType_entityId_idx" ON "AuditLog"("storeId", "entityType", "entityId");

ALTER TABLE "RefreshToken"
  ADD CONSTRAINT "RefreshToken_deviceSessionId_fkey" FOREIGN KEY ("deviceSessionId") REFERENCES "DeviceSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "StoreInviteCode"
  ADD CONSTRAINT "StoreInviteCode_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "StoreInviteCode_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PendingStaffRequest"
  ADD CONSTRAINT "PendingStaffRequest_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "PendingStaffRequest_inviteCodeId_fkey" FOREIGN KEY ("inviteCodeId") REFERENCES "StoreInviteCode"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "PendingStaffRequest_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "PendingStaffRequest_rejectedById_fkey" FOREIGN KEY ("rejectedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "PendingStaffRequest_approvedUserId_fkey" FOREIGN KEY ("approvedUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "DeviceSession"
  ADD CONSTRAINT "DeviceSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "DeviceSession_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "DevicePairingRequest"
  ADD CONSTRAINT "DevicePairingRequest_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "DevicePairingRequest_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "DevicePairingRequest_approvedUserId_fkey" FOREIGN KEY ("approvedUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "AuditLog"
  ADD CONSTRAINT "AuditLog_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
