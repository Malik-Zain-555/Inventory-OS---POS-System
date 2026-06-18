import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from "class-validator";

export class CreateInviteDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  label?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(24 * 60)
  expiresInHours?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(500)
  maxUses?: number;
}
