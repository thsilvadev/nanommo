import { AllowWithoutAppearance } from '../character/appearance-required.interceptor';
import { Controller, Post, Get, Delete, Body, HttpCode, Ip, Query, UseGuards, Request, BadRequestException } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { AuthTokenDto } from '@nanommo/shared';
import { ForgotPasswordBody, LoginBody, RefreshBody, RegisterBody, ResetPasswordBody } from './dto/auth.dto';
import { HumanCheckService, type HumanCheckConfig } from './human-check.service';
import { JwtAuthGuard } from './jwt-auth.guard';

@AllowWithoutAppearance()
@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService, private readonly human: HumanCheckService) {}

  /** Which anti-bot check the forms must show (none while it is not configured). */
  @Get('human-check')
  humanCheck(): HumanCheckConfig {
    return this.human.config();
  }

  @Post('register')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  async register(@Body() dto: RegisterBody, @Ip() ip: string): Promise<AuthTokenDto> {
    await this.human.assertHuman(dto.humanToken, 'register', ip);
    return this.authService.register(dto, ip);
  }

  @Post('login')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  async login(@Body() dto: LoginBody, @Ip() ip: string): Promise<AuthTokenDto> {
    await this.human.assertHuman(dto.humanToken, 'login', ip);
    return this.authService.login(dto, ip);
  }

  @Post('refresh')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  async refresh(@Body() body: RefreshBody, @Ip() ip: string): Promise<AuthTokenDto> {
    return this.authService.refresh(body.refreshToken, ip);
  }

  /** Ends the session on the server too: its tokens stop working at once. */
  @Post('logout')
  @UseGuards(JwtAuthGuard)
  @HttpCode(204)
  async logout(@Request() req: any): Promise<void> {
    await this.authService.logout(req.user.userId, req.user.sessionId);
  }

  @Get('verify-email')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  async verifyEmail(@Query('token') token: string): Promise<{ success: boolean; message: string }> {
    if (typeof token !== 'string' || !token) {
      return { success: false, message: 'Token is required' };
    }
    return this.authService.verifyEmail(token);
  }

  @Post('resend-verification')
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  async resendVerification(@Request() req: any): Promise<{ success: boolean; message: string }> {
    const user = await this.authService['userRepository'].findOne({
      where: { id: req.user.userId },
    });
    if (!user) {
      return { success: false, message: 'User not found' };
    }
    return this.authService.resendVerificationEmail(user.email);
  }

  @Post('forgot-password')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  async forgotPassword(@Body() dto: ForgotPasswordBody, @Ip() ip: string): Promise<{ success: boolean; message: string }> {
    await this.human.assertHuman(dto.humanToken, 'forgot-password', ip);
    return this.authService.forgotPassword(dto, ip);
  }

  @Post('reset-password')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  async resetPassword(@Body() dto: ResetPasswordBody, @Ip() ip: string): Promise<{ success: boolean; message: string }> {
    return this.authService.resetPassword(dto, ip);
  }

  @Delete('account')
  @UseGuards(JwtAuthGuard)
  async deleteAccount(@Request() req: any, @Body() body: { confirmation?: string }) {
    if (body.confirmation !== 'DELETE') throw new BadRequestException('Type DELETE to confirm account deletion');
    await this.authService.deleteAccount(req.user.userId);
    return { success: true };
  }

}
