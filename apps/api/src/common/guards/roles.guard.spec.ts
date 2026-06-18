import type { ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";

import { Role, UserStatus } from "../../generated/prisma/enums";
import { RolesGuard } from "./roles.guard";

describe("RolesGuard", () => {
  const createContext = (role?: Role) =>
    ({
      getHandler: jest.fn(),
      getClass: jest.fn(),
      switchToHttp: () => ({
        getRequest: () => ({
          user: role
            ? {
                id: "user-id",
                storeId: "store-id",
                name: "User",
                email: "user@example.com",
                role,
                status: UserStatus.ACTIVE,
              }
            : undefined,
        }),
      }),
    }) as unknown as ExecutionContext;

  it("allows routes without role metadata", () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(undefined),
    } as unknown as Reflector;
    const guard = new RolesGuard(reflector);

    expect(guard.canActivate(createContext())).toBe(true);
  });

  it("allows a matching role", () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue([Role.ADMIN]),
    } as unknown as Reflector;
    const guard = new RolesGuard(reflector);

    expect(guard.canActivate(createContext(Role.ADMIN))).toBe(true);
  });

  it("rejects a non-matching role", () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue([Role.ADMIN]),
    } as unknown as Reflector;
    const guard = new RolesGuard(reflector);

    expect(guard.canActivate(createContext(Role.CASHIER))).toBe(false);
  });
});
