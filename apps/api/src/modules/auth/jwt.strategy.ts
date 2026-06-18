import { Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";

import { UserStatus } from "../../generated/prisma/enums";
import { UsersService } from "../users/users.service";
import type { AccessTokenPayload, AuthenticatedUser } from "./auth.types";

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly usersService: UsersService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow<string>("JWT_ACCESS_SECRET"),
    });
  }

  async validate(payload: AccessTokenPayload): Promise<AuthenticatedUser> {
    if (payload.type !== "access") {
      throw new UnauthorizedException("Invalid access token");
    }

    const user = await this.usersService.findById(payload.sub);

    if (
      !user ||
      user.status !== UserStatus.ACTIVE ||
      user.storeId !== payload.storeId ||
      user.store?.isActive !== true
    ) {
      throw new UnauthorizedException("User is unavailable");
    }

    if (payload.deviceSessionId) {
      const deviceSession = await this.usersService.findActiveDeviceSession({
        id: payload.deviceSessionId,
        userId: user.id,
        storeId: user.storeId,
      });

      if (
        !deviceSession ||
        (user.store.requireTrustedDevices && !deviceSession.isTrusted)
      ) {
        throw new UnauthorizedException("Device access has been revoked");
      }
    }

    return {
      ...this.usersService.toSafeUser(user),
      deviceSessionId: payload.deviceSessionId ?? null,
    };
  }
}
