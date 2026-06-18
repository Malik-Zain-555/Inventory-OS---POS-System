import { Transform } from "class-transformer";
import {
  IsEnum,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";

import { ThemeMode } from "../../../generated/prisma/enums";

const trim = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;

const upperTrim = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim().toUpperCase() : value;

export class UpdateSettingsDto {
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  appDisplayName?: string;

  @Transform(trim)
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  storeName?: string;

  @Transform(upperTrim)
  @IsOptional()
  @IsString()
  @Matches(/^[A-Z]{3}$/, {
    message: "currency must be a 3-letter ISO currency code",
  })
  currency?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  expiryAlertDays?: number;

  @Transform(trim)
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  receiptTitle?: string;

  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(240)
  receiptFooterText?: string;

  @IsOptional()
  @IsBoolean()
  autoPrintReceipt?: boolean;

  @IsOptional()
  @IsBoolean()
  autoSaveReceiptPdf?: boolean;

  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(160)
  receiptPrinterName?: string;

  @IsOptional()
  @IsEnum(ThemeMode)
  themeMode?: ThemeMode;
}
