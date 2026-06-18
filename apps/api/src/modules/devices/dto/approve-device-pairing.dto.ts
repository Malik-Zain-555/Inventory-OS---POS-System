import { IsBoolean, IsOptional, IsUUID } from "class-validator";

export class ApproveDevicePairingDto {
  @IsUUID()
  userId: string;

  @IsOptional()
  @IsBoolean()
  isTrusted?: boolean;
}
