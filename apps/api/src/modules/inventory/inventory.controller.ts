import { Body, Controller, Get, Post, Query, UseGuards } from "@nestjs/common";

import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import type { AuthenticatedUser } from "../auth/auth.types";
import { MovementQueryDto } from "./dto/movement-query.dto";
import { StockAdjustmentDto } from "./dto/stock-adjustment.dto";
import { InventoryService } from "./inventory.service";

@Controller("inventory")
@UseGuards(JwtAuthGuard, RolesGuard)
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Post("adjustments")
  @Permissions("inventory.update")
  adjust(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: StockAdjustmentDto,
  ) {
    return this.inventoryService.adjustStock(user.storeId, user.id, dto);
  }

  @Get("movements")
  @Permissions("inventory.update")
  movements(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: MovementQueryDto,
  ) {
    return this.inventoryService.movements(user.storeId, query);
  }
}
