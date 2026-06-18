import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { ConflictException, UnauthorizedException } from "@nestjs/common";
import * as argon2 from "argon2";

import { PrismaService } from "../../database/prisma.service";
import { DeviceType, Role, UserStatus } from "../../generated/prisma/enums";
import { UsersService } from "../users/users.service";
import { AuthService } from "./auth.service";

const user = {
  id: "11111111-1111-4111-8111-111111111111",
  storeId: "22222222-2222-4222-8222-222222222222",
  name: "Admin User",
  email: "admin@example.com",
  phone: null,
  passwordHash: "hash",
  role: Role.ADMIN,
  permissionOverrides: null,
  status: UserStatus.ACTIVE,
  lastLoginAt: null,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  store: {
    id: "22222222-2222-4222-8222-222222222222",
    name: "Demo Store",
    storeCode: "STORE-TEST",
    businessType: "Retail",
    isActive: true,
    requireTrustedDevices: false,
    maxActiveDevices: 5,
  },
};

const deviceSession = {
  id: "33333333-3333-4333-8333-333333333333",
  userId: user.id,
  storeId: user.storeId,
  deviceName: "Test device",
  deviceType: DeviceType.UNKNOWN,
  isTrusted: true,
  revokedAt: null,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  lastSeenAt: new Date("2026-01-01T00:00:00.000Z"),
};

describe("AuthService", () => {
  const jwtService = {
    signAsync: jest.fn(async (payload: { type: string }) =>
      payload.type === "refresh" ? "refresh.token.value" : "access-token",
    ),
    verifyAsync: jest.fn(),
  } as unknown as JwtService;
  const configService = {
    getOrThrow: jest.fn((key: string) => {
      const values: Record<string, string | number> = {
        JWT_ACCESS_SECRET: "a".repeat(32),
        JWT_REFRESH_SECRET: "b".repeat(32),
        JWT_ACCESS_TTL_SECONDS: 900,
        JWT_REFRESH_TTL_SECONDS: 2_592_000,
      };

      return values[key];
    }),
  } as unknown as ConfigService;

  function createSubject(overrides: Record<string, unknown> = {}) {
    const transaction = {
      store: {
        create: jest.fn().mockResolvedValue({
          id: user.storeId,
          name: "Demo Store",
          slug: "demo-store",
          storeCode: "STORE-TEST",
          businessType: "Retail",
          isActive: true,
          requireTrustedDevices: false,
          maxActiveDevices: 5,
        }),
        update: jest.fn().mockResolvedValue({
          id: user.storeId,
          ownerId: user.id,
        }),
      },
      user: {
        create: jest.fn().mockResolvedValue(user),
      },
    };
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue(null),
        update: jest.fn().mockResolvedValue(user),
      },
      refreshToken: {
        create: jest.fn().mockResolvedValue({}),
        findUnique: jest.fn(),
        updateMany: jest.fn(),
      },
      deviceSession: {
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockResolvedValue(deviceSession),
        updateMany: jest.fn(),
      },
      $transaction: jest.fn(async (callback: (tx: unknown) => unknown) =>
        callback(transaction),
      ),
      ...overrides,
    } as unknown as PrismaService;
    const usersService = new UsersService(prisma);
    const service = new AuthService(
      prisma,
      usersService,
      jwtService,
      configService,
    );

    return {
      service,
      prisma: prisma as unknown as {
        user: {
          findUnique: jest.Mock;
          update: jest.Mock;
        };
        refreshToken: {
          create: jest.Mock;
        };
      },
      transaction,
    };
  }

  it("creates the first store user as an admin with a hashed password", async () => {
    const { service, transaction, prisma } = createSubject();

    const result = await service.signup({
      storeName: "Demo Store",
      name: "Admin User",
      email: " ADMIN@EXAMPLE.COM ",
      password: "StrongPassword123!",
    });

    const createCall = transaction.user.create.mock.calls[0][0];
    expect(createCall.data.email).toBe("admin@example.com");
    expect(createCall.data.role).toBe(Role.ADMIN);
    expect(createCall.data.passwordHash).not.toBe("StrongPassword123!");
    expect(transaction.store.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        businessType: "Retail",
      }),
    });
    expect(transaction.store.update).toHaveBeenCalledWith({
      where: { id: user.storeId },
      data: {
        ownerId: user.id,
        inviteQrCode: "inventory-os://join?code=STORE-TEST",
      },
    });
    await expect(
      argon2.verify(createCall.data.passwordHash, "StrongPassword123!"),
    ).resolves.toBe(true);
    expect(prisma.refreshToken.create).toHaveBeenCalledTimes(1);
    expect(result.user).not.toHaveProperty("passwordHash");
    expect(result.user.permissions).toContain("users.manage");
    expect(result.user.deviceSessionId).toBe(deviceSession.id);
    expect(result.tokens.accessToken).toBe("access-token");
  });

  it("rejects signup when the email already exists", async () => {
    const { service, prisma } = createSubject();
    prisma.user.findUnique.mockResolvedValue({ id: user.id });

    await expect(
      service.signup({
        storeName: "Demo Store",
        name: "Admin User",
        email: user.email,
        password: "StrongPassword123!",
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it("logs in an active user and never returns the password hash", async () => {
    const passwordHash = await argon2.hash("StrongPassword123!");
    const { service, prisma } = createSubject();
    prisma.user.findUnique.mockResolvedValue({ ...user, passwordHash });

    const result = await service.login({
      email: "ADMIN@EXAMPLE.COM",
      password: "StrongPassword123!",
    });

    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: user.id },
      data: { lastLoginAt: expect.any(Date) },
    });
    expect(result.user).not.toHaveProperty("passwordHash");
    expect(result.user.deviceSessionId).toBe(deviceSession.id);
    expect(result.tokens.refreshToken).toBe("refresh.token.value");
  });

  it("uses one error for an unknown email or wrong password", async () => {
    const { service } = createSubject();

    await expect(
      service.login({
        email: "missing@example.com",
        password: "wrong-password",
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
