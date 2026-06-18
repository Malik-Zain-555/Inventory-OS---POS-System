import { Injectable } from "@nestjs/common";

import { conflict, notFound } from "../../common/errors/api-exception";
import { normalizeName, optionalTrimmed } from "../../common/utils/normalize";
import { PrismaService } from "../../database/prisma.service";
import { CreateCategoryDto } from "./dto/create-category.dto";
import { UpdateCategoryDto } from "./dto/update-category.dto";

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  list(storeId: string) {
    return this.prisma.category.findMany({
      where: { storeId, deletedAt: null },
      orderBy: { name: "asc" },
    });
  }

  async findOne(storeId: string, id: string) {
    const category = await this.prisma.category.findFirst({
      where: { id, storeId, deletedAt: null },
    });

    if (!category) {
      throw notFound("CATEGORY_NOT_FOUND", "Category was not found");
    }

    return category;
  }

  async create(storeId: string, dto: CreateCategoryDto) {
    await this.ensureNameAvailable(storeId, dto.name);

    return this.prisma.category.create({
      data: {
        storeId,
        name: dto.name,
        normalizedName: normalizeName(dto.name),
        description: optionalTrimmed(dto.description),
      },
    });
  }

  async update(storeId: string, id: string, dto: UpdateCategoryDto) {
    const category = await this.findOne(storeId, id);

    if (dto.name && normalizeName(dto.name) !== category.normalizedName) {
      await this.ensureNameAvailable(storeId, dto.name);
    }

    return this.prisma.category.update({
      where: { id },
      data: {
        ...(dto.name
          ? {
              name: dto.name,
              normalizedName: normalizeName(dto.name),
            }
          : {}),
        ...(dto.description !== undefined
          ? { description: optionalTrimmed(dto.description) }
          : {}),
      },
    });
  }

  async remove(storeId: string, id: string) {
    await this.findOne(storeId, id);
    const activeProducts = await this.prisma.product.count({
      where: {
        storeId,
        categoryId: id,
        deletedAt: null,
      },
    });

    if (activeProducts > 0) {
      throw conflict(
        "CATEGORY_IN_USE",
        "Category cannot be deleted while products use it",
      );
    }

    await this.prisma.category.update({
      where: { id },
      data: { deletedAt: new Date() },
    });

    return { success: true };
  }

  private async ensureNameAvailable(
    storeId: string,
    name: string,
  ): Promise<void> {
    const existing = await this.prisma.category.findUnique({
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
        "CATEGORY_NAME_EXISTS",
        "A category already uses this name",
      );
    }
  }
}
