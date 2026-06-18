import { Injectable } from "@nestjs/common";
import { createHash, randomBytes } from "node:crypto";

import { badRequest, notFound } from "../../common/errors/api-exception";
import { PrismaService } from "../../database/prisma.service";
import {
  DevicePairingStatus,
  DeviceType,
  UserStatus,
} from "../../generated/prisma/enums";
import { AuditService } from "../audit/audit.service";
import { AuthService } from "../auth/auth.service";
import type { AuthenticatedUser } from "../auth/auth.types";
import { ApproveDevicePairingDto } from "./dto/approve-device-pairing.dto";
import { CreateDevicePairingDto } from "./dto/create-device-pairing.dto";
import { UpdateDeviceSessionDto } from "./dto/update-device-session.dto";

@Injectable()
export class DevicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly authService: AuthService,
  ) {}

  listDevices(storeId: string, userId?: string) {
    return this.prisma.deviceSession.findMany({
      where: { storeId, ...(userId ? { userId } : {}) },
      orderBy: { lastSeenAt: "desc" },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            status: true,
          },
        },
      },
    });
  }

  async updateDevice(
    user: AuthenticatedUser,
    id: string,
    dto: UpdateDeviceSessionDto,
  ) {
    const device = await this.prisma.deviceSession.findFirst({
      where: { id, storeId: user.storeId },
    });

    if (!device) throw notFound("DEVICE_NOT_FOUND", "Device was not found");

    const updated = await this.prisma.deviceSession.update({
      where: { id },
      data: {
        ...(dto.isTrusted !== undefined ? { isTrusted: dto.isTrusted } : {}),
      },
      include: {
        user: {
          select: { id: true, name: true, email: true, role: true },
        },
      },
    });

    await this.auditService.record({
      storeId: user.storeId,
      userId: user.id,
      action: "device.updated",
      entityType: "DeviceSession",
      entityId: id,
      metadata: { isTrusted: updated.isTrusted },
    });

    return updated;
  }

  async revokeDevice(user: AuthenticatedUser, id: string) {
    const device = await this.prisma.deviceSession.findFirst({
      where: { id, storeId: user.storeId },
      select: { id: true, userId: true },
    });

    if (!device) throw notFound("DEVICE_NOT_FOUND", "Device was not found");

    await this.prisma.$transaction([
      this.prisma.deviceSession.update({
        where: { id },
        data: { revokedAt: new Date() },
      }),
      this.prisma.refreshToken.updateMany({
        where: { deviceSessionId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await this.auditService.record({
      storeId: user.storeId,
      userId: user.id,
      action: "device.revoked",
      entityType: "DeviceSession",
      entityId: id,
      metadata: { userId: device.userId },
    });

    return { success: true };
  }

  async createPairing(dto: CreateDevicePairingDto) {
    const code = this.generatePairingCode();
    const request = await this.prisma.devicePairingRequest.create({
      data: {
        codeHash: this.hashCode(code),
        codePrefix: code.slice(0, 6),
        deviceName: dto.deviceName.trim(),
        deviceType: dto.deviceType ?? DeviceType.UNKNOWN,
        requestedEmail: dto.requestedEmail?.trim().toLowerCase() || null,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      },
      select: {
        id: true,
        codePrefix: true,
        status: true,
        expiresAt: true,
      },
    });

    return {
      ...request,
      code,
      message:
        "Show this code to an admin. Store data remains locked until the device is approved.",
    };
  }

  async pollPairing(code: string) {
    const request = await this.prisma.devicePairingRequest.findUnique({
      where: { codeHash: this.hashCode(code) },
    });

    if (!request) {
      throw notFound("PAIRING_NOT_FOUND", "Pairing request was not found");
    }

    if (
      request.status === DevicePairingStatus.PENDING &&
      request.expiresAt <= new Date()
    ) {
      await this.prisma.devicePairingRequest.update({
        where: { id: request.id },
        data: { status: DevicePairingStatus.EXPIRED },
      });
      return { status: DevicePairingStatus.EXPIRED };
    }

    if (request.status !== DevicePairingStatus.APPROVED) {
      return { status: request.status };
    }

    if (!request.approvedUserId) {
      throw badRequest(
        "PAIRING_APPROVAL_INCOMPLETE",
        "Approved pairing request is missing an assigned user",
      );
    }

    if (request.deviceSessionId) {
      return {
        status: DevicePairingStatus.APPROVED,
        claimed: true,
      };
    }

    const session = await this.authService.issueSessionForUser({
      userId: request.approvedUserId,
      deviceName: request.deviceName,
      deviceType: request.deviceType,
      isTrusted: true,
    });

    await this.prisma.devicePairingRequest.update({
      where: { id: request.id },
      data: {
        deviceSessionId: session.user.deviceSessionId,
      },
    });

    return {
      status: DevicePairingStatus.APPROVED,
      session,
    };
  }

  listPairingRequests(storeId: string, status?: DevicePairingStatus) {
    return this.prisma.devicePairingRequest.findMany({
      where: { storeId, ...(status ? { status } : {}) },
      orderBy: { createdAt: "desc" },
      include: {
        approvedUser: {
          select: { id: true, name: true, email: true, role: true },
        },
      },
    });
  }

  async approvePairing(
    user: AuthenticatedUser,
    id: string,
    dto: ApproveDevicePairingDto,
  ) {
    const pairing = await this.prisma.devicePairingRequest.findFirst({
      where: { id, status: DevicePairingStatus.PENDING },
    });

    if (!pairing) {
      throw notFound("PAIRING_NOT_FOUND", "Pending pairing request was not found");
    }

    if (pairing.expiresAt <= new Date()) {
      await this.prisma.devicePairingRequest.update({
        where: { id },
        data: { status: DevicePairingStatus.EXPIRED },
      });
      throw badRequest("PAIRING_EXPIRED", "Pairing code has expired");
    }

    const targetUser = await this.prisma.user.findFirst({
      where: {
        id: dto.userId,
        storeId: user.storeId,
        status: UserStatus.ACTIVE,
      },
      select: { id: true },
    });

    if (!targetUser) {
      throw notFound("USER_NOT_FOUND", "Assigned user was not found");
    }

    const approved = await this.prisma.devicePairingRequest.update({
      where: { id },
      data: {
        status: DevicePairingStatus.APPROVED,
        storeId: user.storeId,
        approvedById: user.id,
        approvedUserId: dto.userId,
        decidedAt: new Date(),
      },
    });

    await this.auditService.record({
      storeId: user.storeId,
      userId: user.id,
      action: "device_pairing.approved",
      entityType: "DevicePairingRequest",
      entityId: id,
      metadata: {
        approvedUserId: dto.userId,
        isTrusted: dto.isTrusted ?? true,
      },
    });

    return approved;
  }

  async rejectPairing(user: AuthenticatedUser, id: string) {
    const result = await this.prisma.devicePairingRequest.updateMany({
      where: { id, status: DevicePairingStatus.PENDING },
      data: {
        status: DevicePairingStatus.REJECTED,
        storeId: user.storeId,
        approvedById: user.id,
        decidedAt: new Date(),
      },
    });

    if (result.count !== 1) {
      throw notFound("PAIRING_NOT_FOUND", "Pending pairing request was not found");
    }

    await this.auditService.record({
      storeId: user.storeId,
      userId: user.id,
      action: "device_pairing.rejected",
      entityType: "DevicePairingRequest",
      entityId: id,
    });

    return { success: true };
  }

  private generatePairingCode(): string {
    return `${randomBytes(3).toString("hex").toUpperCase()}-${randomBytes(3)
      .toString("hex")
      .toUpperCase()}`;
  }

  private hashCode(code: string): string {
    return createHash("sha256").update(code.trim().toUpperCase()).digest("hex");
  }
}
