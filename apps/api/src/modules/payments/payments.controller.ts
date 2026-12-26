import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query, Request, UnauthorizedException, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthGuard } from '@nestjs/passport';
import { SkipThrottle } from '@nestjs/throttler';
import { Request as ExpressRequest } from 'express';
import { PixConfigView, PixPaymentView } from '@nanommo/shared';
import { securityLog } from '../../security/security-log';
import { verifyMercadoPagoSignature } from './mercadopago-signature';
import { PixDonationService } from './pix-donation.service';

@Controller('payments')
export class PaymentsController {
  constructor(
    private readonly pix: PixDonationService,
    private readonly configService: ConfigService,
  ) {}

  @Get('pix/config')
  @UseGuards(AuthGuard('jwt'))
  getPixConfig(): PixConfigView {
    return this.pix.config();
  }

  @Post('pix')
  @UseGuards(AuthGuard('jwt'))
  createPix(@Request() req: ExpressRequest, @Body() body: { packageId?: unknown }): Promise<PixPaymentView> {
    return this.pix.create((req.user as any).userId, body?.packageId);
  }

  @Get('pix/:id')
  @UseGuards(AuthGuard('jwt'))
  getPix(@Request() req: ExpressRequest, @Param('id') id: string): Promise<PixPaymentView> {
    return this.pix.get((req.user as any).userId, id);
  }

  /**
   * Mercado Pago notifications. No JWT; skips the per-IP throttler (MP sends bursts from few addresses). Unknown or
   * ignored notifications answer 204; a failed MP lookup or settle surfaces as 500 so MP retries.
   */
  @Post('mercadopago/webhook')
  @SkipThrottle()
  @HttpCode(204)
  async mercadoPagoWebhook(
    @Body() body: any,
    @Query() query: Record<string, unknown>,
    @Headers('x-signature') signature: string | undefined,
    @Headers('x-request-id') requestId: string | undefined,
  ): Promise<void> {
    if (!this.pix.isEnabled()) return;
    const type = body?.type ?? query.type;
    if (type !== 'payment') return;
    const rawId = query['data.id'] ?? body?.data?.id;
    if (typeof rawId !== 'string' && typeof rawId !== 'number') return;
    const dataId = String(rawId);
    if (!dataId) return;

    const secret = this.configService.get<string>('MERCADOPAGO_WEBHOOK_SECRET');
    if (secret && !verifyMercadoPagoSignature({ signatureHeader: signature, requestId, dataId, secret })) {
      securityLog.record('webhook_refused', { detail: 'mercadopago' });
      throw new UnauthorizedException('Invalid signature');
    }
    await this.pix.handleWebhook(dataId);
  }
}
