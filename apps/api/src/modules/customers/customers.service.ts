import { Injectable } from "@nestjs/common";

import {
  conflict,
  conflictWithDetails,
  notFound,
} from "../../common/errors/api-exception";
import { normalizeName, optionalTrimmed } from "../../common/utils/normalize";
import { PrismaService } from "../../database/prisma.service";
import { Prisma } from "../../generated/prisma/client";
import { CreateCustomerDto } from "./dto/create-customer.dto";
import { CustomerQueryDto } from "./dto/customer-query.dto";
import { UpdateCustomerDto } from "./dto/update-customer.dto";

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(storeId: string, query: CustomerQueryDto) {
    const where: Prisma.CustomerWhereInput = {
      storeId,
      deletedAt: null,
      ...(query.query
        ? {
            OR: [
              { name: { contains: query.query, mode: "insensitive" } },
              { phone: { contains: query.query, mode: "insensitive" } },
              { address: { contains: query.query, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.customer.findMany({
        where,
        include: {
          _count: { select: { sales: true } },
        },
        orderBy: [{ name: "asc" }, { createdAt: "asc" }],
        skip: query.offset,
        take: query.limit,
      }),
      this.prisma.customer.count({ where }),
    ]);

    return {
      items: items.map((customer) => ({
        ...customer,
        purchaseCount: customer._count.sales,
        _count: undefined,
      })),
      pagination: {
        total,
        limit: query.limit,
        offset: query.offset,
      },
    };
  }

  async findOne(storeId: string, id: string) {
    const customer = await this.prisma.customer.findFirst({
      where: { id, storeId, deletedAt: null },
      include: this.customerDetailInclude(),
    });

    if (!customer) {
      throw notFound("CUSTOMER_NOT_FOUND", "Customer was not found");
    }

    return customer;
  }

  async create(storeId: string, dto: CreateCustomerDto) {
    await this.ensurePhoneAvailable(storeId, dto.phone);

    const customer = await this.prisma.customer.create({
      data: {
        storeId,
        name: dto.name,
        normalizedName: normalizeName(dto.name),
        phone: optionalTrimmed(dto.phone),
        address: optionalTrimmed(dto.address),
        notes: optionalTrimmed(dto.notes),
        creditDue: dto.creditDue ?? 0,
      },
    });

    return this.findOne(storeId, customer.id);
  }

  async update(storeId: string, id: string, dto: UpdateCustomerDto) {
    const current = await this.findOne(storeId, id);
    await this.ensurePhoneAvailable(storeId, dto.phone, id);

    const data: Prisma.CustomerUpdateManyMutationInput = {
      ...(dto.name
        ? {
            name: dto.name,
            normalizedName: normalizeName(dto.name),
          }
        : {}),
      ...(dto.phone !== undefined ? { phone: optionalTrimmed(dto.phone) } : {}),
      ...(dto.address !== undefined
        ? { address: optionalTrimmed(dto.address) }
        : {}),
      ...(dto.notes !== undefined ? { notes: optionalTrimmed(dto.notes) } : {}),
      ...(dto.creditDue !== undefined ? { creditDue: dto.creditDue } : {}),
      serverVersion: { increment: 1 },
    };

    const result = await this.prisma.customer.updateMany({
      where: {
        id,
        storeId,
        deletedAt: null,
        ...(dto.baseServerVersion !== undefined
          ? { serverVersion: dto.baseServerVersion }
          : {}),
      },
      data,
    });

    if (result.count === 0) {
      throw conflictWithDetails(
        "CUSTOMER_SYNC_CONFLICT",
        "This customer changed on another device",
        {
          currentServerVersion: current.serverVersion,
          currentUpdatedAt: current.updatedAt.toISOString(),
        },
      );
    }

    return this.findOne(storeId, id);
  }

  private customerDetailInclude() {
    return {
      sales: {
        orderBy: { paidAt: "desc" as const },
        take: 25,
        include: {
          items: {
            orderBy: { createdAt: "asc" as const },
          },
          cashier: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      },
    };
  }

  private async ensurePhoneAvailable(
    storeId: string,
    phone?: string | null,
    excludeCustomerId?: string,
  ): Promise<void> {
    const normalizedPhone = optionalTrimmed(phone);
    if (!normalizedPhone) return;

    const existing = await this.prisma.customer.findFirst({
      where: {
        storeId,
        phone: normalizedPhone,
        deletedAt: null,
        ...(excludeCustomerId ? { id: { not: excludeCustomerId } } : {}),
      },
      select: { id: true },
    });

    if (existing) {
      throw conflict(
        "CUSTOMER_PHONE_EXISTS",
        "A customer already uses this phone number",
      );
    }
  }
}
