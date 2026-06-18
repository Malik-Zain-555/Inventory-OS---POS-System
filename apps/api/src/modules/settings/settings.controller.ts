import {
  Body,
  Controller,
  Get,
  Header,
  Patch,
  Res,
  UseGuards,
} from "@nestjs/common";
import type { Response } from "express";

import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { AuditService } from "../audit/audit.service";
import type { AuthenticatedUser } from "../auth/auth.types";
import { UpdateSettingsDto } from "./dto/update-settings.dto";
import { SettingsService } from "./settings.service";

@Controller("settings")
@UseGuards(JwtAuthGuard, RolesGuard)
export class SettingsController {
  constructor(
    private readonly settingsService: SettingsService,
    private readonly auditService: AuditService,
  ) {}

  @Get()
  get(@CurrentUser() user: AuthenticatedUser) {
    return this.settingsService.get(user.storeId);
  }

  @Patch()
  @Permissions("settings.manage")
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateSettingsDto,
  ) {
    const settings = await this.settingsService.update(user.storeId, dto);
    await this.auditService.record({
      storeId: user.storeId,
      userId: user.id,
      action: "settings.changed",
      entityType: "AppSettings",
      entityId: user.storeId,
      metadata: { fields: Object.keys(dto) },
    });
    return settings;
  }

  @Get("export")
  @Permissions("settings.manage")
  @Header("Content-Type", "application/json; charset=utf-8")
  async exportBackup(
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) response: Response,
  ) {
    response.setHeader(
      "Content-Disposition",
      `attachment; filename="inventory-os-backup-${new Date()
        .toISOString()
        .slice(0, 10)}.json"`,
    );
    const backup = await this.settingsService.exportBackup(user.storeId);
    await this.auditService.record({
      storeId: user.storeId,
      userId: user.id,
      action: "backup.exported",
      entityType: "AppSettings",
      entityId: user.storeId,
    });
    return backup;
  }

  @Get("export/products.csv")
  @Permissions("settings.manage")
  @Header("Content-Type", "text/csv; charset=utf-8")
  async exportProductsCsv(
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) response: Response,
  ) {
    const exportResult = await this.settingsService.exportProductsCsv(
      user.storeId,
    );
    response.setHeader(
      "Content-Disposition",
      `attachment; filename="${exportResult.filename}"`,
    );
    return exportResult.csv;
  }

  @Get("export/sales.csv")
  @Permissions("settings.manage")
  @Header("Content-Type", "text/csv; charset=utf-8")
  async exportSalesCsv(
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) response: Response,
  ) {
    const exportResult = await this.settingsService.exportSalesCsv(
      user.storeId,
    );
    response.setHeader(
      "Content-Disposition",
      `attachment; filename="${exportResult.filename}"`,
    );
    return exportResult.csv;
  }

  @Get("export/customers.csv")
  @Permissions("settings.manage")
  @Header("Content-Type", "text/csv; charset=utf-8")
  async exportCustomersCsv(
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) response: Response,
  ) {
    const exportResult = await this.settingsService.exportCustomersCsv(
      user.storeId,
    );
    response.setHeader(
      "Content-Disposition",
      `attachment; filename="${exportResult.filename}"`,
    );
    return exportResult.csv;
  }
}
