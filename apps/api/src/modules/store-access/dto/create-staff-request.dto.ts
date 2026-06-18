import {
  IsEmail,
  IsEnum,
  IsOptional,
  IsPhoneNumber,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from "class-validator";

import { Role } from "../../../generated/prisma/enums";

export class CreateStaffRequestDto {
  @IsString()
  @MinLength(4)
  @MaxLength(80)
  code: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @ValidateIf((dto: CreateStaffRequestDto) => !dto.phone)
  @IsEmail()
  @MaxLength(180)
  email?: string;

  @ValidateIf((dto: CreateStaffRequestDto) => !dto.email)
  @IsPhoneNumber(undefined)
  @MaxLength(32)
  phone?: string;

  @IsOptional()
  @IsEnum(Role)
  requestedRole?: Role;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  message?: string;
}
