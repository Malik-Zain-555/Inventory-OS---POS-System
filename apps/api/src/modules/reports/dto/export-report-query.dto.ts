import { IsIn } from "class-validator";

import { ReportQueryDto } from "./report-query.dto";

export const reportExportTypes = [
  "summary",
  "daily-sales",
  "monthly-sales",
  "low-stock",
  "expiring",
  "top-products",
] as const;

export type ReportExportType = (typeof reportExportTypes)[number];

export class ExportReportQueryDto extends ReportQueryDto {
  @IsIn(reportExportTypes)
  type: ReportExportType = "summary";
}
