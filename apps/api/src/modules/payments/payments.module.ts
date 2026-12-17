import { Module, forwardRef } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BattleModule } from '../battle/battle.module';
import { MercadoPagoClient } from './mercadopago.client';
import { PaymentsController } from './payments.controller';
import { MERCADOPAGO_CLIENT, PixDonationService } from './pix-donation.service';

@Module({
  imports: [forwardRef(() => BattleModule)],
  controllers: [PaymentsController],
  providers: [
    {
      // null turns PIX donations off: the token never leaves this factory and the client.
      provide: MERCADOPAGO_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService): MercadoPagoClient | null => {
        const token = config.get<string>('MERCADOPAGO_ACCESS_TOKEN')?.trim();
        return token ? new MercadoPagoClient(token) : null;
      },
    },
    PixDonationService,
  ],
})
export class PaymentsModule {}
