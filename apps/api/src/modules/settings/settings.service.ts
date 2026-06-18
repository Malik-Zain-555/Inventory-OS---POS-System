import { Injectable } from "@nestjs/common";

import { notFound } from "../../common/errors/api-exception";
import { PrismaService } from "../../database/prisma.service";
import { ThemeMode } from "../../generated/prisma/enums";
import { UpdateSettingsDto } from "./dto/update-settings.dto";

type SettingsRecord = {
  appDisplayName: string;
  currency: string;
  expiryAlertDays: number;
  receiptTitle: string;
  receiptFooterText: string;
  autoPrintReceipt: boolean;
  autoSaveReceiptPdf: boolean;
  receiptPrinterName: string | null;
  themeMode: ThemeMode;
  updatedAt: Date;
};

const defaultSettings = {
  appDisplayName: "Inventory OS",
  currency: "USD",
  expiryAlertDays: 30,
  receiptTitle: "Sales Receipt",
  receiptFooterText: "Thank you for shopping with us.",
  autoPrintReceipt: false,
  autoSaveReceiptPdf: false,
  receiptPrinterName: null,
  themeMode: ThemeMode.SYSTEM,
} as const;

@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async get(storeId: string) {
    const store = await this.prisma.store.findUnique({
      where: { id: storeId },
      include: { appSettings: true },
    });

    if (!store) {
      throw notFound("STORE_NOT_FOUND", "Store workspace was not found");
    }

    if (!store.appSettings) {
      const settings = await this.prisma.appSettings.create({
        data: { storeId },
      });
      return this.present(store, settings);
    }

    return this.present(store, store.appSettings);
  }

  async update(storeId: string, dto: UpdateSettingsDto) {
    return this.prisma.$transaction(async (transaction) => {
      const store =
        dto.storeName !== undefined
          ? await transaction.store.update({
              where: { id: storeId },
              data: { name: dto.storeName },
            })
          : await transaction.store.findUnique({ where: { id: storeId } });

      if (!store) {
        throw notFound("STORE_NOT_FOUND", "Store workspace was not found");
      }

      const settingsData = {
        appDisplayName: dto.appDisplayName,
        currency: dto.currency,
        expiryAlertDays: dto.expiryAlertDays,
        receiptTitle: dto.receiptTitle,
        receiptFooterText: dto.receiptFooterText,
        autoPrintReceipt: dto.autoPrintReceipt,
        autoSaveReceiptPdf: dto.autoSaveReceiptPdf,
        receiptPrinterName: dto.receiptPrinterName,
        themeMode: dto.themeMode,
      };
      const hasSettingsChange = Object.values(settingsData).some(
        (value) => value !== undefined,
      );
      const settings = hasSettingsChange
        ? await transaction.appSettings.upsert({
            where: { storeId },
            update: settingsData,
            create: {
              storeId,
              ...settingsData,
            },
          })
        : await transaction.appSettings.upsert({
            where: { storeId },
            update: {},
            create: { storeId },
          });

      return this.present(store, settings);
    });
  }

  async exportBackup(storeId: string) {
    const store = await this.prisma.store.findUnique({
      where: { id: storeId },
      include: { appSettings: true },
    });

    if (!store) {
      throw notFound("STORE_NOT_FOUND", "Store workspace was not found");
    }

    const [
      users,
      categories,
      suppliers,
      products,
      productBatches,
      customers,
      sales,
      stockMovements,
    ] = await Promise.all([
      this.prisma.user.findMany({
        where: { storeId },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          status: true,
          lastLoginAt: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: { createdAt: "asc" },
      }),
      this.prisma.category.findMany({
        where: { storeId },
        orderBy: { name: "asc" },
      }),
      this.prisma.supplier.findMany({
        where: { storeId },
        orderBy: { name: "asc" },
      }),
      this.prisma.product.findMany({
        where: { storeId },
        include: { category: true, defaultSupplier: true },
        orderBy: { name: "asc" },
      }),
      this.prisma.productBatch.findMany({
        where: { storeId },
        include: { supplier: true },
        orderBy: [{ productId: "asc" }, { receivedAt: "asc" }],
      }),
      this.prisma.customer.findMany({
        where: { storeId },
        orderBy: { name: "asc" },
      }),
      this.prisma.sale.findMany({
        where: { storeId },
        include: {
          cashier: {
            select: { id: true, name: true, email: true },
          },
          customer: true,
          items: true,
        },
        orderBy: { paidAt: "desc" },
      }),
      this.prisma.stockMovement.findMany({
        where: { storeId },
        include: {
          product: { select: { id: true, name: true, sku: true, barcode: true } },
          batch: { select: { id: true, batchNumber: true, expiryDate: true } },
          createdBy: { select: { id: true, name: true, email: true } },
        },
        orderBy: { occurredAt: "desc" },
      }),
    ]);

    return {
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      store: {
        id: store.id,
        name: store.name,
        slug: store.slug,
        businessType: store.businessType,
        ownerId: store.ownerId,
        isActive: store.isActive,
        createdAt: store.createdAt,
        updatedAt: store.updatedAt,
      },
      settings: this.present(store, store.appSettings ?? null),
      counts: {
        users: users.length,
        categories: categories.length,
        suppliers: suppliers.length,
        products: products.length,
        productBatches: productBatches.length,
        customers: customers.length,
        sales: sales.length,
        stockMovements: stockMovements.length,
      },
      data: {
        users,
        categories,
        suppliers,
        products,
        productBatches,
        customers,
        sales,
        stockMovements,
      },
    };
  }

  async exportProductsCsv(storeId: string) {
    const products = await this.prisma.product.findMany({
      where: { storeId },
      include: { category: true, defaultSupplier: true },
      orderBy: { name: "asc" },
    });

    return this.csvExport(
      "products",
      products.map((product) => ({
        id: product.id,
        name: product.name,
        sku: product.sku,
        barcode: product.barcode,
        category: product.category?.name ?? null,
        brand: product.brand,
        supplier: product.defaultSupplier?.name ?? null,
        purchase_price: product.purchasePrice.toString(),
        sale_price: product.salePrice.toString(),
        stock_quantity: product.stockQuantity.toString(),
        minimum_stock: product.minimumStock.toString(),
        status: product.status,
        updated_at: product.updatedAt.toISOString(),
      })),
    );
  }

  async exportCustomersCsv(storeId: string) {
    const customers = await this.prisma.customer.findMany({
      where: { storeId },
      orderBy: { name: "asc" },
    });

    return this.csvExport(
      "customers",
      customers.map((customer) => ({
        id: customer.id,
        name: customer.name,
        phone: customer.phone,
        address: customer.address,
        notes: customer.notes,
        credit_due: customer.creditDue.toString(),
        server_version: customer.serverVersion,
        updated_at: customer.updatedAt.toISOString(),
      })),
    );
  }

  async exportSalesCsv(storeId: string) {
    const sales = await this.prisma.sale.findMany({
      where: { storeId },
      include: {
        cashier: { select: { id: true, name: true, email: true } },
        customer: true,
        items: true,
      },
      orderBy: { paidAt: "desc" },
    });
    const rows = sales.flatMap((sale) =>
      sale.items.map((item) => ({
        sale_id: sale.id,
        receipt_number: sale.receiptNumber,
        offline_id: sale.offlineId,
        paid_at: sale.paidAt.toISOString(),
        cashier: sale.cashier.name,
        customer: sale.customer?.name ?? null,
        payment_method: sale.paymentMethod,
        sale_total: sale.total.toString(),
        product_id: item.productId,
        product_name: item.productName,
        sku: item.sku,
        barcode: item.barcode,
        quantity: item.quantity.toString(),
        unit_price: item.unitPrice.toString(),
        discount_amount: item.discountAmount.toString(),
        tax_amount: item.taxAmount.toString(),
        line_total: item.lineTotal.toString(),
      })),
    );

    return this.csvExport("sales", rows);
  }

  private present(
    store: { id: string; name: string; businessType?: string },
    settings: SettingsRecord | null,
  ) {
    return {
      storeId: store.id,
      storeName: store.name,
      businessType: store.businessType ?? null,
      appDisplayName:
        settings?.appDisplayName ?? defaultSettings.appDisplayName,
      currency: settings?.currency ?? defaultSettings.currency,
      expiryAlertDays:
        settings?.expiryAlertDays ?? defaultSettings.expiryAlertDays,
      receiptTitle: settings?.receiptTitle ?? defaultSettings.receiptTitle,
      receiptFooterText:
        settings?.receiptFooterText ?? defaultSettings.receiptFooterText,
      autoPrintReceipt:
        settings?.autoPrintReceipt ?? defaultSettings.autoPrintReceipt,
      autoSaveReceiptPdf:
        settings?.autoSaveReceiptPdf ?? defaultSettings.autoSaveReceiptPdf,
      receiptPrinterName:
        settings?.receiptPrinterName ?? defaultSettings.receiptPrinterName,
      themeMode: settings?.themeMode ?? defaultSettings.themeMode,
      updatedAt: settings?.updatedAt.toISOString() ?? null,
    };
  }

  private csvExport(
    type: "products" | "customers" | "sales",
    rows: Record<string, string | number | null>[],
  ) {
    return {
      filename: `inventory-os-${type}-${new Date().toISOString().slice(0, 10)}.csv`,
      csv: this.toCsv(rows),
    };
  }

  private toCsv(rows: Record<string, string | number | null>[]): string {
    if (rows.length === 0) return "message\nNo rows\n";
    const headers = Object.keys(rows[0]);
    const lines = [
      headers.join(","),
      ...rows.map((row) =>
        headers.map((header) => this.csvCell(row[header])).join(","),
      ),
    ];
    return `${lines.join("\n")}\n`;
  }

  private csvCell(value: string | number | null | undefined): string {
    const text = value === null || value === undefined ? "" : String(value);
    if (!/[",\n\r]/.test(text)) return text;
    return `"${text.replaceAll('"', '""')}"`;
  }
}
