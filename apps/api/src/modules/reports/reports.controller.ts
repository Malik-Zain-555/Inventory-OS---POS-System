import { Controller, Get, Header, Query, Res, UseGuards } from "@nestjs/common";
import type { Response } from "express";

import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import type { AuthenticatedUser } from "../auth/auth.types";
import { ExportReportQueryDto } from "./dto/export-report-query.dto";
import { ReportQueryDto } from "./dto/report-query.dto";
import { ReportsService } from "./reports.service";

@Controller("reports")
@UseGuards(JwtAuthGuard, RolesGuard)
@Permissions("reports.view")
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get("summary")
  summary(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ReportQueryDto,
  ) {
    return this.reportsService.summary(user.storeId, query);
  }

  @Get("daily-sales")
  dailySales(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ReportQueryDto,
  ) {
    return this.reportsService.dailySales(user.storeId, query);
  }

  @Get("monthly-sales")
  monthlySales(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ReportQueryDto,
  ) {
    return this.reportsService.monthlySales(user.storeId, query);
  }

  @Get("low-stock")
  lowStock(@CurrentUser() user: AuthenticatedUser) {
    return this.reportsService.lowStock(user.storeId);
  }

  @Get("expiring")
  expiring(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ReportQueryDto,
  ) {
    return this.reportsService.expiring(user.storeId, query);
  }

  @Get("top-products")
  topProducts(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ReportQueryDto,
  ) {
    return this.reportsService.topProducts(user.storeId, query);
  }

  @Get("export")
  @Header("Content-Type", "text/csv; charset=utf-8")
  async exportCsv(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ExportReportQueryDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const exportResult = await this.reportsService.exportCsv(
      user.storeId,
      query,
    );
    response.setHeader(
      "Content-Disposition",
      `attachment; filename="${exportResult.filename}"`,
    );
    return exportResult.csv;
  }
}
