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
import { hasPermission } from "../../common/permissions/permissions";
import { presentProduct } from "../../common/presenters/inventory.presenter";
import type { AuthenticatedUser } from "../auth/auth.types";
import { AuditService } from "../audit/audit.service";
import { CreateProductDto } from "./dto/create-product.dto";
import { ExpiryQueryDto } from "./dto/expiry-query.dto";
import { ProductQueryDto } from "./dto/product-query.dto";
import { UpdateProductDto } from "./dto/update-product.dto";
import { ProductsService } from "./products.service";

@Controller("products")
@UseGuards(JwtAuthGuard, RolesGuard)
@Permissions("inventory.view")
export class ProductsController {
  constructor(
    private readonly productsService: ProductsService,
    private readonly auditService: AuditService,
  ) {}

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ProductQueryDto,
  ) {
    const result = await this.productsService.list(user.storeId, query);
    const access = this.inventoryAccess(user);

    return {
      ...result,
      items: result.items.map((product) => presentProduct(product, access)),
    };
  }

  @Get("low-stock")
  async lowStock(@CurrentUser() user: AuthenticatedUser) {
    const products = await this.productsService.lowStock(user.storeId);
    return products.map((product) =>
      presentProduct(product, this.inventoryAccess(user)),
    );
  }

  @Get("expiring")
  async expiring(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ExpiryQueryDto,
  ) {
    const batches = await this.productsService.expiring(user.storeId, query);
    const access = this.inventoryAccess(user);

    return batches.map((batch) => ({
      ...batch,
      product: presentProduct(batch.product, access),
      ...(!access.canViewCostPrice ? { purchasePrice: undefined } : {}),
    }));
  }

  @Get("barcode/:barcode")
  async findByBarcode(
    @CurrentUser() user: AuthenticatedUser,
    @Param("barcode") barcode: string,
  ) {
    const product = await this.productsService.findByBarcode(
      user.storeId,
      barcode,
    );
    return presentProduct(product, this.inventoryAccess(user));
  }

  @Get(":id")
  async findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    const product = await this.productsService.findOne(user.storeId, id);
    return presentProduct(product, this.inventoryAccess(user));
  }

  @Post()
  @Permissions("inventory.create")
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateProductDto,
  ) {
    const product = await this.productsService.create(user.storeId, dto);
    await this.auditService.record({
      storeId: user.storeId,
      userId: user.id,
      action: "product.created",
      entityType: "Product",
      entityId: product.id,
    });
    return presentProduct(product, this.inventoryAccess(user));
  }

  @Patch(":id")
  @Permissions("inventory.update")
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateProductDto,
  ) {
    const product = await this.productsService.update(user.storeId, id, dto);
    await this.auditService.record({
      storeId: user.storeId,
      userId: user.id,
      action: "product.updated",
      entityType: "Product",
      entityId: product.id,
      metadata: { serverVersion: product.serverVersion },
    });
    return presentProduct(product, this.inventoryAccess(user));
  }

  @Delete(":id")
  @Permissions("inventory.delete")
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    const result = await this.productsService.remove(user.storeId, id);
    await this.auditService.record({
      storeId: user.storeId,
      userId: user.id,
      action: "product.deleted",
      entityType: "Product",
      entityId: id,
    });
    return result;
  }

  private inventoryAccess(user: AuthenticatedUser) {
    return {
      canViewCostPrice: hasPermission(user, "product.costPrice.view"),
    };
  }
}
