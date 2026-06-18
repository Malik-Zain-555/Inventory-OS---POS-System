import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import * as argon2 from "argon2";
import { createHash, randomBytes } from "node:crypto";

import { badRequest, conflict, notFound } from "../../common/errors/api-exception";
import { PrismaService } from "../../database/prisma.service";
import {
  Role,
  StaffRequestStatus,
  UserStatus,
} from "../../generated/prisma/enums";
import { AuditService } from "../audit/audit.service";
import type { AuthenticatedUser } from "../auth/auth.types";
import { ApproveStaffRequestDto } from "./dto/approve-staff-request.dto";
import { CreateInviteDto } from "./dto/create-invite.dto";
import { CreateStaffRequestDto } from "./dto/create-staff-request.dto";

@Injectable()
export class StoreAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async profile(user: AuthenticatedUser) {
    const store = await this.prisma.store.findUnique({
      where: { id: user.storeId },
      select: {
        id: true,
        name: true,
        businessType: true,
        storeCode: true,
        inviteQrCode: true,
        requireTrustedDevices: true,
        maxActiveDevices: true,
        isActive: true,
      },
    });

    if (!store) throw notFound("STORE_NOT_FOUND", "Store was not found");
    return store;
  }

  listInvites(storeId: string) {
    return this.prisma.storeInviteCode.findMany({
      where: { storeId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        codePrefix: true,
        label: true,
        expiresAt: true,
        revokedAt: true,
        maxUses: true,
        useCount: true,
        createdAt: true,
      },
    });
  }

  async createInvite(
    user: AuthenticatedUser,
    dto: CreateInviteDto,
  ): Promise<{
    id: string;
    code: string;
    qrPayload: string;
    expiresAt: Date;
    maxUses: number;
  }> {
    const code = this.generateInviteCode();
    const expiresAt = new Date(
      Date.now() + (dto.expiresInHours ?? 168) * 60 * 60 * 1000,
    );
    const invite = await this.prisma.storeInviteCode.create({
      data: {
        storeId: user.storeId,
        codeHash: this.hashCode(code),
        codePrefix: code.slice(0, 8),
        label: dto.label?.trim() || null,
        createdById: user.id,
        expiresAt,
        maxUses: dto.maxUses ?? 1,
      },
      select: {
        id: true,
        expiresAt: true,
        maxUses: true,
      },
    });

    await this.auditService.record({
      storeId: user.storeId,
      userId: user.id,
      action: "invite.created",
      entityType: "StoreInviteCode",
      entityId: invite.id,
      metadata: { expiresAt: invite.expiresAt, maxUses: invite.maxUses },
    });

    return {
      ...invite,
      code,
      qrPayload: `inventory-os://join?code=${encodeURIComponent(code)}`,
    };
  }

  async revokeInvite(user: AuthenticatedUser, inviteId: string) {
    const result = await this.prisma.storeInviteCode.updateMany({
      where: { id: inviteId, storeId: user.storeId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    if (result.count !== 1) {
      throw notFound("INVITE_NOT_FOUND", "Invite code was not found");
    }

    await this.auditService.record({
      storeId: user.storeId,
      userId: user.id,
      action: "invite.revoked",
      entityType: "StoreInviteCode",
      entityId: inviteId,
    });

    return { success: true };
  }

  async createStaffRequest(dto: CreateStaffRequestDto) {
    const lookup = await this.resolveJoinCode(dto.code);
    const existingPending = await this.prisma.pendingStaffRequest.findFirst({
      where: {
        storeId: lookup.storeId,
        status: StaffRequestStatus.PENDING,
        OR: [
          ...(dto.email
            ? [{ email: dto.email.trim().toLowerCase() }]
            : []),
          ...(dto.phone ? [{ phone: dto.phone.trim() }] : []),
        ],
      },
      select: { id: true },
    });

    if (existingPending) {
      throw conflict(
        "STAFF_REQUEST_ALREADY_PENDING",
        "A pending access request already exists for this contact",
      );
    }

    const request = await this.prisma.$transaction(async (transaction) => {
      if (lookup.inviteCodeId) {
        const updated = await transaction.storeInviteCode.updateMany({
          where: {
            id: lookup.inviteCodeId,
            revokedAt: null,
            expiresAt: { gt: new Date() },
            useCount: { lt: lookup.maxUses },
          },
          data: { useCount: { increment: 1 } },
        });

        if (updated.count !== 1) {
          throw new BadRequestException({
            error: "INVITE_EXPIRED",
            message: "Invite code is expired, revoked, or fully used",
          });
        }
      }

      return transaction.pendingStaffRequest.create({
        data: {
          storeId: lookup.storeId,
          inviteCodeId: lookup.inviteCodeId,
          name: dto.name.trim(),
          email: dto.email?.trim().toLowerCase() || null,
          phone: dto.phone?.trim() || null,
          requestedRole: dto.requestedRole ?? Role.CASHIER,
          message: dto.message?.trim() || null,
        },
        select: {
          id: true,
          status: true,
          createdAt: true,
        },
      });
    });

    await this.auditService.record({
      storeId: lookup.storeId,
      action: "staff_request.created",
      entityType: "PendingStaffRequest",
      entityId: request.id,
      metadata: { requestedRole: dto.requestedRole ?? Role.CASHIER },
    });

    return {
      ...request,
      message:
        "Access request sent. Store data stays locked until an admin approves it.",
    };
  }

  async requestStatus(id: string) {
    const request = await this.prisma.pendingStaffRequest.findUnique({
      where: { id },
      select: { id: true, status: true, decidedAt: true, updatedAt: true },
    });

    if (!request) {
      throw notFound("STAFF_REQUEST_NOT_FOUND", "Access request was not found");
    }

    return request;
  }

  listStaffRequests(storeId: string, status?: StaffRequestStatus) {
    return this.prisma.pendingStaffRequest.findMany({
      where: { storeId, ...(status ? { status } : {}) },
      orderBy: { createdAt: "desc" },
      include: {
        inviteCode: {
          select: { id: true, codePrefix: true, label: true },
        },
      },
    });
  }

  async approveStaffRequest(
    user: AuthenticatedUser,
    id: string,
    dto: ApproveStaffRequestDto,
  ) {
    const request = await this.prisma.pendingStaffRequest.findFirst({
      where: { id, storeId: user.storeId },
    });

    if (!request) {
      throw notFound("STAFF_REQUEST_NOT_FOUND", "Access request was not found");
    }

    if (request.status !== StaffRequestStatus.PENDING) {
      throw badRequest(
        "STAFF_REQUEST_NOT_PENDING",
        "Only pending access requests can be approved",
      );
    }

    if (!request.email) {
      throw badRequest(
        "STAFF_REQUEST_EMAIL_REQUIRED",
        "An email address is required before a staff account can be activated",
      );
    }

    const existing = await this.prisma.user.findUnique({
      where: { email: request.email },
      select: { id: true },
    });

    if (existing) {
      throw conflict("USER_EMAIL_EXISTS", "A user already uses this email");
    }

    const temporaryPassword =
      dto.temporaryPassword ?? `Temp-${randomBytes(6).toString("base64url")}9!`;
    const created = await this.prisma.$transaction(async (transaction) => {
      const staff = await transaction.user.create({
        data: {
          storeId: user.storeId,
          name: request.name,
          email: request.email!,
          phone: request.phone,
          passwordHash: await argon2.hash(temporaryPassword, {
            type: argon2.argon2id,
          }),
          role: dto.role,
          status: UserStatus.ACTIVE,
        },
        select: {
          id: true,
          storeId: true,
          name: true,
          email: true,
          phone: true,
          role: true,
          status: true,
          lastLoginAt: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      await transaction.pendingStaffRequest.update({
        where: { id: request.id },
        data: {
          status: StaffRequestStatus.APPROVED,
          approvedById: user.id,
          approvedUserId: staff.id,
          decidedAt: new Date(),
        },
      });

      return staff;
    });

    await this.auditService.record({
      storeId: user.storeId,
      userId: user.id,
      action: "staff_request.approved",
      entityType: "PendingStaffRequest",
      entityId: request.id,
      metadata: { approvedUserId: created.id, role: dto.role },
    });

    return {
      user: created,
      temporaryPassword,
      message:
        "Staff account activated. Share the temporary password securely and ask the user to change it.",
    };
  }

  async rejectStaffRequest(user: AuthenticatedUser, id: string) {
    const result = await this.prisma.pendingStaffRequest.updateMany({
      where: {
        id,
        storeId: user.storeId,
        status: StaffRequestStatus.PENDING,
      },
      data: {
        status: StaffRequestStatus.REJECTED,
        rejectedById: user.id,
        decidedAt: new Date(),
      },
    });

    if (result.count !== 1) {
      throw notFound(
        "STAFF_REQUEST_NOT_FOUND",
        "Pending access request was not found",
      );
    }

    await this.auditService.record({
      storeId: user.storeId,
      userId: user.id,
      action: "staff_request.rejected",
      entityType: "PendingStaffRequest",
      entityId: id,
    });

    return { success: true };
  }

  private async resolveJoinCode(code: string) {
    const normalized = code.trim().toUpperCase();
    const store = await this.prisma.store.findFirst({
      where: { storeCode: normalized, isActive: true },
      select: { id: true },
    });

    if (store) return { storeId: store.id, inviteCodeId: null, maxUses: 0 };

    const invite = await this.prisma.storeInviteCode.findUnique({
      where: { codeHash: this.hashCode(normalized) },
      select: {
        id: true,
        storeId: true,
        expiresAt: true,
        revokedAt: true,
        maxUses: true,
        useCount: true,
        store: { select: { isActive: true } },
      },
    });

    if (
      !invite ||
      !invite.store.isActive ||
      invite.revokedAt ||
      invite.expiresAt <= new Date() ||
      invite.useCount >= invite.maxUses
    ) {
      throw new ForbiddenException(
        "Join code is invalid, expired, revoked, or fully used",
      );
    }

    return {
      storeId: invite.storeId,
      inviteCodeId: invite.id,
      maxUses: invite.maxUses,
    };
  }

  private generateInviteCode(): string {
    return `INV-${randomBytes(4).toString("hex").toUpperCase()}-${randomBytes(2)
      .toString("hex")
      .toUpperCase()}`;
  }

  private hashCode(code: string): string {
    return createHash("sha256").update(code.trim().toUpperCase()).digest("hex");
  }
}
