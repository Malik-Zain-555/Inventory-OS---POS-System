import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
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
import type { AuthenticatedUser } from "../auth/auth.types";
import { CreateUserDto } from "./dto/create-user.dto";
import { UpdateUserDto } from "./dto/update-user.dto";
import { UserQueryDto } from "./dto/user-query.dto";
import { UsersService } from "./users.service";

@Controller("users")
@UseGuards(JwtAuthGuard, RolesGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @Permissions("users.manage")
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: UserQueryDto,
  ) {
    return this.usersService.listForStore(user.storeId, query);
  }

  @Post()
  @Permissions("users.manage")
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateUserDto,
  ) {
    return this.usersService.createForStore(user.storeId, dto, user);
  }

  @Get(":id")
  @Permissions("users.manage")
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.usersService.findOneForStore(user.storeId, id);
  }

  @Patch(":id")
  @Permissions("users.manage")
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
  ) {
    return this.usersService.updateForStore(user.storeId, id, user, dto);
  }

  @Delete(":id")
  @Permissions("users.manage")
  disable(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.usersService.disableForStore(user.storeId, id, user);
  }

  @Post(":id/reset-password")
  @Permissions("users.manage")
  resetPassword(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.usersService.resetPasswordPlaceholder(user.storeId, id);
  }
}
