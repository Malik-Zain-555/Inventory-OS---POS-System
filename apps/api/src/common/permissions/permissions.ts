import { Role } from "../../generated/prisma/enums";

export const PERMISSIONS = [
  "inventory.view",
  "inventory.create",
  "inventory.update",
  "inventory.delete",
  "product.costPrice.view",
  "pos.sell",
  "pos.discount",
  "pos.refund",
  "customers.view",
  "customers.create",
  "customers.update",
  "reports.view",
  "reports.profit.view",
  "users.manage",
  "settings.manage",
  "receipts.print",
  "receipts.export",
  "expiry.dismiss",
  "devices.manage",
  "audit.view",
  "store.invites.manage",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const allPermissions = new Set<Permission>(PERMISSIONS);

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  [Role.ADMIN]: [...PERMISSIONS],
  [Role.MANAGER]: [
    "inventory.view",
    "inventory.create",
    "inventory.update",
    "product.costPrice.view",
    "pos.sell",
    "pos.discount",
    "customers.view",
    "customers.create",
    "customers.update",
    "reports.view",
    "reports.profit.view",
    "receipts.print",
    "receipts.export",
    "expiry.dismiss",
  ],
  [Role.CASHIER]: [
    "inventory.view",
    "pos.sell",
    "customers.view",
    "customers.create",
    "receipts.print",
  ],
};

export type PermissionOverrides = {
  grant?: string[];
  revoke?: string[];
};

export function permissionsForRole(
  role: Role,
  overrides?: PermissionOverrides | null,
): Permission[] {
  const permissions = new Set<Permission>(ROLE_PERMISSIONS[role] ?? []);

  for (const permission of overrides?.grant ?? []) {
    if (isPermission(permission)) permissions.add(permission);
  }

  for (const permission of overrides?.revoke ?? []) {
    if (isPermission(permission)) permissions.delete(permission);
  }

  return [...permissions].sort();
}

export function isPermission(value: unknown): value is Permission {
  return typeof value === "string" && allPermissions.has(value as Permission);
}

export function sanitizePermissionOverrides(
  value: unknown,
): PermissionOverrides | null {
  if (!value || typeof value !== "object") return null;
  const input = value as PermissionOverrides;
  const grant = Array.isArray(input.grant)
    ? input.grant.filter(isPermission)
    : [];
  const revoke = Array.isArray(input.revoke)
    ? input.revoke.filter(isPermission)
    : [];

  return {
    ...(grant.length ? { grant: [...new Set(grant)] } : {}),
    ...(revoke.length ? { revoke: [...new Set(revoke)] } : {}),
  };
}

export function hasPermission(
  user: { permissions?: readonly string[] },
  permission: Permission,
): boolean {
  return Boolean(user.permissions?.includes(permission));
}
