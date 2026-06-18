import { IsEmail, IsEnum, IsOptional, IsString, MaxLength, MinLength } from "class-validator";

import { DeviceType } from "../../../generated/prisma/enums";

export class CreateDevicePairingDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  deviceName: string;

  @IsOptional()
  @IsEnum(DeviceType)
  deviceType?: DeviceType;

  @IsOptional()
  @IsEmail()
  @MaxLength(180)
  requestedEmail?: string;
}
