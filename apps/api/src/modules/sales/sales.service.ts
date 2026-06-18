import { Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";

import {
  badRequest,
  conflict,
  notFound,
} from "../../common/errors/api-exception";
import { PrismaService } from "../../database/prisma.service";
import { Prisma } from "../../generated/prisma/client";
import { ProductStatus, StockMovementType } from "../../generated/prisma/enums";
import { AuditService } from "../audit/audit.service";
import { CreateSaleDto, CreateSaleItemDto } from "./dto/create-sale.dto";
import { ReceiptEventDto } from "./dto/receipt-event.dto";

type SaleLine = {
  product: Prisma.ProductGetPayload<Record<string, never>>;
  quantity: Prisma.Decimal;
  unitPrice: Prisma.Decimal;
  discountAmount: Prisma.Decimal;
  taxAmount: Prisma.Decimal;
  grossTotal: Prisma.Decimal;
  lineTotal: Prisma.Decimal;
};

@Injectable()
export class SalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async create(storeId: string, cashierId: string, dto: CreateSaleDto) {
    if (dto.offlineId) {
      const existing = await this.prisma.sale.findUnique({
        where: {
          storeId_offlineId: {
            storeId,
            offlineId: dto.offlineId,
          },
        },
        include: this.saleInclude(),
      });

      if (existing) return existing;
    }

    const createdSale = await this.runSerializable(async (transaction) => {
      const lines = await this.prepareLines(transaction, storeId, dto.items);
      const customerId = await this.prepareCustomer(
        transaction,
        storeId,
        dto.customerId,
      );
      const subtotal = lines.reduce(
        (total, line) => total.plus(line.grossTotal),
        new Prisma.Decimal(0),
      );
      const itemDiscountTotal = lines.reduce(
        (total, line) => total.plus(line.discountAmount),
        new Prisma.Decimal(0),
      );
      const itemTaxTotal = lines.reduce(
        (total, line) => total.plus(line.taxAmount),
        new Prisma.Decimal(0),
      );
      const saleDiscount = new Prisma.Decimal(dto.discountAmount ?? 0);
      const saleTax = new Prisma.Decimal(dto.taxAmount ?? 0);
      const discountTotal = itemDiscountTotal.plus(saleDiscount);
      const taxTotal = itemTaxTotal.plus(saleTax);
      const total = subtotal.minus(discountTotal).plus(taxTotal);

      if (total.isNegative()) {
        throw badRequest(
          "SALE_TOTAL_NEGATIVE",
          "Discounts cannot exceed the sale subtotal",
        );
      }

      const sale = await transaction.sale.create({
        data: {
          storeId,
          cashierId,
          offlineId: dto.offlineId,
          customerId,
          receiptNumber: this.receiptNumber(),
          subtotal,
          discountTotal,
          taxTotal,
          total,
          paymentMethod: dto.paymentMethod?.trim() || "cash",
        },
      });

      for (const line of lines) {
        const saleItem = await transaction.saleItem.create({
          data: {
            storeId,
            saleId: sale.id,
            productId: line.product.id,
            productName: line.product.name,
            sku: line.product.sku,
            barcode: line.product.barcode,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            discountAmount: line.discountAmount,
            taxAmount: line.taxAmount,
            lineTotal: line.lineTotal,
          },
        });

        await this.consumeStock(
          transaction,
          storeId,
          cashierId,
          sale.id,
          sale.receiptNumber,
          saleItem.id,
          line.product.id,
          line.quantity,
        );
      }

      return transaction.sale.findUniqueOrThrow({
        where: { id: sale.id },
        include: this.saleInclude(),
      });
    });

    await this.auditService.record({
      storeId,
      userId: cashierId,
      action: "sale.completed",
      entityType: "Sale",
      entityId: createdSale.id,
      metadata: {
        receiptNumber: createdSale.receiptNumber,
        total: createdSale.total.toString(),
        offlineId: createdSale.offlineId,
      },
    });

    return createdSale;
  }

  async findOne(storeId: string, id: string) {
    const sale = await this.prisma.sale.findFirst({
      where: { id, storeId },
      include: this.saleInclude(),
    });

    if (!sale) {
      throw notFound("SALE_NOT_FOUND", "Sale was not found");
    }

    return sale;
  }

  async list(
    storeId: string,
    query: { limit?: number; offset?: number },
  ) {
    const limit = Math.min(Math.max(query.limit ?? 100, 1), 500);
    const offset = Math.max(query.offset ?? 0, 0);
    const where = { storeId };
    const [items, total] = await Promise.all([
      this.prisma.sale.findMany({
        where,
        include: this.saleInclude(),
        orderBy: { paidAt: "desc" },
        take: limit,
        skip: offset,
      }),
      this.prisma.sale.count({ where }),
    ]);

    return {
      items,
      pagination: { total, limit, offset },
    };
  }

  async recordReceiptEvent(
    storeId: string,
    userId: string,
    id: string,
    action: "receipt.printed" | "receipt.exported",
    dto: ReceiptEventDto,
  ) {
    const sale = await this.findOne(storeId, id);
    await this.auditService.record({
      storeId,
      userId,
      action,
      entityType: "Sale",
      entityId: sale.id,
      metadata: {
        receiptNumber: sale.receiptNumber,
        format: dto.format,
        filePath: dto.filePath,
      },
    });

    return { ok: true };
  }

  private async prepareLines(
    transaction: Prisma.TransactionClient,
    storeId: string,
    items: CreateSaleItemDto[],
  ): Promise<SaleLine[]> {
    const quantityByProduct = new Map<string, Prisma.Decimal>();
    for (const item of items) {
      const quantity = new Prisma.Decimal(item.quantity);
      quantityByProduct.set(
        item.productId,
        (quantityByProduct.get(item.productId) ?? new Prisma.Decimal(0)).plus(
          quantity,
        ),
      );
    }

    const products = new Map(
      (
        await transaction.product.findMany({
          where: {
            id: { in: [...quantityByProduct.keys()] },
            storeId,
            deletedAt: null,
            status: ProductStatus.ACTIVE,
          },
        })
      ).map((product) => [product.id, product]),
    );

    for (const [productId, quantity] of quantityByProduct) {
      const product = products.get(productId);
      if (!product) {
        throw notFound("PRODUCT_NOT_FOUND", "Product was not found");
      }

      if (product.stockQuantity.lessThan(quantity)) {
        throw conflict(
          "INSUFFICIENT_STOCK",
          `${product.name} does not have enough stock for this sale`,
        );
      }
    }

    return items.map((item) => {
      const product = products.get(item.productId);
      if (!product) {
        throw notFound("PRODUCT_NOT_FOUND", "Product was not found");
      }

      const quantity = new Prisma.Decimal(item.quantity);
      const unitPrice =
        item.unitPrice !== undefined
          ? new Prisma.Decimal(item.unitPrice)
          : product.salePrice;
      const discountAmount = new Prisma.Decimal(item.discountAmount ?? 0);
      const taxAmount = new Prisma.Decimal(item.taxAmount ?? 0);
      const grossTotal = unitPrice.mul(quantity);
      const lineTotal = grossTotal.minus(discountAmount).plus(taxAmount);

      if (lineTotal.isNegative()) {
        throw badRequest(
          "SALE_LINE_TOTAL_NEGATIVE",
          "Line discounts cannot exceed the line subtotal",
        );
      }

      return {
        product,
        quantity,
        unitPrice,
        discountAmount,
        taxAmount,
        grossTotal,
        lineTotal,
      };
    });
  }

  private async prepareCustomer(
    transaction: Prisma.TransactionClient,
    storeId: string,
    customerId?: string,
  ): Promise<string | null> {
    if (!customerId) return null;

    const customer = await transaction.customer.findFirst({
      where: { id: customerId, storeId, deletedAt: null },
      select: { id: true },
    });

    if (!customer) {
      throw notFound("CUSTOMER_NOT_FOUND", "Customer was not found");
    }

    return customer.id;
  }

  private async consumeStock(
    transaction: Prisma.TransactionClient,
    storeId: string,
    cashierId: string,
    saleId: string,
    receiptNumber: string,
    saleItemId: string,
    productId: string,
    quantity: Prisma.Decimal,
  ): Promise<void> {
    let remaining = quantity;

    while (remaining.greaterThan(0)) {
      const batch = await transaction.productBatch.findFirst({
        where: {
          storeId,
          productId,
          deletedAt: null,
          quantityOnHand: { gt: 0 },
        },
        orderBy: [{ expiryDate: "asc" }, { receivedAt: "asc" }],
      });

      if (!batch) {
        throw conflict(
          "INSUFFICIENT_BATCH_STOCK",
          "No stocked batch can fulfill this sale",
        );
      }

      const consumed = batch.quantityOnHand.lessThan(remaining)
        ? batch.quantityOnHand
        : remaining;
      const nextBatchQuantity = batch.quantityOnHand.minus(consumed);
      const updatedBatch = await transaction.productBatch.update({
        where: { id: batch.id },
        data: { quantityOnHand: nextBatchQuantity },
      });
      const quantityDelta = consumed.negated();
      const updatedProduct = await transaction.product.update({
        where: { id: productId },
        data: {
          stockQuantity: { increment: quantityDelta },
        },
      });

      await transaction.stockMovement.create({
        data: {
          storeId,
          productId,
          batchId: batch.id,
          saleId,
          saleItemId,
          createdById: cashierId,
          type: StockMovementType.SALE,
          quantityDelta,
          quantityAfter: updatedProduct.stockQuantity,
          batchQuantityAfter: updatedBatch.quantityOnHand,
          reason: `Sale ${receiptNumber}`,
        },
      });

      remaining = remaining.minus(consumed);
    }
  }

  private receiptNumber(): string {
    const date = new Date();
    const stamp = date
      .toISOString()
      .slice(0, 19)
      .replace(/[-:T]/g, "");
    return `SALE-${stamp}-${randomUUID().slice(0, 8).toUpperCase()}`;
  }

  private saleInclude() {
    return {
      cashier: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
      customer: true,
      items: {
        orderBy: { createdAt: "asc" as const },
      },
    };
  }

  private async runSerializable<T>(
    operation: (transaction: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        return await this.prisma.$transaction(operation, {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        });
      } catch (error) {
        const isWriteConflict =
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2034";

        if (!isWriteConflict || attempt === 3) {
          if (isWriteConflict) {
            throw conflict(
              "SALE_STOCK_UPDATE_CONFLICT",
              "Stock changed concurrently; retry the sale",
            );
          }

          throw error;
        }
      }
    }

    throw conflict(
      "SALE_STOCK_UPDATE_CONFLICT",
      "Stock changed concurrently; retry the sale",
    );
  }
}
