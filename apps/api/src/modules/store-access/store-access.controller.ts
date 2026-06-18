import {
  Body,
  Controller,
  DefaultValuePipe,
  Get,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";

import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { StaffRequestStatus } from "../../generated/prisma/enums";
import type { AuthenticatedUser } from "../auth/auth.types";
import { ApproveStaffRequestDto } from "./dto/approve-staff-request.dto";
import { CreateInviteDto } from "./dto/create-invite.dto";
import { CreateStaffRequestDto } from "./dto/create-staff-request.dto";
import { StoreAccessService } from "./store-access.service";

@Controller()
export class StoreAccessController {
  constructor(private readonly storeAccessService: StoreAccessService) {}

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Permissions("store.invites.manage")
  @Get("store/profile")
  profile(@CurrentUser() user: AuthenticatedUser) {
    return this.storeAccessService.profile(user);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Permissions("store.invites.manage")
  @Get("store/invites")
  listInvites(@CurrentUser() user: AuthenticatedUser) {
    return this.storeAccessService.listInvites(user.storeId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Permissions("store.invites.manage")
  @Post("store/invites")
  createInvite(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateInviteDto,
  ) {
    return this.storeAccessService.createInvite(user, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Permissions("store.invites.manage")
  @Post("store/invites/:id/revoke")
  revokeInvite(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.storeAccessService.revokeInvite(user, id);
  }

  @Post("store/join-requests")
  createStaffRequest(@Body() dto: CreateStaffRequestDto) {
    return this.storeAccessService.createStaffRequest(dto);
  }

  @Get("store/join-requests/:id")
  requestStatus(@Param("id", ParseUUIDPipe) id: string) {
    return this.storeAccessService.requestStatus(id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Permissions("users.manage")
  @Get("staff-requests")
  listStaffRequests(
    @CurrentUser() user: AuthenticatedUser,
    @Query(
      "status",
      new DefaultValuePipe(undefined),
      new ParseEnumPipe(StaffRequestStatus, { optional: true }),
    )
    status?: StaffRequestStatus,
  ) {
    return this.storeAccessService.listStaffRequests(user.storeId, status);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Permissions("users.manage")
  @Post("staff-requests/:id/approve")
  approveStaffRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: ApproveStaffRequestDto,
  ) {
    return this.storeAccessService.approveStaffRequest(user, id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Permissions("users.manage")
  @Post("staff-requests/:id/reject")
  rejectStaffRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.storeAccessService.rejectStaffRequest(user, id);
  }
}
