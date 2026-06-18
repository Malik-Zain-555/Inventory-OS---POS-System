import { IsIn, IsOptional, IsString, MaxLength } from "class-validator";

export class ReceiptEventDto {
  @IsOptional()
  @IsIn(["PRINT", "PDF", "IMAGE"])
  format?: "PRINT" | "PDF" | "IMAGE";

  @IsOptional()
  @IsString()
  @MaxLength(512)
  filePath?: string;
}
