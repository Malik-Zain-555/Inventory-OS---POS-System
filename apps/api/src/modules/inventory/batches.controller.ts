import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from "@nestjs/common";

import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { hasPermission } from "../../common/permissions/permissions";
import {
  presentBatch,
  presentProduct,
} from "../../common/presenters/inventory.presenter";
import type { ProductBatch, Supplier } from "../../generated/prisma/client";
import type { AuthenticatedUser } from "../auth/auth.types";
import { ReceiveBatchDto } from "./dto/receive-batch.dto";
import { UpdateBatchDto } from "./dto/update-batch.dto";
import { InventoryService } from "./inventory.service";

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
@Permissions("inventory.view")
export class BatchesController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get("products/:productId/batches")
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Param("productId", ParseUUIDPipe) productId: string,
  ) {
    const batches = await this.inventoryService.listBatches(
      user.storeId,
      productId,
    );
    const access = this.inventoryAccess(user);
    return batches.map((batch: ProductBatch & { supplier: Supplier | null }) =>
      presentBatch(batch, access),
    );
  }

  @Post("products/:productId/batches")
  @Permissions("inventory.update")
  async receive(
    @CurrentUser() user: AuthenticatedUser,
    @Param("productId", ParseUUIDPipe) productId: string,
    @Body() dto: ReceiveBatchDto,
  ) {
    const result = await this.inventoryService.receiveBatch(
      user.storeId,
      user.id,
      productId,
      dto,
    );

    return {
      ...result,
      batch: {
        ...presentBatch(result.batch, this.inventoryAccess(user)),
        product: presentProduct(result.batch.product, this.inventoryAccess(user)),
      },
    };
  }

  @Get("batches/:id")
  async findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    const batch = await this.inventoryService.findBatch(user.storeId, id);
    const access = this.inventoryAccess(user);
    return {
      ...presentBatch(batch, access),
      product: presentProduct(batch.product, access),
    };
  }

  @Patch("batches/:id")
  @Permissions("inventory.update")
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateBatchDto,
  ) {
    const batch = await this.inventoryService.updateBatch(
      user.storeId,
      id,
      dto,
    );
    const access = this.inventoryAccess(user);
    return {
      ...presentBatch(batch, access),
      product: presentProduct(batch.product, access),
    };
  }

  @Delete("batches/:id")
  @Permissions("inventory.delete")
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.inventoryService.removeBatch(user.storeId, id);
  }

  @Post("batches/:id/expiry-alert/dismiss")
  @Permissions("expiry.dismiss")
  dismissExpiryAlert(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.inventoryService.dismissExpiryAlert(user.storeId, user.id, id);
  }

  private inventoryAccess(user: AuthenticatedUser) {
    return {
      canViewCostPrice: hasPermission(user, "product.costPrice.view"),
    };
  }
}
