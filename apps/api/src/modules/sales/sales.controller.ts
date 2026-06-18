import {
  Body,
  Controller,
  DefaultValuePipe,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";

import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import type { AuthenticatedUser } from "../auth/auth.types";
import { CreateSaleDto } from "./dto/create-sale.dto";
import { ReceiptEventDto } from "./dto/receipt-event.dto";
import { SalesService } from "./sales.service";

@Controller("sales")
@UseGuards(JwtAuthGuard, RolesGuard)
export class SalesController {
  constructor(private readonly salesService: SalesService) {}

  @Post()
  @Permissions("pos.sell")
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateSaleDto) {
    return this.salesService.create(user.storeId, user.id, dto);
  }

  @Get()
  @Permissions("pos.sell")
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query("limit", new DefaultValuePipe(100), ParseIntPipe) limit: number,
    @Query("offset", new DefaultValuePipe(0), ParseIntPipe) offset: number,
  ) {
    return this.salesService.list(user.storeId, { limit, offset });
  }

  @Get(":id")
  @Permissions("pos.sell")
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.salesService.findOne(user.storeId, id);
  }

  @Post(":id/receipt/printed")
  @Permissions("receipts.print")
  recordPrinted(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: ReceiptEventDto,
  ) {
    return this.salesService.recordReceiptEvent(
      user.storeId,
      user.id,
      id,
      "receipt.printed",
      dto,
    );
  }

  @Post(":id/receipt/exported")
  @Permissions("receipts.export")
  recordExported(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: ReceiptEventDto,
  ) {
    return this.salesService.recordReceiptEvent(
      user.storeId,
      user.id,
      id,
      "receipt.exported",
      dto,
    );
  }
}
