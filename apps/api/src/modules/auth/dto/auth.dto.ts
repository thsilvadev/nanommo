import { Transform } from 'class-transformer';
import { IsEmail, IsHexadecimal, IsOptional, IsString, Length, MaxLength, MinLength } from 'class-validator';

/**
 * Every body of a public auth route. Without these rules a missing field reaches TypeORM as `undefined`, which it drops
 * from the WHERE: `{}` to forgot-password matched the first account of the table.
 */
const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
/** argon2 hashes whatever it is given: an endless password would be work for free. */
const MAX_PASSWORD = 128;

class HumanCheckedBody {
  /** Turnstile's answer; required only when the check is configured (HumanCheckService). */
  @IsOptional() @IsString() @MaxLength(2048) humanToken?: string;
}

export class RegisterBody extends HumanCheckedBody {
  @trim() @IsEmail({}, { message: 'Invalid email format' }) @MaxLength(254) email!: string;
  @IsString() @MinLength(8, { message: 'Password must be at least 8 characters' }) @MaxLength(MAX_PASSWORD, { message: 'Password must be at most 128 characters' }) password!: string;
}
export class LoginBody extends HumanCheckedBody {
  @trim() @IsString() @Length(1, 254) identifier!: string;
  @IsString() @Length(1, 1024) password!: string;
}
export class RefreshBody {
  @IsString() @Length(1, 4096) refreshToken!: string;
}
export class ForgotPasswordBody extends HumanCheckedBody {
  @trim() @IsEmail({}, { message: 'Invalid email format' }) @MaxLength(254) email!: string;
}
export class ResetPasswordBody {
  @IsHexadecimal() @Length(64, 64) token!: string;
  @IsString() @MinLength(8, { message: 'Password must be at least 8 characters' }) @MaxLength(MAX_PASSWORD, { message: 'Password must be at most 128 characters' }) newPassword!: string;
}
