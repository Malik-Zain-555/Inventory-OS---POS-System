import { Transform } from "class-transformer";
import {
  IsNumber,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  NotEquals,
} from "class-validator";

export class StockAdjustmentDto {
  @IsUUID()
  batchId: string;

  @IsNumber({ allowInfinity: false, allowNaN: false, maxDecimalPlaces: 3 })
  @NotEquals(0)
  quantityDelta: number;

  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason: string;
}
