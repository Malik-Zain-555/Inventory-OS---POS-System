import { Injectable } from "@nestjs/common";

import {
  conflict,
  conflictWithDetails,
  notFound,
} from "../../common/errors/api-exception";
import { normalizeName, optionalTrimmed } from "../../common/utils/normalize";
import { PrismaService } from "../../database/prisma.service";
import { Prisma } from "../../generated/prisma/client";
import { ProductStatus } from "../../generated/prisma/enums";
import { CreateProductDto } from "./dto/create-product.dto";
import { ExpiryQueryDto } from "./dto/expiry-query.dto";
import { ProductQueryDto } from "./dto/product-query.dto";
import { UpdateProductDto } from "./dto/update-product.dto";

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(storeId: string, query: ProductQueryDto) {
    const where: Prisma.ProductWhereInput = {
      storeId,
      ...(query.includeArchived
        ? {}
        : { deletedAt: null, status: ProductStatus.ACTIVE }),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.supplierId ? { defaultSupplierId: query.supplierId } : {}),
      ...(query.query
        ? {
            OR: [
              {
                name: {
                  contains: query.query,
                  mode: "insensitive",
                },
              },
              {
                brand: {
                  contains: query.query,
                  mode: "insensitive",
                },
              },
              {
                sku: {
                  contains: query.query,
                  mode: "insensitive",
                },
              },
              {
                barcode: {
                  contains: query.query,
                  mode: "insensitive",
                },
              },
            ],
          }
        : {}),
      ...(query.lowStock
        ? {
            minimumStock: { gt: 0 },
            stockQuantity: {
              lte: this.prisma.product.fields.minimumStock,
            },
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        include: {
          category: true,
          defaultSupplier: true,
        },
        orderBy: { name: "asc" },
        skip: query.offset,
        take: query.limit,
      }),
      this.prisma.product.count({ where }),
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

  async findOne(storeId: string, id: string) {
    const product = await this.prisma.product.findFirst({
      where: {
        id,
        storeId,
        deletedAt: null,
        status: ProductStatus.ACTIVE,
      },
      include: {
        category: true,
        defaultSupplier: true,
        batches: {
          where: { deletedAt: null },
          include: { supplier: true },
          orderBy: [{ expiryDate: "asc" }, { receivedAt: "asc" }],
        },
      },
    });

    if (!product) {
      throw notFound("PRODUCT_NOT_FOUND", "Product was not found");
    }

    return product;
  }

  async findByBarcode(storeId: string, barcode: string) {
    const product = await this.prisma.product.findFirst({
      where: {
        storeId,
        barcode: barcode.trim(),
        deletedAt: null,
        status: ProductStatus.ACTIVE,
      },
      include: {
        category: true,
        defaultSupplier: true,
      },
    });

    if (!product) {
      throw notFound(
        "PRODUCT_BARCODE_NOT_FOUND",
        "No product uses this barcode",
      );
    }

    return product;
  }

  lowStock(storeId: string) {
    return this.prisma.product.findMany({
      where: {
        storeId,
        deletedAt: null,
        status: ProductStatus.ACTIVE,
        minimumStock: { gt: 0 },
        stockQuantity: {
          lte: this.prisma.product.fields.minimumStock,
        },
      },
      include: {
        category: true,
        defaultSupplier: true,
      },
      orderBy: [{ stockQuantity: "asc" }, { name: "asc" }],
    });
  }

  expiring(storeId: string, query: ExpiryQueryDto) {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const cutoff = new Date(today);
    cutoff.setUTCDate(cutoff.getUTCDate() + query.days);

    return this.prisma.productBatch.findMany({
      where: {
        storeId,
        deletedAt: null,
        quantityOnHand: { gt: 0 },
        expiryDate: {
          not: null,
          lte: cutoff,
        },
        product: {
          deletedAt: null,
          status: ProductStatus.ACTIVE,
        },
        expiryAlertDismissals: {
          none: {
            storeId,
          },
        },
      },
      include: {
        product: true,
        supplier: true,
      },
      orderBy: [{ expiryDate: "asc" }, { product: { name: "asc" } }],
    });
  }

  async create(storeId: string, dto: CreateProductDto) {
    await this.validateReferences(
      storeId,
      dto.categoryId,
      dto.defaultSupplierId,
    );
    await this.ensureUniqueIdentifiers(storeId, dto.sku, dto.barcode);

    return this.prisma.product.create({
      data: {
        storeId,
        categoryId: dto.categoryId ?? null,
        defaultSupplierId: dto.defaultSupplierId ?? null,
        name: dto.name,
        normalizedName: normalizeName(dto.name),
        description: optionalTrimmed(dto.description),
        brand: optionalTrimmed(dto.brand),
        sku: optionalTrimmed(dto.sku),
        barcode: optionalTrimmed(dto.barcode),
        imageUrl: optionalTrimmed(dto.imageUrl),
        unit: dto.unit ?? "unit",
        purchasePrice: dto.purchasePrice,
        salePrice: dto.salePrice,
        minimumStock: dto.minimumStock ?? 0,
        trackExpiry: dto.trackExpiry ?? false,
      },
      include: {
        category: true,
        defaultSupplier: true,
      },
    });
  }

  async update(storeId: string, id: string, dto: UpdateProductDto) {
    const product = await this.findOne(storeId, id);
    await this.validateReferences(
      storeId,
      dto.categoryId,
      dto.defaultSupplierId,
    );
    await this.ensureUniqueIdentifiers(storeId, dto.sku, dto.barcode, id);

    if (dto.trackExpiry === true && !product.trackExpiry) {
      const unexpiredWithoutDates = await this.prisma.productBatch.count({
        where: {
          productId: id,
          deletedAt: null,
          quantityOnHand: { gt: 0 },
          expiryDate: null,
        },
      });

      if (unexpiredWithoutDates > 0) {
        throw conflict(
          "EXPIRY_DATE_REQUIRED",
          "Existing stocked batches need expiry dates before expiry tracking can be enabled",
        );
      }
    }

    const data: Prisma.ProductUpdateManyMutationInput = {
      ...(dto.name
        ? {
            name: dto.name,
            normalizedName: normalizeName(dto.name),
          }
        : {}),
      ...(dto.description !== undefined
        ? { description: optionalTrimmed(dto.description) }
        : {}),
      ...(dto.brand !== undefined
        ? { brand: optionalTrimmed(dto.brand) }
        : {}),
      ...(dto.sku !== undefined ? { sku: optionalTrimmed(dto.sku) } : {}),
      ...(dto.barcode !== undefined
        ? { barcode: optionalTrimmed(dto.barcode) }
        : {}),
      ...(dto.imageUrl !== undefined
        ? { imageUrl: optionalTrimmed(dto.imageUrl) }
        : {}),
      ...(dto.unit !== undefined ? { unit: dto.unit } : {}),
      ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId } : {}),
      ...(dto.defaultSupplierId !== undefined
        ? { defaultSupplierId: dto.defaultSupplierId }
        : {}),
      ...(dto.purchasePrice !== undefined
        ? { purchasePrice: dto.purchasePrice }
        : {}),
      ...(dto.salePrice !== undefined ? { salePrice: dto.salePrice } : {}),
      ...(dto.minimumStock !== undefined
        ? { minimumStock: dto.minimumStock }
        : {}),
      ...(dto.trackExpiry !== undefined
        ? { trackExpiry: dto.trackExpiry }
        : {}),
      serverVersion: { increment: 1 },
    };

    const result = await this.prisma.product.updateMany({
      where: {
        id,
        storeId,
        ...(dto.baseServerVersion !== undefined
          ? { serverVersion: dto.baseServerVersion }
          : {}),
      },
      data,
    });

    if (result.count === 0) {
      const current = await this.findOne(storeId, id);
      throw conflictWithDetails(
        "PRODUCT_SYNC_CONFLICT",
        "This product changed on another device",
        {
          currentServerVersion: current.serverVersion,
          currentUpdatedAt: current.updatedAt.toISOString(),
        },
      );
    }

    return this.prisma.product.findUniqueOrThrow({
      where: { id },
      include: {
        category: true,
        defaultSupplier: true,
      },
    });
  }

  async remove(storeId: string, id: string) {
    const product = await this.findOne(storeId, id);

    if (!product.stockQuantity.isZero()) {
      throw conflict(
        "PRODUCT_HAS_STOCK",
        "Product stock must be zero before it can be archived",
      );
    }

    await this.prisma.product.update({
      where: { id },
      data: {
        status: ProductStatus.ARCHIVED,
        deletedAt: new Date(),
      },
    });

    return { success: true };
  }

  private async validateReferences(
    storeId: string,
    categoryId?: string | null,
    supplierId?: string | null,
  ): Promise<void> {
    if (categoryId) {
      const category = await this.prisma.category.findFirst({
        where: { id: categoryId, storeId, deletedAt: null },
        select: { id: true },
      });

      if (!category) {
        throw notFound("CATEGORY_NOT_FOUND", "Category was not found");
      }
    }

    if (supplierId) {
      const supplier = await this.prisma.supplier.findFirst({
        where: { id: supplierId, storeId, deletedAt: null },
        select: { id: true },
      });

      if (!supplier) {
        throw notFound("SUPPLIER_NOT_FOUND", "Supplier was not found");
      }
    }
  }

  private async ensureUniqueIdentifiers(
    storeId: string,
    sku?: string | null,
    barcode?: string | null,
    excludeProductId?: string,
  ): Promise<void> {
    const normalizedSku = optionalTrimmed(sku);
    const normalizedBarcode = optionalTrimmed(barcode);

    if (!normalizedSku && !normalizedBarcode) {
      return;
    }

    const existing = await this.prisma.product.findFirst({
      where: {
        storeId,
        ...(excludeProductId ? { id: { not: excludeProductId } } : {}),
        OR: [
          ...(normalizedSku ? [{ sku: normalizedSku }] : []),
          ...(normalizedBarcode ? [{ barcode: normalizedBarcode }] : []),
        ],
      },
      select: {
        sku: true,
        barcode: true,
      },
    });

    if (existing?.sku === normalizedSku) {
      throw conflict("PRODUCT_SKU_EXISTS", "A product already uses this SKU");
    }

    if (existing?.barcode === normalizedBarcode) {
      throw conflict(
        "PRODUCT_BARCODE_EXISTS",
        "A product already uses this barcode",
      );
    }
  }
}
