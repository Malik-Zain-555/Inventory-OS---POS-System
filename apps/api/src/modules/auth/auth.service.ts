import {
  ConflictException,
  Injectable,
  Optional,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import * as argon2 from "argon2";
import { createHash, randomBytes, randomUUID } from "node:crypto";

import { PrismaService } from "../../database/prisma.service";
import { DeviceType, Role, UserStatus } from "../../generated/prisma/enums";
import { AuditService } from "../audit/audit.service";
import { UsersService } from "../users/users.service";
import type {
  AccessTokenPayload,
  RefreshTokenPayload,
} from "./auth.types";
import { LoginDto } from "./dto/login.dto";
import { SignupDto } from "./dto/signup.dto";

type TokenPair = {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresIn: number;
  refreshTokenExpiresIn: number;
};

type TokenRecord = {
  id: string;
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
  deviceSessionId?: string | null;
};

type TokenUser = {
  id: string;
  storeId: string;
  email: string;
  role: Role;
  deviceSessionId?: string | null;
};

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @Optional() private readonly auditService?: AuditService,
  ) {}

  async signup(dto: SignupDto) {
    const email = this.normalizeEmail(dto.email);
    const existingUser = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existingUser) {
      throw new ConflictException("An account already uses this email");
    }

    const passwordHash = await argon2.hash(dto.password, {
      type: argon2.argon2id,
    });

    try {
      const user = await this.prisma.$transaction(async (transaction) => {
        const store = await transaction.store.create({
          data: {
            name: dto.storeName.trim(),
            slug: this.createStoreSlug(dto.storeName),
            storeCode: this.createStoreCode(),
            inviteQrCode: null,
            businessType: dto.businessType?.trim() || "Retail",
            appSettings: {
              create: {},
            },
          },
        });

        const owner = await transaction.user.create({
          data: {
            storeId: store.id,
            name: dto.name.trim(),
            email,
            phone: dto.phone?.trim() || null,
            passwordHash,
            role: Role.ADMIN,
          },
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

        await transaction.store.update({
          where: { id: store.id },
          data: {
            ownerId: owner.id,
            inviteQrCode: `inventory-os://join?code=${store.storeCode}`,
          },
        });

        return owner;
      });

      const deviceSession = await this.createDeviceSession(user, {
        deviceName: "Signup device",
        deviceType: DeviceType.UNKNOWN,
        isTrusted: true,
      });
      const safeUser = {
        ...this.usersService.toSafeUser(user),
        deviceSessionId: deviceSession.id,
      };
      const tokens = await this.issueTokenPair({
        ...user,
        deviceSessionId: deviceSession.id,
      });

      await this.auditService?.record({
        storeId: user.storeId,
        userId: user.id,
        action: "store.signup",
        entityType: "Store",
        entityId: user.storeId,
      });

      return {
        user: safeUser,
        tokens,
      };
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException("An account already uses this email");
      }

      throw error;
    }
  }

  async login(dto: LoginDto) {
    const email = this.normalizeEmail(dto.email);
    const user = await this.prisma.user.findUnique({
      where: { email },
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

    if (
      !user ||
      user.status !== UserStatus.ACTIVE ||
      !user.store.isActive ||
      !(await argon2.verify(user.passwordHash, dto.password))
    ) {
      throw new UnauthorizedException("Invalid email or password");
    }

    if (user.store.requireTrustedDevices && user.role !== Role.ADMIN) {
      throw new UnauthorizedException(
        "This store requires admin approval for new devices. Use device pairing.",
      );
    }

    const deviceSession = await this.createDeviceSession(user, {
      deviceName: dto.deviceName,
      deviceType: dto.deviceType,
      isTrusted: user.role === Role.ADMIN || !user.store.requireTrustedDevices,
    });

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const safeUser = {
      ...this.usersService.toSafeUser(user),
      deviceSessionId: deviceSession.id,
    };
    const tokens = await this.issueTokenPair({
      ...user,
      deviceSessionId: deviceSession.id,
    });

    await this.auditService?.record({
      storeId: user.storeId,
      userId: user.id,
      action: "auth.login",
      entityType: "User",
      entityId: user.id,
      metadata: {
        deviceSessionId: deviceSession.id,
        deviceType: deviceSession.deviceType,
      },
    });

    return {
      user: safeUser,
      tokens,
    };
  }

  async refresh(refreshToken: string) {
    const payload = await this.verifyRefreshToken(refreshToken);
    const storedToken = await this.prisma.refreshToken.findUnique({
      where: { id: payload.jti },
      include: {
        user: {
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
        },
        deviceSession: true,
      },
    });
    const now = new Date();
    const isInvalid =
      !storedToken ||
      storedToken.revokedAt !== null ||
      storedToken.expiresAt <= now ||
      storedToken.user.status !== UserStatus.ACTIVE ||
      storedToken.user.storeId !== payload.storeId ||
      !storedToken.user.store.isActive ||
      (payload.deviceSessionId &&
        (!storedToken.deviceSession ||
          storedToken.deviceSession.id !== payload.deviceSessionId ||
          storedToken.deviceSession.revokedAt !== null ||
          (storedToken.user.store.requireTrustedDevices &&
            !storedToken.deviceSession.isTrusted))) ||
      !this.matchesToken(refreshToken, storedToken.tokenHash);

    if (isInvalid) {
      if (storedToken) {
        await this.revokeTokenFamily(storedToken.familyId);
      }

      throw new UnauthorizedException("Refresh token is invalid or expired");
    }

    const built = await this.buildTokenPair(
      {
        ...storedToken.user,
        deviceSessionId: storedToken.deviceSessionId,
      },
      storedToken.familyId,
    );

    const rotated = await this.prisma.$transaction(async (transaction) => {
      const result = await transaction.refreshToken.updateMany({
        where: {
          id: storedToken.id,
          revokedAt: null,
        },
        data: {
          revokedAt: now,
          replacedBy: built.record.id,
        },
      });

      if (result.count !== 1) {
        return false;
      }

      await transaction.refreshToken.create({
        data: {
          ...built.record,
          userId: storedToken.userId,
          deviceSessionId: storedToken.deviceSessionId,
        },
      });

      return true;
    });

    if (!rotated) {
      await this.revokeTokenFamily(storedToken.familyId);
      throw new UnauthorizedException("Refresh token has already been used");
    }

    if (storedToken.deviceSessionId) {
      await this.prisma.deviceSession.updateMany({
        where: { id: storedToken.deviceSessionId, revokedAt: null },
        data: { lastSeenAt: new Date() },
      });
    }

    return {
      user: {
        ...this.usersService.toSafeUser(storedToken.user),
        deviceSessionId: storedToken.deviceSessionId,
      },
      tokens: built.tokens,
    };
  }

  async logout(refreshToken: string): Promise<{ success: true }> {
    try {
      const payload = await this.verifyRefreshToken(refreshToken);
      await this.prisma.refreshToken.updateMany({
        where: {
          id: payload.jti,
          tokenHash: this.hashToken(refreshToken),
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });
      await this.auditService?.record({
        storeId: payload.storeId,
        userId: payload.sub,
        action: "auth.logout",
        entityType: "User",
        entityId: payload.sub,
        metadata: { deviceSessionId: payload.deviceSessionId },
      });
    } catch {
      // Logout is idempotent and does not disclose token validity.
    }

    return { success: true };
  }

  async logoutAll(userId: string): Promise<{ success: true }> {
    await this.prisma.refreshToken.updateMany({
      where: {
        userId,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });

    return { success: true };
  }

  async issueTokenPair(
    user: TokenUser,
    familyId = randomUUID(),
  ): Promise<TokenPair> {
    const built = await this.buildTokenPair(user, familyId);

    await this.prisma.refreshToken.create({
      data: {
        ...built.record,
        userId: user.id,
        deviceSessionId: built.record.deviceSessionId ?? undefined,
      },
    });

    return built.tokens;
  }

  private async buildTokenPair(
    user: TokenUser,
    familyId: string,
  ): Promise<{ tokens: TokenPair; record: TokenRecord }> {
    const accessTokenExpiresIn = this.configService.getOrThrow<number>(
      "JWT_ACCESS_TTL_SECONDS",
    );
    const refreshTokenExpiresIn = this.configService.getOrThrow<number>(
      "JWT_REFRESH_TTL_SECONDS",
    );
    const tokenId = randomUUID();
    const accessPayload: AccessTokenPayload = {
      sub: user.id,
      storeId: user.storeId,
      email: user.email,
      role: user.role,
      type: "access",
      ...(user.deviceSessionId
        ? { deviceSessionId: user.deviceSessionId }
        : {}),
    };
    const refreshPayload: RefreshTokenPayload = {
      sub: user.id,
      storeId: user.storeId,
      type: "refresh",
      jti: tokenId,
      familyId,
      ...(user.deviceSessionId
        ? { deviceSessionId: user.deviceSessionId }
        : {}),
    };
    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(accessPayload, {
        secret: this.configService.getOrThrow<string>("JWT_ACCESS_SECRET"),
        expiresIn: accessTokenExpiresIn,
      }),
      this.jwtService.signAsync(refreshPayload, {
        secret: this.configService.getOrThrow<string>("JWT_REFRESH_SECRET"),
        expiresIn: refreshTokenExpiresIn,
      }),
    ]);

    return {
      tokens: {
        accessToken,
        refreshToken,
        accessTokenExpiresIn,
        refreshTokenExpiresIn,
      },
      record: {
        id: tokenId,
        familyId,
        tokenHash: this.hashToken(refreshToken),
        expiresAt: new Date(Date.now() + refreshTokenExpiresIn * 1000),
        deviceSessionId: user.deviceSessionId ?? null,
      },
    };
  }

  async issueSessionForUser(input: {
    userId: string;
    deviceName?: string;
    deviceType?: DeviceType;
    isTrusted?: boolean;
  }) {
    const user = await this.prisma.user.findUnique({
      where: { id: input.userId },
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

    if (!user || user.status !== UserStatus.ACTIVE || !user.store.isActive) {
      throw new UnauthorizedException("User is unavailable");
    }

    const deviceSession = await this.createDeviceSession(user, input);
    const tokens = await this.issueTokenPair({
      ...user,
      deviceSessionId: deviceSession.id,
    });

    return {
      user: {
        ...this.usersService.toSafeUser(user),
        deviceSessionId: deviceSession.id,
      },
      tokens,
    };
  }

  private async verifyRefreshToken(
    refreshToken: string,
  ): Promise<RefreshTokenPayload> {
    try {
      const payload = await this.jwtService.verifyAsync<RefreshTokenPayload>(
        refreshToken,
        {
          secret: this.configService.getOrThrow<string>("JWT_REFRESH_SECRET"),
        },
      );

      if (
        payload.type !== "refresh" ||
        !payload.jti ||
        !payload.familyId ||
        !payload.sub
      ) {
        throw new Error("Invalid refresh token payload");
      }

      return payload;
    } catch {
      throw new UnauthorizedException("Refresh token is invalid or expired");
    }
  }

  private async revokeTokenFamily(familyId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: {
        familyId,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
  }

  private normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  private createStoreSlug(storeName: string): string {
    const base = storeName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48);
    const suffix = randomBytes(4).toString("hex");

    return `${base || "store"}-${suffix}`;
  }

  private createStoreCode(): string {
    return `STORE-${randomBytes(3).toString("hex").toUpperCase()}-${randomBytes(2)
      .toString("hex")
      .toUpperCase()}`;
  }

  private async createDeviceSession(
    user: {
      id: string;
      storeId: string;
      role: Role;
      store?: {
        requireTrustedDevices?: boolean;
        maxActiveDevices?: number;
      } | null;
    },
    input: {
      deviceName?: string;
      deviceType?: DeviceType;
      isTrusted?: boolean;
    },
  ) {
    const maxActiveDevices = user.store?.maxActiveDevices ?? 5;
    if (maxActiveDevices > 0) {
      const activeDeviceCount = await this.prisma.deviceSession.count({
        where: {
          userId: user.id,
          storeId: user.storeId,
          revokedAt: null,
        },
      });

      if (activeDeviceCount >= maxActiveDevices) {
        throw new UnauthorizedException(
          "Maximum active devices reached. Ask an admin to revoke an old device.",
        );
      }
    }

    const isTrusted =
      input.isTrusted ??
      (user.role === Role.ADMIN || !user.store?.requireTrustedDevices);

    return this.prisma.deviceSession.create({
      data: {
        userId: user.id,
        storeId: user.storeId,
        deviceName: input.deviceName?.trim() || "Unknown device",
        deviceType: input.deviceType ?? DeviceType.UNKNOWN,
        isTrusted,
      },
    });
  }

  private hashToken(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }

  private matchesToken(token: string, expectedHash: string): boolean {
    return this.hashToken(token) === expectedHash;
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
