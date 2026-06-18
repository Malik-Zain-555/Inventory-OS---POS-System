import { IsEnum, IsOptional, IsString, MaxLength, MinLength } from "class-validator";

import { Role } from "../../../generated/prisma/enums";

export class ApproveStaffRequestDto {
  @IsEnum(Role)
  role: Role;

  @IsOptional()
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  temporaryPassword?: string;
}
