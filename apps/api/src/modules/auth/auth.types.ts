import { Role, UserStatus } from "../../generated/prisma/enums";
import type { Permission } from "../../common/permissions/permissions";

export type AuthenticatedUser = {
  id: string;
  storeId: string;
  name: string;
  email: string;
  phone?: string | null;
  role: Role;
  permissions: Permission[];
  status: UserStatus;
  store?: {
    id: string;
    name: string;
    storeCode?: string | null;
    businessType: string;
    isActive: boolean;
    requireTrustedDevices?: boolean;
    maxActiveDevices?: number;
  };
  deviceSessionId?: string | null;
};

export type AccessTokenPayload = {
  sub: string;
  storeId: string;
  email: string;
  role: Role;
  type: "access";
  deviceSessionId?: string;
};

export type RefreshTokenPayload = {
  sub: string;
  storeId: string;
  type: "refresh";
  jti: string;
  familyId: string;
  deviceSessionId?: string;
};
