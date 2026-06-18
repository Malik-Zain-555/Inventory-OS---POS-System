import { IsBoolean, IsOptional } from "class-validator";

export class UpdateDeviceSessionDto {
  @IsOptional()
  @IsBoolean()
  isTrusted?: boolean;
}
