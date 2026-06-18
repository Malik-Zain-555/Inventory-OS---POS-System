import { Injectable } from "@nestjs/common";

import { badRequest } from "../../common/errors/api-exception";
import { PrismaService } from "../../database/prisma.service";
import { Prisma } from "../../generated/prisma/client";
import { ProductStatus, SaleStatus } from "../../generated/prisma/enums";
import {
  type ReportExportType,
  ExportReportQueryDto,
} from "./dto/export-report-query.dto";
import { ReportQueryDto } from "./dto/report-query.dto";

type DateRange = {
  fromDate: string;
  toDate: string;
  from: Date;
  to: Date;
};

type SaleWithItems = Prisma.SaleGetPayload<{
  include: {
    items: {
      include: {
        product: {
          select: {
            id: true;
            name: true;
            sku: true;
            barcode: true;
            purchasePrice: true;
          };
        };
      };
    };
  };
}>;

type PeriodAccumulator = {
  saleCount: number;
  itemCount: Prisma.Decimal;
  grossSales: Prisma.Decimal;
  discounts: Prisma.Decimal;
  tax: Prisma.Decimal;
  netSales: Prisma.Decimal;
  costOfGoods: Prisma.Decimal;
  profitEstimate: Prisma.Decimal;
};

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(storeId: string, query: ReportQueryDto) {
    const range = this.resolveRange(query, "month");
    const [sales, lowStock, expiring, topProducts] = await Promise.all([
      this.salesInRange(storeId, range),
      this.lowStock(storeId),
      this.expiring(storeId, query),
      this.topProducts(storeId, { ...query, limit: 5 }),
    ]);
    const totals = this.aggregateSales(sales);

    return {
      range: this.presentRange(range),
      totals: this.presentTotals(totals),
      lowStockCount: lowStock.length,
      expiringSoonCount: expiring.items.length,
      topProducts: topProducts.items,
    };
  }

  async dailySales(storeId: string, query: ReportQueryDto) {
    const range = this.resolveRange(query, "week");
    const sales = await this.salesInRange(storeId, range);
    const buckets = new Map<string, PeriodAccumulator>();

    for (const date of this.datesBetween(range.from, range.to)) {
      buckets.set(date, this.emptyAccumulator());
    }

    for (const sale of sales) {
      const key = sale.paidAt.toISOString().slice(0, 10);
      const bucket = buckets.get(key) ?? this.emptyAccumulator();
      this.addSale(bucket, sale);
      buckets.set(key, bucket);
    }

    return {
      range: this.presentRange(range),
      items: [...buckets.entries()].map(([date, totals]) => ({
        date,
        ...this.presentTotals(totals),
      })),
    };
  }

  async monthlySales(storeId: string, query: ReportQueryDto) {
    const range = this.resolveRange(query, "year");
    const sales = await this.salesInRange(storeId, range);
    const buckets = new Map<string, PeriodAccumulator>();

    for (const month of this.monthsBetween(range.from, range.to)) {
      buckets.set(month, this.emptyAccumulator());
    }

    for (const sale of sales) {
      const key = sale.paidAt.toISOString().slice(0, 7);
      const bucket = buckets.get(key) ?? this.emptyAccumulator();
      this.addSale(bucket, sale);
      buckets.set(key, bucket);
    }

    return {
      range: this.presentRange(range),
      items: [...buckets.entries()].map(([month, totals]) => ({
        month,
        ...this.presentTotals(totals),
      })),
    };
  }

  async lowStock(storeId: string) {
    const products = await this.prisma.product.findMany({
      where: {
        storeId,
        deletedAt: null,
        status: ProductStatus.ACTIVE,
      },
      include: {
        category: true,
        defaultSupplier: true,
      },
      orderBy: [{ stockQuantity: "asc" }, { name: "asc" }],
    });

    return products
      .filter((product) =>
        product.stockQuantity.lessThanOrEqualTo(product.minimumStock),
      )
      .map((product) => ({
        id: product.id,
        name: product.name,
        sku: product.sku,
        barcode: product.barcode,
        categoryName: product.category?.name ?? null,
        supplierName: product.defaultSupplier?.name ?? null,
        stockQuantity: this.quantity(product.stockQuantity),
        minimumStock: this.quantity(product.minimumStock),
        reorderGap: this.quantity(
          product.minimumStock.minus(product.stockQuantity),
        ),
        salePrice: this.money(product.salePrice),
        purchasePrice: this.money(product.purchasePrice),
      }));
  }

  async expiring(storeId: string, query: ReportQueryDto) {
    const range = this.resolveExpiryRange(query);
    const batches = await this.prisma.productBatch.findMany({
      where: {
        storeId,
        deletedAt: null,
        quantityOnHand: { gt: 0 },
        expiryDate: {
          gte: range.from,
          lte: range.to,
        },
        product: {
          deletedAt: null,
          status: ProductStatus.ACTIVE,
        },
      },
      include: {
        product: true,
        supplier: true,
      },
      orderBy: [{ expiryDate: "asc" }, { receivedAt: "asc" }],
    });

    return {
      range: this.presentRange(range),
      items: batches.map((batch) => ({
        id: batch.id,
        productId: batch.productId,
        productName: batch.product.name,
        sku: batch.product.sku,
        barcode: batch.product.barcode,
        batchNumber: batch.batchNumber,
        supplierName: batch.supplier?.name ?? null,
        expiryDate: batch.expiryDate?.toISOString().slice(0, 10) ?? null,
        quantityOnHand: this.quantity(batch.quantityOnHand),
        purchasePrice: this.money(batch.purchasePrice),
        estimatedCostAtRisk: this.money(
          batch.purchasePrice.mul(batch.quantityOnHand),
        ),
      })),
    };
  }

  async topProducts(storeId: string, query: ReportQueryDto) {
    const range = this.resolveRange(query, "month");
    const items = await this.prisma.saleItem.findMany({
      where: {
        storeId,
        sale: {
          storeId,
          status: SaleStatus.COMPLETED,
          paidAt: {
            gte: range.from,
            lte: range.to,
          },
        },
      },
      include: {
        product: {
          select: {
            id: true,
            name: true,
            sku: true,
            barcode: true,
            purchasePrice: true,
          },
        },
      },
    });
    const byProduct = new Map<
      string,
      {
        productId: string;
        productName: string;
        sku: string | null;
        barcode: string | null;
        quantitySold: Prisma.Decimal;
        revenue: Prisma.Decimal;
        profitEstimate: Prisma.Decimal;
      }
    >();

    for (const item of items) {
      const current =
        byProduct.get(item.productId) ??
        {
          productId: item.productId,
          productName: item.productName,
          sku: item.sku,
          barcode: item.barcode,
          quantitySold: new Prisma.Decimal(0),
          revenue: new Prisma.Decimal(0),
          profitEstimate: new Prisma.Decimal(0),
        };
      const cost = item.product.purchasePrice.mul(item.quantity);
      const revenueBeforeTax = item.lineTotal.minus(item.taxAmount);

      current.quantitySold = current.quantitySold.plus(item.quantity);
      current.revenue = current.revenue.plus(item.lineTotal);
      current.profitEstimate =
        current.profitEstimate.plus(revenueBeforeTax.minus(cost));
      byProduct.set(item.productId, current);
    }

    return {
      range: this.presentRange(range),
      items: [...byProduct.values()]
        .sort((left, right) =>
          right.quantitySold
            .minus(left.quantitySold)
            .toNumber(),
        )
        .slice(0, query.limit)
        .map((item) => ({
          productId: item.productId,
          productName: item.productName,
          sku: item.sku,
          barcode: item.barcode,
          quantitySold: this.quantity(item.quantitySold),
          revenue: this.money(item.revenue),
          profitEstimate: this.money(item.profitEstimate),
        })),
    };
  }

  async exportCsv(storeId: string, query: ExportReportQueryDto) {
    const rows = await this.exportRows(storeId, query.type, query);
    return {
      filename: `inventory-os-${query.type}-${new Date()
        .toISOString()
        .slice(0, 10)}.csv`,
      csv: this.toCsv(rows),
    };
  }

  private async exportRows(
    storeId: string,
    type: ReportExportType,
    query: ReportQueryDto,
  ): Promise<Record<string, string | number | null>[]> {
    if (type === "summary") {
      const summary = await this.summary(storeId, query);
      return [
        { metric: "from", value: summary.range.from },
        { metric: "to", value: summary.range.to },
        { metric: "sales", value: summary.totals.saleCount },
        { metric: "items_sold", value: summary.totals.itemCount },
        { metric: "net_sales", value: summary.totals.netSales },
        { metric: "gross_sales", value: summary.totals.grossSales },
        { metric: "discounts", value: summary.totals.discounts },
        { metric: "tax", value: summary.totals.tax },
        { metric: "cost_of_goods", value: summary.totals.costOfGoods },
        {
          metric: "profit_estimate",
          value: summary.totals.profitEstimate,
        },
        { metric: "low_stock_count", value: summary.lowStockCount },
        { metric: "expiring_soon_count", value: summary.expiringSoonCount },
      ];
    }

    if (type === "daily-sales") {
      return (await this.dailySales(storeId, query)).items;
    }

    if (type === "monthly-sales") {
      return (await this.monthlySales(storeId, query)).items;
    }

    if (type === "low-stock") {
      return this.lowStock(storeId);
    }

    if (type === "expiring") {
      return (await this.expiring(storeId, query)).items;
    }

    return (await this.topProducts(storeId, query)).items;
  }

  private async salesInRange(
    storeId: string,
    range: DateRange,
  ): Promise<SaleWithItems[]> {
    return this.prisma.sale.findMany({
      where: {
        storeId,
        status: SaleStatus.COMPLETED,
        paidAt: {
          gte: range.from,
          lte: range.to,
        },
      },
      include: {
        items: {
          include: {
            product: {
              select: {
                id: true,
                name: true,
                sku: true,
                barcode: true,
                purchasePrice: true,
              },
            },
          },
        },
      },
      orderBy: { paidAt: "asc" },
    });
  }

  private aggregateSales(sales: SaleWithItems[]): PeriodAccumulator {
    const totals = this.emptyAccumulator();
    for (const sale of sales) {
      this.addSale(totals, sale);
    }
    return totals;
  }

  private addSale(totals: PeriodAccumulator, sale: SaleWithItems): void {
    totals.saleCount += 1;
    totals.grossSales = totals.grossSales.plus(sale.subtotal);
    totals.discounts = totals.discounts.plus(sale.discountTotal);
    totals.tax = totals.tax.plus(sale.taxTotal);
    totals.netSales = totals.netSales.plus(sale.total);

    for (const item of sale.items) {
      totals.itemCount = totals.itemCount.plus(item.quantity);
      totals.costOfGoods = totals.costOfGoods.plus(
        item.product.purchasePrice.mul(item.quantity),
      );
    }

    totals.profitEstimate = totals.netSales
      .minus(totals.tax)
      .minus(totals.costOfGoods);
  }

  private emptyAccumulator(): PeriodAccumulator {
    return {
      saleCount: 0,
      itemCount: new Prisma.Decimal(0),
      grossSales: new Prisma.Decimal(0),
      discounts: new Prisma.Decimal(0),
      tax: new Prisma.Decimal(0),
      netSales: new Prisma.Decimal(0),
      costOfGoods: new Prisma.Decimal(0),
      profitEstimate: new Prisma.Decimal(0),
    };
  }

  private presentTotals(totals: PeriodAccumulator) {
    return {
      saleCount: totals.saleCount,
      itemCount: this.quantity(totals.itemCount),
      grossSales: this.money(totals.grossSales),
      discounts: this.money(totals.discounts),
      tax: this.money(totals.tax),
      netSales: this.money(totals.netSales),
      costOfGoods: this.money(totals.costOfGoods),
      profitEstimate: this.money(totals.profitEstimate),
      averageSale: this.money(
        totals.saleCount > 0
          ? totals.netSales.div(totals.saleCount)
          : new Prisma.Decimal(0),
      ),
    };
  }

  private resolveRange(
    query: ReportQueryDto,
    fallback: "week" | "month" | "year",
  ): DateRange {
    const now = new Date();
    const toDate = query.to ?? now.toISOString().slice(0, 10);
    const fromDate = query.from ?? this.defaultFromDate(fallback, now);
    return this.dateRange(fromDate, toDate);
  }

  private resolveExpiryRange(query: ReportQueryDto): DateRange {
    const now = new Date();
    const fromDate = query.from ?? now.toISOString().slice(0, 10);
    const toDate =
      query.to ??
      new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + query.days))
        .toISOString()
        .slice(0, 10);
    return this.dateRange(fromDate, toDate);
  }

  private dateRange(fromDate: string, toDate: string): DateRange {
    if (fromDate > toDate) {
      throw badRequest(
        "INVALID_DATE_RANGE",
        "The from date must be before or equal to the to date",
      );
    }

    return {
      fromDate,
      toDate,
      from: new Date(`${fromDate}T00:00:00.000Z`),
      to: new Date(`${toDate}T23:59:59.999Z`),
    };
  }

  private defaultFromDate(
    fallback: "week" | "month" | "year",
    now: Date,
  ): string {
    const year = now.getUTCFullYear();
    const month = now.getUTCMonth();
    const day = now.getUTCDate();

    if (fallback === "week") {
      return new Date(Date.UTC(year, month, day - 6))
        .toISOString()
        .slice(0, 10);
    }

    if (fallback === "year") {
      return new Date(Date.UTC(year, month - 11, 1))
        .toISOString()
        .slice(0, 10);
    }

    return new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
  }

  private presentRange(range: DateRange) {
    return {
      from: range.fromDate,
      to: range.toDate,
    };
  }

  private datesBetween(from: Date, to: Date): string[] {
    const dates: string[] = [];
    for (
      let cursor = new Date(
        Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()),
      );
      cursor <= to;
      cursor = new Date(
        Date.UTC(
          cursor.getUTCFullYear(),
          cursor.getUTCMonth(),
          cursor.getUTCDate() + 1,
        ),
      )
    ) {
      dates.push(cursor.toISOString().slice(0, 10));
    }
    return dates;
  }

  private monthsBetween(from: Date, to: Date): string[] {
    const months: string[] = [];
    for (
      let cursor = new Date(
        Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1),
      );
      cursor <= to;
      cursor = new Date(
        Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1),
      )
    ) {
      months.push(cursor.toISOString().slice(0, 7));
    }
    return months;
  }

  private money(value: Prisma.Decimal | number | string): string {
    return new Prisma.Decimal(value).toFixed(2);
  }

  private quantity(value: Prisma.Decimal | number | string): string {
    return new Prisma.Decimal(value).toFixed(3).replace(/\.?0+$/, "");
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
