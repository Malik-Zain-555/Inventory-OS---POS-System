import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";

import { Role } from "../../generated/prisma/enums";
import type { AuthenticatedUser } from "../../modules/auth/auth.types";
import { PERMISSIONS_KEY } from "../decorators/permissions.decorator";
import { ROLES_KEY } from "../decorators/roles.decorator";
import {
  isPermission,
  permissionsForRole,
  type Permission,
} from "../permissions/permissions";

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredPermissions = this.reflector.getAllAndOverride<Permission[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    const requiredRoles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredRoles?.length && !requiredPermissions?.length) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{
      user?: AuthenticatedUser;
    }>();

    if (!request.user) return false;

    const permissions = requiredPermissions?.filter(isPermission) ?? [];

    if (permissions.length) {
      const userPermissions =
        request.user.permissions ?? permissionsForRole(request.user.role);
      return permissions.every((permission) =>
        userPermissions.includes(permission),
      );
    }

    return Boolean(requiredRoles?.includes(request.user.role));
  }
}
