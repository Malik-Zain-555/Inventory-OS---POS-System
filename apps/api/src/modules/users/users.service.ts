import { Injectable, Optional } from "@nestjs/common";
import * as argon2 from "argon2";

import { badRequest, conflict, notFound } from "../../common/errors/api-exception";
import {
  permissionsForRole,
  sanitizePermissionOverrides,
} from "../../common/permissions/permissions";
import { PrismaService } from "../../database/prisma.service";
import { Prisma } from "../../generated/prisma/client";
import { Role, UserStatus } from "../../generated/prisma/enums";
import { AuditService } from "../audit/audit.service";
import type { AuthenticatedUser } from "../auth/auth.types";
import { CreateUserDto } from "./dto/create-user.dto";
import { UpdateUserDto } from "./dto/update-user.dto";
import { UserQueryDto } from "./dto/user-query.dto";

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly auditService?: AuditService,
  ) {}

  findById(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
      include: {
        store: {
              select: {
                id: true,
                name: true,
                storeCode: true,
                businessType: true,
                isActive: true,
                requireTrustedDevices: true,
                maxActiveDevices: true,
              },
            },
          },
    });
  }

  findActiveDeviceSession(input: {
    id: string;
    userId: string;
    storeId: string;
  }) {
    return this.prisma.deviceSession.findFirst({
      where: {
        id: input.id,
        userId: input.userId,
        storeId: input.storeId,
        revokedAt: null,
      },
      select: {
        id: true,
        isTrusted: true,
        revokedAt: true,
      },
    });
  }

  async listForStore(storeId: string, query: UserQueryDto = {}) {
    const limit = query.limit ?? 50;
    const offset = query.offset ?? 0;
    const search = query.query?.trim();
    const where = {
      storeId,
      ...(query.role ? { role: query.role } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" as const } },
              { email: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        orderBy: [{ status: "asc" }, { name: "asc" }],
        take: limit,
        skip: offset,
        select: this.safeUserSelect(),
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      items,
      pagination: { total, limit, offset },
    };
  }

  async findOneForStore(storeId: string, id: string) {
    const user = await this.prisma.user.findFirst({
      where: { id, storeId },
      select: this.safeUserSelect(),
    });

    if (!user) {
      throw notFound("USER_NOT_FOUND", "User profile was not found");
    }

    return user;
  }

  async createForStore(
    storeId: string,
    dto: CreateUserDto,
    actor?: AuthenticatedUser,
  ) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existing) {
      throw conflict("USER_EMAIL_EXISTS", "A user already uses this email");
    }

    const created = await this.prisma.user.create({
      data: {
        storeId,
        name: dto.name.trim(),
        email,
        phone: dto.phone?.trim() || null,
        passwordHash: await argon2.hash(dto.password, {
          type: argon2.argon2id,
        }),
        role: dto.role,
        permissionOverrides: this.permissionOverridesJson(
          dto.permissionOverrides,
        ),
        status: dto.status ?? UserStatus.ACTIVE,
      },
      select: this.safeUserSelect(),
    });

    await this.auditService?.record({
      storeId,
      userId: actor?.id ?? null,
      action: "user.created",
      entityType: "User",
      entityId: created.id,
      metadata: { role: created.role, status: created.status },
    });

    return created;
  }

  async updateForStore(
    storeId: string,
    id: string,
    actor: AuthenticatedUser,
    dto: UpdateUserDto,
  ) {
    const existing = await this.prisma.user.findFirst({
      where: { id, storeId },
      select: {
        id: true,
        role: true,
        status: true,
      },
    });

    if (!existing) {
      throw notFound("USER_NOT_FOUND", "User profile was not found");
    }

    if (
      existing.id === actor.id &&
      ((dto.role !== undefined && dto.role !== existing.role) ||
        (dto.status !== undefined && dto.status !== existing.status))
    ) {
      throw badRequest(
        "SELF_ROLE_STATUS_CHANGE_BLOCKED",
        "Admins cannot change their own role or status",
      );
    }

    await this.ensureActiveAdminRemains(storeId, existing, dto);

    try {
      const updated = await this.prisma.user.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.email !== undefined
            ? { email: dto.email.trim().toLowerCase() }
            : {}),
          ...(dto.phone !== undefined
            ? { phone: dto.phone?.trim() || null }
            : {}),
          ...(dto.role !== undefined ? { role: dto.role } : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(dto.permissionOverrides !== undefined
            ? {
                permissionOverrides: this.permissionOverridesJson(
                  dto.permissionOverrides,
                ),
              }
            : {}),
        },
        select: this.safeUserSelect(),
      });

      await this.auditService?.record({
        storeId,
        userId: actor.id,
        action:
          dto.role !== undefined && dto.role !== existing.role
            ? "user.role_changed"
            : "user.updated",
        entityType: "User",
        entityId: id,
        metadata: {
          previousRole: existing.role,
          nextRole: dto.role ?? existing.role,
          nextStatus: dto.status ?? existing.status,
        },
      });

      return updated;
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw conflict(
          "USER_IDENTIFIER_EXISTS",
          "A user already uses this email or phone",
        );
      }

      throw error;
    }
  }

  async disableForStore(storeId: string, id: string, actor: AuthenticatedUser) {
    const existing = await this.prisma.user.findFirst({
      where: { id, storeId },
      select: {
        id: true,
        role: true,
        status: true,
      },
    });

    if (!existing) {
      throw notFound("USER_NOT_FOUND", "User profile was not found");
    }

    if (existing.id === actor.id) {
      throw badRequest(
        "SELF_DISABLE_BLOCKED",
        "Admins cannot disable their own profile",
      );
    }

    await this.ensureActiveAdminRemains(storeId, existing, {
      status: UserStatus.DISABLED,
    });

    const disabled = await this.prisma.user.update({
      where: { id },
      data: { status: UserStatus.DISABLED },
      select: this.safeUserSelect(),
    });

    await this.prisma.refreshToken.updateMany({
      where: { userId: id, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    await this.auditService?.record({
      storeId,
      userId: actor.id,
      action: "user.disabled",
      entityType: "User",
      entityId: id,
    });

    return disabled;
  }

  resetPasswordPlaceholder(storeId: string, id: string) {
    return this.prisma.user
      .findFirst({
        where: { id, storeId },
        select: { id: true },
      })
      .then((user) => {
        if (!user) {
          throw notFound("USER_NOT_FOUND", "User profile was not found");
        }

        return {
          success: true,
          message:
            "Password reset workflow placeholder. Email/SMS delivery is not configured yet.",
        };
      });
  }

  toSafeUser(user: {
    id: string;
    storeId: string;
    name: string;
    email: string;
    phone?: string | null;
    role: Role;
    permissionOverrides?: unknown;
    status: UserStatus;
    store?: {
      id: string;
      name: string;
      storeCode?: string | null;
      businessType: string;
      isActive: boolean;
      requireTrustedDevices?: boolean;
      maxActiveDevices?: number;
    } | null;
  }): AuthenticatedUser {
    const permissionOverrides =
      sanitizePermissionOverrides(user.permissionOverrides) ?? undefined;
    return {
      id: user.id,
      storeId: user.storeId,
      name: user.name,
      email: user.email,
      phone: user.phone ?? null,
      role: user.role,
      permissions: permissionsForRole(user.role, permissionOverrides),
      status: user.status,
      ...(user.store
        ? {
            store: {
              id: user.store.id,
              name: user.store.name,
              storeCode: user.store.storeCode,
              businessType: user.store.businessType,
              isActive: user.store.isActive,
              requireTrustedDevices: user.store.requireTrustedDevices,
              maxActiveDevices: user.store.maxActiveDevices,
            },
          }
        : {}),
    };
  }

  private safeUserSelect() {
    return {
      id: true,
      storeId: true,
      name: true,
      email: true,
      phone: true,
      role: true,
      permissionOverrides: true,
      status: true,
      lastLoginAt: true,
      createdAt: true,
      updatedAt: true,
    } as const;
  }

  private permissionOverridesJson(
    value: unknown,
  ): Prisma.InputJsonObject | undefined {
    const sanitized = sanitizePermissionOverrides(value);
    if (!sanitized) return undefined;
    return sanitized as Prisma.InputJsonObject;
  }

  private async ensureActiveAdminRemains(
    storeId: string,
    existing: { id: string; role: Role; status: UserStatus },
    dto: Pick<UpdateUserDto, "role" | "status">,
  ) {
    const nextRole = dto.role ?? existing.role;
    const nextStatus = dto.status ?? existing.status;
    const removesActiveAdmin =
      existing.role === Role.ADMIN &&
      existing.status === UserStatus.ACTIVE &&
      (nextRole !== Role.ADMIN || nextStatus !== UserStatus.ACTIVE);

    if (!removesActiveAdmin) return;

    const otherActiveAdmins = await this.prisma.user.count({
      where: {
        storeId,
        id: { not: existing.id },
        role: Role.ADMIN,
        status: UserStatus.ACTIVE,
      },
    });

    if (otherActiveAdmins === 0) {
      throw badRequest(
        "LAST_ADMIN_REQUIRED",
        "At least one active admin must remain in the store",
      );
    }
  }

  private isUniqueConstraintError(error: unknown): error is { code: "P2002" } {
    return (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    );
  }
}
