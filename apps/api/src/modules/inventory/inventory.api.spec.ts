import { INestApplication } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { Test } from "@nestjs/testing";
import * as argon2 from "argon2";
import request = require("supertest");

import { AppModule } from "../../app.module";
import { configureApplication } from "../../app.setup";
import { PrismaService } from "../../database/prisma.service";
import { Role, UserStatus } from "../../generated/prisma/enums";

describe("Inventory API", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminToken: string;
  let cashierToken: string;
  let secondAdminToken: string;
  let cashierDeviceSessionId: string;
  let storeId: string;
  let secondStoreId: string;
  let adminUserId: string;
  let secondAdminUserId: string;
  let categoryId: string;
  let supplierId: string;
  let productId: string;
  let batchId: string;
  let customerId: string;
  let saleId: string;

  const unique = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const adminEmail = `inventory-admin-${unique}@example.com`;
  const secondAdminEmail = `inventory-second-${unique}@example.com`;
  const cashierEmail = `inventory-cashier-${unique}@example.com`;
  const password = "StrongPassword123!";

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApplication(app);
    await app.init();
    prisma = app.get(PrismaService);

    const signup = await request(app.getHttpServer())
      .post("/api/v1/auth/signup")
      .send({
        storeName: `Inventory API Store ${unique}`,
        businessType: "Pet Supplies",
        name: "Inventory Admin",
        email: adminEmail,
        password,
      })
      .expect(201);

    adminToken = signup.body.tokens.accessToken;
    storeId = signup.body.user.storeId;
    adminUserId = signup.body.user.id;

    const secondSignup = await request(app.getHttpServer())
      .post("/api/v1/auth/signup")
      .send({
        storeName: `Second Inventory Store ${unique}`,
        businessType: "Electronics Retail",
        name: "Second Admin",
        email: secondAdminEmail,
        password,
      })
      .expect(201);

    secondAdminToken = secondSignup.body.tokens.accessToken;
    secondStoreId = secondSignup.body.user.storeId;
    secondAdminUserId = secondSignup.body.user.id;

    await prisma.user.create({
      data: {
        storeId,
        name: "Inventory Cashier",
        email: cashierEmail,
        passwordHash: await argon2.hash(password, {
          type: argon2.argon2id,
        }),
        role: Role.CASHIER,
      },
    });

    const cashierLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({
        email: cashierEmail,
        password,
      })
      .expect(200);

    cashierToken = cashierLogin.body.tokens.accessToken;
    cashierDeviceSessionId = cashierLogin.body.user.deviceSessionId;
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.store.deleteMany({
        where: {
          id: {
            in: [storeId, secondStoreId].filter(Boolean),
          },
        },
      });
    }

    await app?.close();
  });

  it("reads settings, allows admin updates, and exports backups", async () => {
    const defaults = await request(app.getHttpServer())
      .get("/api/v1/settings")
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    expect(defaults.body).toEqual(
      expect.objectContaining({
        storeId,
        storeName: `Inventory API Store ${unique}`,
        currency: "USD",
        expiryAlertDays: 30,
        receiptFooterText: "Thank you for shopping with us.",
        receiptTitle: "Sales Receipt",
        appDisplayName: "Inventory OS",
        autoPrintReceipt: false,
        autoSaveReceiptPdf: false,
        receiptPrinterName: null,
        themeMode: "SYSTEM",
      }),
    );

    const updated = await request(app.getHttpServer())
      .patch("/api/v1/settings")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        storeName: `Inventory API Store Updated ${unique}`,
        currency: "PKR",
        expiryAlertDays: 15,
        appDisplayName: "Corner Desk",
        receiptTitle: "Corner Receipt",
        receiptFooterText: "Thanks for shopping local.",
        autoPrintReceipt: true,
        autoSaveReceiptPdf: true,
        receiptPrinterName: "Thermal Counter 1",
        themeMode: "DARK",
      })
      .expect(200);

    expect(updated.body).toEqual(
      expect.objectContaining({
        storeId,
        storeName: `Inventory API Store Updated ${unique}`,
        currency: "PKR",
        expiryAlertDays: 15,
        appDisplayName: "Corner Desk",
        receiptTitle: "Corner Receipt",
        receiptFooterText: "Thanks for shopping local.",
        autoPrintReceipt: true,
        autoSaveReceiptPdf: true,
        receiptPrinterName: "Thermal Counter 1",
        themeMode: "DARK",
      }),
    );

    await request(app.getHttpServer())
      .patch("/api/v1/settings")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ currency: "US" })
      .expect(400);

    const cashierView = await request(app.getHttpServer())
      .get("/api/v1/settings")
      .set("Authorization", `Bearer ${cashierToken}`)
      .expect(200);

    expect(cashierView.body.currency).toBe("PKR");

    await request(app.getHttpServer())
      .patch("/api/v1/settings")
      .set("Authorization", `Bearer ${cashierToken}`)
      .send({ currency: "USD" })
      .expect(403);

    await request(app.getHttpServer())
      .get("/api/v1/settings/export")
      .set("Authorization", `Bearer ${cashierToken}`)
      .expect(403);

    const backup = await request(app.getHttpServer())
      .get("/api/v1/settings/export")
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200)
      .expect("Content-Type", /application\/json/);

    expect(backup.body.schemaVersion).toBe(1);
    expect(backup.body.settings.currency).toBe("PKR");
    expect(backup.body.settings.appDisplayName).toBe("Corner Desk");
    expect(backup.body.counts.users).toBeGreaterThanOrEqual(2);
    expect(backup.body.data.users[0]).not.toHaveProperty("passwordHash");
  });

  it("allows admins to manage user profiles while enforcing role guard rules", async () => {
    await request(app.getHttpServer())
      .get("/api/v1/users")
      .set("Authorization", `Bearer ${cashierToken}`)
      .expect(403);

    const created = await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        name: "Front Counter",
        email: `front-counter-${unique}@example.com`,
        password: "AnotherStrong123!",
        role: Role.CASHIER,
      })
      .expect(201);

    expect(created.body).toEqual(
      expect.objectContaining({
        name: "Front Counter",
        role: Role.CASHIER,
        status: UserStatus.ACTIVE,
      }),
    );
    expect(created.body).not.toHaveProperty("passwordHash");

    const listed = await request(app.getHttpServer())
      .get("/api/v1/users")
      .query({ query: "front", role: Role.CASHIER })
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    expect(listed.body.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: created.body.id }),
      ]),
    );

    const updated = await request(app.getHttpServer())
      .patch(`/api/v1/users/${created.body.id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        name: "Front Manager",
        role: Role.MANAGER,
      })
      .expect(200);

    expect(updated.body.role).toBe(Role.MANAGER);
    expect(updated.body.name).toBe("Front Manager");

    const reset = await request(app.getHttpServer())
      .post(`/api/v1/users/${created.body.id}/reset-password`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(201);

    expect(reset.body.success).toBe(true);

    const disabled = await request(app.getHttpServer())
      .delete(`/api/v1/users/${created.body.id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    expect(disabled.body.status).toBe(UserStatus.DISABLED);

    await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({
        email: created.body.email,
        password: "AnotherStrong123!",
      })
      .expect(401);

    await request(app.getHttpServer())
      .delete(`/api/v1/users/${adminUserId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(400);
  });

  it("supports invite-only staff onboarding, device revocation, and audit logs", async () => {
    const profile = await request(app.getHttpServer())
      .get("/api/v1/store/profile")
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    expect(profile.body.storeCode).toMatch(/^STORE-/);

    const invite = await request(app.getHttpServer())
      .post("/api/v1/store/invites")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        label: "Front counter onboarding",
        expiresInHours: 24,
        maxUses: 1,
      })
      .expect(201);

    expect(invite.body.code).toMatch(/^INV-/);
    expect(invite.body.qrPayload).toContain(encodeURIComponent(invite.body.code));

    const requestedEmail = `join-cashier-${unique}@example.com`;
    const joinRequest = await request(app.getHttpServer())
      .post("/api/v1/store/join-requests")
      .send({
        code: invite.body.code,
        name: "Join Cashier",
        email: requestedEmail,
        requestedRole: Role.CASHIER,
        message: "Ready for register duty.",
      })
      .expect(201);

    expect(joinRequest.body.status).toBe("PENDING");

    await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({
        email: requestedEmail,
        password: "ApprovedPass123!",
      })
      .expect(401);

    await request(app.getHttpServer())
      .get("/api/v1/staff-requests")
      .set("Authorization", `Bearer ${cashierToken}`)
      .expect(403);

    const pending = await request(app.getHttpServer())
      .get("/api/v1/staff-requests?status=PENDING")
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    expect(
      pending.body.map((item: { id: string }) => item.id),
    ).toContain(joinRequest.body.id);

    const approval = await request(app.getHttpServer())
      .post(`/api/v1/staff-requests/${joinRequest.body.id}/approve`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        role: Role.CASHIER,
        temporaryPassword: "ApprovedPass123!",
      })
      .expect(201);

    expect(approval.body.user.email).toBe(requestedEmail);
    expect(approval.body.temporaryPassword).toBe("ApprovedPass123!");

    const staffLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({
        email: requestedEmail,
        password: "ApprovedPass123!",
        deviceName: "Counter laptop",
        deviceType: "DESKTOP",
      })
      .expect(200);

    expect(staffLogin.body.user.permissions).toContain("pos.sell");
    expect(staffLogin.body.user.permissions).not.toContain("users.manage");

    await request(app.getHttpServer())
      .get("/api/v1/users")
      .set("Authorization", `Bearer ${staffLogin.body.tokens.accessToken}`)
      .expect(403);

    const pairing = await request(app.getHttpServer())
      .post("/api/v1/device-pairings")
      .send({
        deviceName: "Cashier phone",
        deviceType: "MOBILE",
        requestedEmail,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/devices/pairing-requests/${pairing.body.id}/approve`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        userId: approval.body.user.id,
        isTrusted: true,
      })
      .expect(201);

    const paired = await request(app.getHttpServer())
      .get(`/api/v1/device-pairings/${pairing.body.code}`)
      .expect(200);

    expect(paired.body.status).toBe("APPROVED");
    expect(paired.body.session.user.storeId).toBe(storeId);

    await request(app.getHttpServer())
      .get("/api/v1/products")
      .set("Authorization", `Bearer ${paired.body.session.tokens.accessToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/devices/${paired.body.session.user.deviceSessionId}/revoke`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(201);

    await request(app.getHttpServer())
      .get("/api/v1/products")
      .set("Authorization", `Bearer ${paired.body.session.tokens.accessToken}`)
      .expect(401);

    const expiredInvite = await request(app.getHttpServer())
      .post("/api/v1/store/invites")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        label: "Expired invite",
        expiresInHours: 1,
        maxUses: 1,
      })
      .expect(201);

    await prisma.storeInviteCode.update({
      where: { id: expiredInvite.body.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    await request(app.getHttpServer())
      .post("/api/v1/store/join-requests")
      .send({
        code: expiredInvite.body.code,
        name: "Late Cashier",
        email: `late-${unique}@example.com`,
      })
      .expect(403);

    const auditLogs = await request(app.getHttpServer())
      .get("/api/v1/audit-logs?limit=50")
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    const actions = auditLogs.body.map((item: { action: string }) => item.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        "staff_request.approved",
        "device.revoked",
      ]),
    );

    expect(cashierDeviceSessionId).toBeTruthy();
  });

  it("creates tenant-scoped category, supplier, and product records", async () => {
    const category = await request(app.getHttpServer())
      .post("/api/v1/categories")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        name: "Medicine",
        description: "Expiry-tracked items",
      })
      .expect(201);

    categoryId = category.body.id;
    expect(category.body.normalizedName).toBe("medicine");

    const duplicateCategory = await request(app.getHttpServer())
      .post("/api/v1/categories")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ name: "  MEDICINE " })
      .expect(409);

    expect(duplicateCategory.body.error.code).toBe("CATEGORY_NAME_EXISTS");

    const supplier = await request(app.getHttpServer())
      .post("/api/v1/suppliers")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        name: "Health Supply Co.",
        email: "supply@example.com",
      })
      .expect(201);

    supplierId = supplier.body.id;

    const product = await request(app.getHttpServer())
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        name: "Vitamin Tablets",
        categoryId,
        defaultSupplierId: supplierId,
        sku: `VIT-${unique}`,
        barcode: `BC-${unique}`,
        purchasePrice: 4.25,
        salePrice: 6.5,
        minimumStock: 3,
        trackExpiry: true,
      })
      .expect(201);

    productId = product.body.id;
    expect(Number(product.body.stockQuantity)).toBe(0);

    const barcodeMatch = await request(app.getHttpServer())
      .get(`/api/v1/products/barcode/${encodeURIComponent(`BC-${unique}`)}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    expect(barcodeMatch.body.id).toBe(productId);

    const missingBarcode = await request(app.getHttpServer())
      .get("/api/v1/products/barcode/DOES-NOT-EXIST")
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(404);

    expect(missingBarcode.body.error.code).toBe(
      "PRODUCT_BARCODE_NOT_FOUND",
    );

    const duplicateBarcode = await request(app.getHttpServer())
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        name: "Duplicate Barcode Product",
        barcode: `BC-${unique}`,
        purchasePrice: 1,
        salePrice: 2,
      })
      .expect(409);

    expect(duplicateBarcode.body.error.code).toBe("PRODUCT_BARCODE_EXISTS");
  });

  it("validates expiry and records stock receipt atomically", async () => {
    const missingExpiry = await request(app.getHttpServer())
      .post(`/api/v1/products/${productId}/batches`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        batchNumber: "BATCH-NO-DATE",
        quantity: 10,
      })
      .expect(400);

    expect(missingExpiry.body.error.code).toBe("EXPIRY_DATE_REQUIRED");

    const expiryDate = new Date();
    expiryDate.setUTCDate(expiryDate.getUTCDate() + 10);
    const expiryDateString = expiryDate.toISOString().slice(0, 10);
    const receipt = await request(app.getHttpServer())
      .post(`/api/v1/products/${productId}/batches`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        batchNumber: `BATCH-${unique}`,
        supplierId,
        expiryDate: expiryDateString,
        quantity: 10,
        purchasePrice: 4.25,
      })
      .expect(201);

    batchId = receipt.body.batch.id;
    expect(Number(receipt.body.batch.quantityOnHand)).toBe(10);
    expect(receipt.body.movement.type).toBe("PURCHASE");
    expect(Number(receipt.body.movement.quantityAfter)).toBe(10);

    const product = await request(app.getHttpServer())
      .get(`/api/v1/products/${productId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    expect(Number(product.body.stockQuantity)).toBe(10);
    expect(product.body.batches).toHaveLength(1);
  });

  it("manages customers and guards offline edit conflicts", async () => {
    const customer = await request(app.getHttpServer())
      .post("/api/v1/customers")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        name: "Regular Buyer",
        phone: `+1555${unique.replace(/[^0-9]/g, "").slice(0, 8)}`,
        address: "42 Counter Lane",
        notes: "Prefers printed receipts",
        creditDue: 12.5,
      })
      .expect(201);

    customerId = customer.body.id;
    expect(customer.body.name).toBe("Regular Buyer");
    expect(Number(customer.body.creditDue)).toBe(12.5);
    expect(customer.body.serverVersion).toBe(1);
    expect(customer.body.sales).toHaveLength(0);

    const duplicatePhone = await request(app.getHttpServer())
      .post("/api/v1/customers")
      .set("Authorization", `Bearer ${cashierToken}`)
      .send({
        name: "Duplicate Buyer",
        phone: customer.body.phone,
      })
      .expect(409);

    expect(duplicatePhone.body.error.code).toBe("CUSTOMER_PHONE_EXISTS");

    const list = await request(app.getHttpServer())
      .get("/api/v1/customers?query=Regular")
      .set("Authorization", `Bearer ${cashierToken}`)
      .expect(200);

    expect(list.body.items.map((item: { id: string }) => item.id)).toContain(
      customerId,
    );

    const updated = await request(app.getHttpServer())
      .patch(`/api/v1/customers/${customerId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        notes: "Prefers printed receipts and SMS reminders",
        baseServerVersion: customer.body.serverVersion,
      })
      .expect(200);

    expect(updated.body.serverVersion).toBe(customer.body.serverVersion + 1);

    const staleUpdate = await request(app.getHttpServer())
      .patch(`/api/v1/customers/${customerId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        address: "Stale address",
        baseServerVersion: customer.body.serverVersion,
      })
      .expect(409);

    expect(staleUpdate.body.error.code).toBe("CUSTOMER_SYNC_CONFLICT");
    expect(staleUpdate.body.error.details.currentServerVersion).toBe(
      updated.body.serverVersion,
    );

  });

  it("tracks adjustments and exposes low-stock and expiry alerts", async () => {
    const adjustment = await request(app.getHttpServer())
      .post("/api/v1/inventory/adjustments")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        batchId,
        quantityDelta: -8,
        reason: "Damaged stock count",
      })
      .expect(201);

    expect(adjustment.body.type).toBe("ADJUSTMENT_OUT");
    expect(Number(adjustment.body.quantityAfter)).toBe(2);
    expect(Number(adjustment.body.batchQuantityAfter)).toBe(2);

    const lowStock = await request(app.getHttpServer())
      .get("/api/v1/products/low-stock")
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    expect(lowStock.body.map((item: { id: string }) => item.id)).toContain(
      productId,
    );

    const expiring = await request(app.getHttpServer())
      .get("/api/v1/products/expiring?days=30")
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    expect(expiring.body.map((item: { id: string }) => item.id)).toContain(
      batchId,
    );

    const dismissed = await request(app.getHttpServer())
      .post(`/api/v1/batches/${batchId}/expiry-alert/dismiss`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(201);

    expect(dismissed.body).toEqual(
      expect.objectContaining({
        success: true,
        batchId,
        productId,
      }),
    );

    const expiringAfterDismiss = await request(app.getHttpServer())
      .get("/api/v1/products/expiring?days=30")
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    expect(
      expiringAfterDismiss.body.map((item: { id: string }) => item.id),
    ).not.toContain(batchId);

    const movements = await request(app.getHttpServer())
      .get(`/api/v1/inventory/movements?productId=${productId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    expect(movements.body.pagination.total).toBe(2);
    expect(
      movements.body.items.map((item: { type: string }) => item.type),
    ).toEqual(expect.arrayContaining(["PURCHASE", "ADJUSTMENT_OUT"]));
  });

  it("rejects negative stock and product deletion while stock remains", async () => {
    const adjustment = await request(app.getHttpServer())
      .post("/api/v1/inventory/adjustments")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        batchId,
        quantityDelta: -3,
        reason: "Invalid excessive reduction",
      })
      .expect(409);

    expect(adjustment.body.error.code).toBe("INSUFFICIENT_BATCH_STOCK");

    const removeProduct = await request(app.getHttpServer())
      .delete(`/api/v1/products/${productId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(409);

    expect(removeProduct.body.error.code).toBe("PRODUCT_HAS_STOCK");
  });

  it("completes cashier sales, creates receipts, and reduces stock", async () => {
    const offlineId = `offline-sale-${unique}`;
    const sale = await request(app.getHttpServer())
      .post("/api/v1/sales")
      .set("Authorization", `Bearer ${cashierToken}`)
      .send({
        offlineId,
        paymentMethod: "cash",
        customerId,
        items: [
          {
            productId,
            quantity: 1,
          },
        ],
      })
      .expect(201);

    expect(sale.body.receiptNumber).toMatch(/^SALE-/);
    saleId = sale.body.id;
    expect(sale.body.offlineId).toBe(offlineId);
    expect(sale.body.customer.id).toBe(customerId);
    expect(sale.body.items).toHaveLength(1);
    expect(sale.body.items[0].productId).toBe(productId);
    expect(Number(sale.body.total)).toBe(6.5);

    const replayedSale = await request(app.getHttpServer())
      .post("/api/v1/sales")
      .set("Authorization", `Bearer ${cashierToken}`)
      .send({
        offlineId,
        paymentMethod: "cash",
        customerId,
        items: [
          {
            productId,
            quantity: 1,
          },
        ],
      })
      .expect(201);

    expect(replayedSale.body.id).toBe(sale.body.id);
    expect(replayedSale.body.receiptNumber).toBe(sale.body.receiptNumber);

    const receipt = await request(app.getHttpServer())
      .get(`/api/v1/sales/${sale.body.id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    expect(receipt.body.id).toBe(sale.body.id);
    expect(receipt.body.customer.id).toBe(customerId);

    await request(app.getHttpServer())
      .post(`/api/v1/sales/${sale.body.id}/receipt/printed`)
      .set("Authorization", `Bearer ${cashierToken}`)
      .send({ format: "PRINT" })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/sales/${sale.body.id}/receipt/exported`)
      .set("Authorization", `Bearer ${cashierToken}`)
      .send({ format: "PDF" })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/sales/${sale.body.id}/receipt/exported`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ format: "PDF", filePath: "receipts/test-sale.pdf" })
      .expect(201);

    const auditLogs = await request(app.getHttpServer())
      .get("/api/v1/audit-logs")
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    const auditActions = auditLogs.body.map(
      (item: { action: string }) => item.action,
    );
    expect(auditActions).toContain("receipt.printed");
    expect(auditActions).toContain("receipt.exported");

    const customerDetail = await request(app.getHttpServer())
      .get(`/api/v1/customers/${customerId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    expect(customerDetail.body.sales).toHaveLength(1);
    expect(customerDetail.body.sales[0].id).toBe(sale.body.id);
    expect(Number(customerDetail.body.sales[0].total)).toBe(6.5);

    const product = await request(app.getHttpServer())
      .get(`/api/v1/products/${productId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    expect(Number(product.body.stockQuantity)).toBe(1);

    const saleMovements = await request(app.getHttpServer())
      .get(`/api/v1/inventory/movements?productId=${productId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    expect(
      saleMovements.body.items.filter(
        (item: { type: string; saleId?: string | null }) =>
          item.type === "SALE" && item.saleId === sale.body.id,
      ),
    ).toHaveLength(1);

    const today = new Date().toISOString().slice(0, 10);
    const reportQuery = `from=${today}&to=${today}`;
    const summary = await request(app.getHttpServer())
      .get(`/api/v1/reports/summary?${reportQuery}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    expect(summary.body.totals.saleCount).toBe(1);
    expect(Number(summary.body.totals.netSales)).toBe(6.5);
    expect(Number(summary.body.totals.costOfGoods)).toBe(4.25);
    expect(Number(summary.body.totals.profitEstimate)).toBe(2.25);
    expect(summary.body.lowStockCount).toBeGreaterThanOrEqual(1);

    const dailySales = await request(app.getHttpServer())
      .get(`/api/v1/reports/daily-sales?${reportQuery}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    expect(dailySales.body.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          date: today,
          saleCount: 1,
          netSales: "6.50",
          profitEstimate: "2.25",
        }),
      ]),
    );

    const monthlySales = await request(app.getHttpServer())
      .get(`/api/v1/reports/monthly-sales?${reportQuery}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    expect(monthlySales.body.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          month: today.slice(0, 7),
          saleCount: 1,
        }),
      ]),
    );

    const topProducts = await request(app.getHttpServer())
      .get(`/api/v1/reports/top-products?${reportQuery}&limit=5`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    expect(topProducts.body.items[0]).toEqual(
      expect.objectContaining({
        productId,
        productName: "Vitamin Tablets",
        quantitySold: "1",
        revenue: "6.50",
        profitEstimate: "2.25",
      }),
    );

    const lowStockReport = await request(app.getHttpServer())
      .get("/api/v1/reports/low-stock")
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    expect(
      lowStockReport.body.map((item: { id: string }) => item.id),
    ).toContain(productId);

    const expiringReport = await request(app.getHttpServer())
      .get("/api/v1/reports/expiring?days=30")
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    expect(
      expiringReport.body.items.map((item: { id: string }) => item.id),
    ).toContain(batchId);

    const csv = await request(app.getHttpServer())
      .get(`/api/v1/reports/export?type=top-products&${reportQuery}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200)
      .expect("Content-Type", /text\/csv/);

    expect(csv.text).toContain("productId,productName");
    expect(csv.text).toContain("Vitamin Tablets");

    const productsCsv = await request(app.getHttpServer())
      .get("/api/v1/settings/export/products.csv")
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200)
      .expect("Content-Type", /text\/csv/);

    expect(productsCsv.text).toContain("id,name,sku,barcode");
    expect(productsCsv.text).toContain("Vitamin Tablets");

    const salesCsv = await request(app.getHttpServer())
      .get("/api/v1/settings/export/sales.csv")
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200)
      .expect("Content-Type", /text\/csv/);

    expect(salesCsv.text).toContain("receipt_number");
    expect(salesCsv.text).toContain(sale.body.receiptNumber);

    const customersCsv = await request(app.getHttpServer())
      .get("/api/v1/settings/export/customers.csv")
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200)
      .expect("Content-Type", /text\/csv/);

    expect(customersCsv.text).toContain("id,name,phone");
    expect(customersCsv.text).toContain("Regular Buyer");

    const movements = await request(app.getHttpServer())
      .get(`/api/v1/inventory/movements?productId=${productId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    expect(
      movements.body.items.map((item: { type: string }) => item.type),
    ).toEqual(expect.arrayContaining(["SALE"]));
  });

  it("exposes tenant-scoped cloud snapshot data for fresh device restore", async () => {
    const [products, categories, suppliers, customers, sales, settings, summary] =
      await Promise.all([
        request(app.getHttpServer())
          .get("/api/v1/products?limit=200")
          .set("Authorization", `Bearer ${adminToken}`)
          .expect(200),
        request(app.getHttpServer())
          .get("/api/v1/categories")
          .set("Authorization", `Bearer ${adminToken}`)
          .expect(200),
        request(app.getHttpServer())
          .get("/api/v1/suppliers")
          .set("Authorization", `Bearer ${adminToken}`)
          .expect(200),
        request(app.getHttpServer())
          .get("/api/v1/customers?limit=200")
          .set("Authorization", `Bearer ${adminToken}`)
          .expect(200),
        request(app.getHttpServer())
          .get("/api/v1/sales?limit=200")
          .set("Authorization", `Bearer ${adminToken}`)
          .expect(200),
        request(app.getHttpServer())
          .get("/api/v1/settings")
          .set("Authorization", `Bearer ${adminToken}`)
          .expect(200),
        request(app.getHttpServer())
          .get("/api/v1/reports/summary")
          .set("Authorization", `Bearer ${adminToken}`)
          .expect(200),
      ]);

    expect(products.body.items.map((item: { id: string }) => item.id)).toContain(
      productId,
    );
    expect(categories.body.map((item: { id: string }) => item.id)).toContain(
      categoryId,
    );
    expect(suppliers.body.map((item: { id: string }) => item.id)).toContain(
      supplierId,
    );
    expect(customers.body.items.map((item: { id: string }) => item.id)).toContain(
      customerId,
    );
    expect(sales.body.items.map((item: { id: string }) => item.id)).toContain(
      saleId,
    );
    expect(settings.body.storeId).toBe(storeId);
    expect(summary.body.totals.saleCount).toBeGreaterThanOrEqual(1);
  });

  it("enforces cashier permissions and hides purchase cost", async () => {
    const product = await request(app.getHttpServer())
      .get(`/api/v1/products/${productId}`)
      .set("Authorization", `Bearer ${cashierToken}`)
      .expect(200);

    expect(product.body).not.toHaveProperty("purchasePrice");
    expect(product.body.batches[0]).not.toHaveProperty("purchasePrice");

    await request(app.getHttpServer())
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${cashierToken}`)
      .send({
        name: "Cashier Product",
        purchasePrice: 1,
        salePrice: 2,
      })
      .expect(403);

    await request(app.getHttpServer())
      .get("/api/v1/inventory/movements")
      .set("Authorization", `Bearer ${cashierToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get("/api/v1/reports/summary")
      .set("Authorization", `Bearer ${cashierToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/batches/${batchId}/expiry-alert/dismiss`)
      .set("Authorization", `Bearer ${cashierToken}`)
      .expect(403);
  });

  it("enforces tenant isolation for products, sales, customers, users, reports, and JWT storeId", async () => {
    const secondCategory = await request(app.getHttpServer())
      .post("/api/v1/categories")
      .set("Authorization", `Bearer ${secondAdminToken}`)
      .send({
        name: "Accessories",
        description: "Electronics accessories",
      })
      .expect(201);
    const secondSupplier = await request(app.getHttpServer())
      .post("/api/v1/suppliers")
      .set("Authorization", `Bearer ${secondAdminToken}`)
      .send({
        name: "Circuit Supply Co.",
        email: `circuit-${unique}@example.com`,
      })
      .expect(201);
    const secondProduct = await request(app.getHttpServer())
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${secondAdminToken}`)
      .send({
        name: "USB-C Charger",
        categoryId: secondCategory.body.id,
        defaultSupplierId: secondSupplier.body.id,
        sku: `USB-${unique}`,
        barcode: `ELEC-${unique}`,
        purchasePrice: 8,
        salePrice: 15,
        minimumStock: 2,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/products/${secondProduct.body.id}/batches`)
      .set("Authorization", `Bearer ${secondAdminToken}`)
      .send({
        batchNumber: `ELEC-BATCH-${unique}`,
        supplierId: secondSupplier.body.id,
        quantity: 5,
        purchasePrice: 8,
      })
      .expect(201);

    const secondCustomer = await request(app.getHttpServer())
      .post("/api/v1/customers")
      .set("Authorization", `Bearer ${secondAdminToken}`)
      .send({
        name: "Electronics Buyer",
        phone: `+1666${unique.replace(/[^0-9]/g, "").slice(0, 8)}`,
      })
      .expect(201);
    const secondSale = await request(app.getHttpServer())
      .post("/api/v1/sales")
      .set("Authorization", `Bearer ${secondAdminToken}`)
      .send({
        offlineId: `second-offline-sale-${unique}`,
        customerId: secondCustomer.body.id,
        items: [{ productId: secondProduct.body.id, quantity: 1 }],
      })
      .expect(201);

    await request(app.getHttpServer())
      .get(`/api/v1/products/${productId}`)
      .set("Authorization", `Bearer ${secondAdminToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .get(`/api/v1/customers/${customerId}`)
      .set("Authorization", `Bearer ${secondAdminToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .get(`/api/v1/sales/${saleId}`)
      .set("Authorization", `Bearer ${secondAdminToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .get(`/api/v1/products/${secondProduct.body.id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .get(`/api/v1/customers/${secondCustomer.body.id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .get(`/api/v1/sales/${secondSale.body.id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .patch(`/api/v1/users/${secondAdminUserId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ name: "Cross-store edit attempt" })
      .expect(404);

    const firstStoreUsers = await request(app.getHttpServer())
      .get("/api/v1/users")
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    expect(
      firstStoreUsers.body.items.map((item: { id: string }) => item.id),
    ).not.toContain(secondAdminUserId);

    const today = new Date().toISOString().slice(0, 10);
    const reportQuery = `from=${today}&to=${today}`;
    const firstStoreSummary = await request(app.getHttpServer())
      .get(`/api/v1/reports/summary?${reportQuery}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);
    const secondStoreSummary = await request(app.getHttpServer())
      .get(`/api/v1/reports/summary?${reportQuery}`)
      .set("Authorization", `Bearer ${secondAdminToken}`)
      .expect(200);

    expect(firstStoreSummary.body.totals.saleCount).toBe(1);
    expect(secondStoreSummary.body.totals.saleCount).toBe(1);
    expect(Number(secondStoreSummary.body.totals.netSales)).toBe(15);

    const isolatedSettings = await request(app.getHttpServer())
      .get("/api/v1/settings")
      .set("Authorization", `Bearer ${secondAdminToken}`)
      .expect(200);

    expect(isolatedSettings.body.storeId).toBe(secondStoreId);
    expect(isolatedSettings.body.storeName).toBe(
      `Second Inventory Store ${unique}`,
    );
    expect(isolatedSettings.body.businessType).toBe("Electronics Retail");
    expect(isolatedSettings.body.currency).toBe("USD");

    const jwtService = app.get(JwtService);
    const configService = app.get(ConfigService);
    const forgedToken = await jwtService.signAsync(
      {
        sub: adminUserId,
        storeId: secondStoreId,
        email: adminEmail,
        role: Role.ADMIN,
        type: "access",
      },
      {
        secret: configService.getOrThrow<string>("JWT_ACCESS_SECRET"),
        expiresIn: 900,
      },
    );

    await request(app.getHttpServer())
      .get("/api/v1/products")
      .set("Authorization", `Bearer ${forgedToken}`)
      .expect(401);
  });

  it("updates and archives inventory records after stock reaches zero", async () => {
    const updatedCategory = await request(app.getHttpServer())
      .patch(`/api/v1/categories/${categoryId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ name: "Health Products" })
      .expect(200);

    expect(updatedCategory.body.name).toBe("Health Products");

    const updatedSupplier = await request(app.getHttpServer())
      .patch(`/api/v1/suppliers/${supplierId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ contactName: "Supply Manager" })
      .expect(200);

    expect(updatedSupplier.body.contactName).toBe("Supply Manager");

    const productBeforeUpdate = await request(app.getHttpServer())
      .get(`/api/v1/products/${productId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    const updatedProduct = await request(app.getHttpServer())
      .patch(`/api/v1/products/${productId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        salePrice: 7.25,
        baseServerVersion: productBeforeUpdate.body.serverVersion,
      })
      .expect(200);

    expect(Number(updatedProduct.body.salePrice)).toBe(7.25);
    expect(updatedProduct.body.serverVersion).toBe(
      productBeforeUpdate.body.serverVersion + 1,
    );

    const staleUpdate = await request(app.getHttpServer())
      .patch(`/api/v1/products/${productId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        salePrice: 8,
        baseServerVersion: productBeforeUpdate.body.serverVersion,
      })
      .expect(409);

    expect(staleUpdate.body.error.code).toBe("PRODUCT_SYNC_CONFLICT");
    expect(staleUpdate.body.error.details.currentServerVersion).toBe(
      updatedProduct.body.serverVersion,
    );

    await request(app.getHttpServer())
      .post("/api/v1/inventory/adjustments")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        batchId,
        quantityDelta: -1,
        reason: "Phase 2 test cleanup",
      })
      .expect(201);

    await request(app.getHttpServer())
      .delete(`/api/v1/products/${productId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/api/v1/batches/${batchId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/api/v1/categories/${categoryId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/api/v1/suppliers/${supplierId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/products/${productId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(404);
  });
});
