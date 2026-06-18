import { Injectable } from "@nestjs/common";

import { conflict, notFound } from "../../common/errors/api-exception";
import { normalizeName, optionalTrimmed } from "../../common/utils/normalize";
import { PrismaService } from "../../database/prisma.service";
import { CreateSupplierDto } from "./dto/create-supplier.dto";
import { UpdateSupplierDto } from "./dto/update-supplier.dto";

@Injectable()
export class SuppliersService {
  constructor(private readonly prisma: PrismaService) {}

  list(storeId: string) {
    return this.prisma.supplier.findMany({
      where: { storeId, deletedAt: null },
      orderBy: { name: "asc" },
    });
  }

  async findOne(storeId: string, id: string) {
    const supplier = await this.prisma.supplier.findFirst({
      where: { id, storeId, deletedAt: null },
    });

    if (!supplier) {
      throw notFound("SUPPLIER_NOT_FOUND", "Supplier was not found");
    }

    return supplier;
  }

  async create(storeId: string, dto: CreateSupplierDto) {
    await this.ensureNameAvailable(storeId, dto.name);

    return this.prisma.supplier.create({
      data: {
        storeId,
        name: dto.name,
        normalizedName: normalizeName(dto.name),
        contactName: optionalTrimmed(dto.contactName),
        phone: optionalTrimmed(dto.phone),
        email: optionalTrimmed(dto.email)?.toLowerCase() ?? null,
        address: optionalTrimmed(dto.address),
        notes: optionalTrimmed(dto.notes),
      },
    });
  }

  async update(storeId: string, id: string, dto: UpdateSupplierDto) {
    const supplier = await this.findOne(storeId, id);

    if (dto.name && normalizeName(dto.name) !== supplier.normalizedName) {
      await this.ensureNameAvailable(storeId, dto.name);
    }

    return this.prisma.supplier.update({
      where: { id },
      data: {
        ...(dto.name
          ? {
              name: dto.name,
              normalizedName: normalizeName(dto.name),
            }
          : {}),
        ...(dto.contactName !== undefined
          ? { contactName: optionalTrimmed(dto.contactName) }
          : {}),
        ...(dto.phone !== undefined
          ? { phone: optionalTrimmed(dto.phone) }
          : {}),
        ...(dto.email !== undefined
          ? {
              email: optionalTrimmed(dto.email)?.toLowerCase() ?? null,
            }
          : {}),
        ...(dto.address !== undefined
          ? { address: optionalTrimmed(dto.address) }
          : {}),
        ...(dto.notes !== undefined
          ? { notes: optionalTrimmed(dto.notes) }
          : {}),
      },
    });
  }

  async remove(storeId: string, id: string) {
    await this.findOne(storeId, id);
    const [activeProducts, stockedBatches] = await Promise.all([
      this.prisma.product.count({
        where: {
          storeId,
          defaultSupplierId: id,
          deletedAt: null,
        },
      }),
      this.prisma.productBatch.count({
        where: {
          storeId,
          supplierId: id,
          deletedAt: null,
          quantityOnHand: { gt: 0 },
        },
      }),
    ]);

    if (activeProducts > 0 || stockedBatches > 0) {
      throw conflict(
        "SUPPLIER_IN_USE",
        "Supplier cannot be deleted while active products or stock use it",
      );
    }

    await this.prisma.supplier.update({
      where: { id },
      data: { deletedAt: new Date() },
    });

    return { success: true };
  }

  private async ensureNameAvailable(
    storeId: string,
    name: string,
  ): Promise<void> {
    const existing = await this.prisma.supplier.findUnique({
      where: {
        storeId_normalizedName: {
          storeId,
          normalizedName: normalizeName(name),
        },
      },
      select: { id: true },
    });

    if (existing) {
      throw conflict(
        "SUPPLIER_NAME_EXISTS",
        "A supplier already uses this name",
      );
    }
  }
}
