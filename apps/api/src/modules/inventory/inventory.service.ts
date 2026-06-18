import { Injectable } from "@nestjs/common";

import {
  badRequest,
  conflict,
  notFound,
} from "../../common/errors/api-exception";
import { optionalTrimmed } from "../../common/utils/normalize";
import { PrismaService } from "../../database/prisma.service";
import { Prisma } from "../../generated/prisma/client";
import { ProductStatus, StockMovementType } from "../../generated/prisma/enums";
import { MovementQueryDto } from "./dto/movement-query.dto";
import { ReceiveBatchDto } from "./dto/receive-batch.dto";
import { StockAdjustmentDto } from "./dto/stock-adjustment.dto";
import { UpdateBatchDto } from "./dto/update-batch.dto";

@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}

  async listBatches(storeId: string, productId: string) {
    await this.requireProduct(storeId, productId);

    return this.prisma.productBatch.findMany({
      where: {
        storeId,
        productId,
        deletedAt: null,
      },
      include: {
        supplier: true,
      },
      orderBy: [{ expiryDate: "asc" }, { receivedAt: "asc" }],
    });
  }

  async findBatch(storeId: string, id: string) {
    const batch = await this.prisma.productBatch.findFirst({
      where: {
        id,
        storeId,
        deletedAt: null,
      },
      include: {
        product: true,
        supplier: true,
      },
    });

    if (!batch) {
      throw notFound("BATCH_NOT_FOUND", "Product batch was not found");
    }

    return batch;
  }

  async receiveBatch(
    storeId: string,
    createdById: string,
    productId: string,
    dto: ReceiveBatchDto,
  ) {
    return this.runSerializable(async (transaction) => {
      const product = await transaction.product.findFirst({
        where: {
          id: productId,
          storeId,
          deletedAt: null,
          status: ProductStatus.ACTIVE,
        },
      });

      if (!product) {
        throw notFound("PRODUCT_NOT_FOUND", "Product was not found");
      }

      if (product.trackExpiry && !dto.expiryDate) {
        throw badRequest(
          "EXPIRY_DATE_REQUIRED",
          "An expiry date is required for this product",
        );
      }

      const supplierId = dto.supplierId ?? product.defaultSupplierId;

      if (supplierId) {
        const supplier = await transaction.supplier.findFirst({
          where: {
            id: supplierId,
            storeId,
            deletedAt: null,
          },
          select: { id: true },
        });

        if (!supplier) {
          throw notFound("SUPPLIER_NOT_FOUND", "Supplier was not found");
        }
      }

      const batchNumber = optionalTrimmed(dto.batchNumber);
      if (batchNumber) {
        const existingBatch = await transaction.productBatch.findUnique({
          where: {
            storeId_productId_batchNumber: {
              storeId,
              productId,
              batchNumber,
            },
          },
          select: { id: true },
        });

        if (existingBatch) {
          throw conflict(
            "BATCH_NUMBER_EXISTS",
            "This product already has a batch with that number",
          );
        }
      }

      const quantity = new Prisma.Decimal(dto.quantity);
      const batch = await transaction.productBatch.create({
        data: {
          storeId,
          productId,
          supplierId,
          batchNumber,
          expiryDate: dto.expiryDate
            ? this.parseDateOnly(dto.expiryDate)
            : null,
          receivedAt: dto.receivedAt ? new Date(dto.receivedAt) : new Date(),
          purchasePrice:
            dto.purchasePrice !== undefined
              ? dto.purchasePrice
              : product.purchasePrice,
          initialQuantity: quantity,
          quantityOnHand: quantity,
        },
      });
      const updatedProduct = await transaction.product.update({
        where: { id: productId },
        data: {
          stockQuantity: { increment: quantity },
        },
      });
      const movement = await transaction.stockMovement.create({
        data: {
          storeId,
          productId,
          batchId: batch.id,
          createdById,
          type: StockMovementType.PURCHASE,
          quantityDelta: quantity,
          quantityAfter: updatedProduct.stockQuantity,
          batchQuantityAfter: batch.quantityOnHand,
          reason: optionalTrimmed(dto.reason) ?? "Stock received into batch",
        },
      });

      return {
        batch: await transaction.productBatch.findUniqueOrThrow({
          where: { id: batch.id },
          include: {
            product: true,
            supplier: true,
          },
        }),
        movement,
      };
    });
  }

  async updateBatch(storeId: string, id: string, dto: UpdateBatchDto) {
    const batch = await this.findBatch(storeId, id);

    if (dto.supplierId) {
      const supplier = await this.prisma.supplier.findFirst({
        where: {
          id: dto.supplierId,
          storeId,
          deletedAt: null,
        },
        select: { id: true },
      });

      if (!supplier) {
        throw notFound("SUPPLIER_NOT_FOUND", "Supplier was not found");
      }
    }

    if (
      batch.product.trackExpiry &&
      !batch.quantityOnHand.isZero() &&
      dto.expiryDate === null
    ) {
      throw badRequest(
        "EXPIRY_DATE_REQUIRED",
        "A stocked batch for this product must have an expiry date",
      );
    }

    const batchNumber =
      dto.batchNumber !== undefined
        ? optionalTrimmed(dto.batchNumber)
        : undefined;

    if (batchNumber && batchNumber !== batch.batchNumber) {
      const existing = await this.prisma.productBatch.findUnique({
        where: {
          storeId_productId_batchNumber: {
            storeId,
            productId: batch.productId,
            batchNumber,
          },
        },
        select: { id: true },
      });

      if (existing) {
        throw conflict(
          "BATCH_NUMBER_EXISTS",
          "This product already has a batch with that number",
        );
      }
    }

    return this.prisma.productBatch.update({
      where: { id },
      data: {
        ...(dto.batchNumber !== undefined ? { batchNumber } : {}),
        ...(dto.supplierId !== undefined ? { supplierId: dto.supplierId } : {}),
        ...(dto.expiryDate !== undefined
          ? {
              expiryDate: dto.expiryDate
                ? this.parseDateOnly(dto.expiryDate)
                : null,
            }
          : {}),
      },
      include: {
        product: true,
        supplier: true,
      },
    });
  }

  async removeBatch(storeId: string, id: string) {
    const batch = await this.findBatch(storeId, id);

    if (!batch.quantityOnHand.isZero()) {
      throw conflict(
        "BATCH_HAS_STOCK",
        "Batch stock must be zero before it can be deleted",
      );
    }

    await this.prisma.productBatch.update({
      where: { id },
      data: { deletedAt: new Date() },
    });

    return { success: true };
  }

  async dismissExpiryAlert(storeId: string, dismissedById: string, id: string) {
    const batch = await this.findBatch(storeId, id);

    if (!batch.expiryDate) {
      throw badRequest(
        "BATCH_EXPIRY_NOT_TRACKED",
        "Only expiry-tracked batches can be dismissed from expiry alerts",
      );
    }

    const dismissal = await this.prisma.expiryAlertDismissal.upsert({
      where: {
        storeId_batchId: {
          storeId,
          batchId: id,
        },
      },
      update: {
        dismissedById,
        checkedAt: new Date(),
      },
      create: {
        storeId,
        batchId: id,
        dismissedById,
      },
      include: {
        dismissedBy: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    return {
      success: true,
      batchId: batch.id,
      productId: batch.productId,
      checkedAt: dismissal.checkedAt.toISOString(),
      dismissedBy: dismissal.dismissedBy,
    };
  }

  async adjustStock(
    storeId: string,
    createdById: string,
    dto: StockAdjustmentDto,
  ) {
    const quantityDelta = new Prisma.Decimal(dto.quantityDelta);

    return this.runSerializable(async (transaction) => {
      const batch = await transaction.productBatch.findFirst({
        where: {
          id: dto.batchId,
          storeId,
          deletedAt: null,
        },
        include: {
          product: true,
        },
      });

      if (
        !batch ||
        batch.product.deletedAt ||
        batch.product.status !== ProductStatus.ACTIVE
      ) {
        throw notFound("BATCH_NOT_FOUND", "Product batch was not found");
      }

      const nextBatchQuantity = batch.quantityOnHand.plus(quantityDelta);

      if (nextBatchQuantity.isNegative()) {
        throw conflict(
          "INSUFFICIENT_BATCH_STOCK",
          "Adjustment would make batch stock negative",
        );
      }

      const updatedBatch = await transaction.productBatch.update({
        where: { id: batch.id },
        data: { quantityOnHand: nextBatchQuantity },
      });
      const updatedProduct = await transaction.product.update({
        where: { id: batch.productId },
        data: {
          stockQuantity: { increment: quantityDelta },
        },
      });

      return transaction.stockMovement.create({
        data: {
          storeId,
          productId: batch.productId,
          batchId: batch.id,
          createdById,
          type: quantityDelta.isPositive()
            ? StockMovementType.ADJUSTMENT_IN
            : StockMovementType.ADJUSTMENT_OUT,
          quantityDelta,
          quantityAfter: updatedProduct.stockQuantity,
          batchQuantityAfter: updatedBatch.quantityOnHand,
          reason: dto.reason,
        },
        include: {
          product: true,
          batch: true,
          createdBy: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      });
    });
  }

  async movements(storeId: string, query: MovementQueryDto) {
    if (query.from && query.to && query.from > query.to) {
      throw badRequest(
        "INVALID_DATE_RANGE",
        "The from date must be before or equal to the to date",
      );
    }

    const where: Prisma.StockMovementWhereInput = {
      storeId,
      ...(query.productId ? { productId: query.productId } : {}),
      ...(query.batchId ? { batchId: query.batchId } : {}),
      ...(query.type ? { type: query.type } : {}),
      ...(query.from || query.to
        ? {
            occurredAt: {
              ...(query.from
                ? { gte: new Date(`${query.from}T00:00:00.000Z`) }
                : {}),
              ...(query.to
                ? { lte: new Date(`${query.to}T23:59:59.999Z`) }
                : {}),
            },
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.stockMovement.findMany({
        where,
        include: {
          product: true,
          batch: true,
          createdBy: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
        orderBy: { occurredAt: "desc" },
        skip: query.offset,
        take: query.limit,
      }),
      this.prisma.stockMovement.count({ where }),
    ]);

    return {
      items,
      pagination: {
        total,
        limit: query.limit,
        offset: query.offset,
      },
    };
  }

  private async requireProduct(storeId: string, productId: string) {
    const product = await this.prisma.product.findFirst({
      where: {
        id: productId,
        storeId,
        deletedAt: null,
        status: ProductStatus.ACTIVE,
      },
      select: { id: true },
    });

    if (!product) {
      throw notFound("PRODUCT_NOT_FOUND", "Product was not found");
    }

    return product;
  }

  private parseDateOnly(value: string): Date {
    return new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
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
              "STOCK_UPDATE_CONFLICT",
              "Stock changed concurrently; retry the request",
            );
          }

          throw error;
        }
      }
    }

    throw conflict(
      "STOCK_UPDATE_CONFLICT",
      "Stock changed concurrently; retry the request",
    );
  }
}
