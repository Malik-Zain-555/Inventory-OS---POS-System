import {
  Body,
  Controller,
  Get,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";

import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { DevicePairingStatus } from "../../generated/prisma/enums";
import type { AuthenticatedUser } from "../auth/auth.types";
import { ApproveDevicePairingDto } from "./dto/approve-device-pairing.dto";
import { CreateDevicePairingDto } from "./dto/create-device-pairing.dto";
import { UpdateDeviceSessionDto } from "./dto/update-device-session.dto";
import { DevicesService } from "./devices.service";

@Controller()
export class DevicesController {
  constructor(private readonly devicesService: DevicesService) {}

  @Post("device-pairings")
  createPairing(@Body() dto: CreateDevicePairingDto) {
    return this.devicesService.createPairing(dto);
  }

  @Get("device-pairings/:code")
  pollPairing(@Param("code") code: string) {
    return this.devicesService.pollPairing(code);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Permissions("devices.manage")
  @Get("devices")
  listDevices(
    @CurrentUser() user: AuthenticatedUser,
    @Query("userId") userId?: string,
  ) {
    return this.devicesService.listDevices(user.storeId, userId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Permissions("devices.manage")
  @Patch("devices/:id")
  updateDevice(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateDeviceSessionDto,
  ) {
    return this.devicesService.updateDevice(user, id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Permissions("devices.manage")
  @Post("devices/:id/revoke")
  revokeDevice(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.devicesService.revokeDevice(user, id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Permissions("devices.manage")
  @Get("devices/pairing-requests")
  listPairingRequests(
    @CurrentUser() user: AuthenticatedUser,
    @Query("status", new ParseEnumPipe(DevicePairingStatus, { optional: true }))
    status?: DevicePairingStatus,
  ) {
    return this.devicesService.listPairingRequests(user.storeId, status);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Permissions("devices.manage")
  @Post("devices/pairing-requests/:id/approve")
  approvePairing(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: ApproveDevicePairingDto,
  ) {
    return this.devicesService.approvePairing(user, id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Permissions("devices.manage")
  @Post("devices/pairing-requests/:id/reject")
  rejectPairing(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.devicesService.rejectPairing(user, id);
  }
}
