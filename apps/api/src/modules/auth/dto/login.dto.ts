import { IsEmail, IsEnum, IsOptional, IsString, MaxLength, MinLength } from "class-validator";

import { DeviceType } from "../../../generated/prisma/enums";

export class LoginDto {
  @IsEmail()
  @MaxLength(254)
  email: string;

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  deviceName?: string;

  @IsOptional()
  @IsEnum(DeviceType)
  deviceType?: DeviceType;
}
