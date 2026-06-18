import {
  IsEmail,
  IsOptional,
  IsPhoneNumber,
  IsString,
  MaxLength,
  MinLength,
} from "class-validator";

export class SignupDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  storeName: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  businessType?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @IsEmail()
  @MaxLength(254)
  email: string;

  @IsOptional()
  @IsPhoneNumber(undefined)
  @MaxLength(32)
  phone?: string;

  @IsString()
  @MinLength(10)
  @MaxLength(128)
  password: string;
}
