import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PassportModule } from '@nestjs/passport';
import { ThrottlerModule } from '@nestjs/throttler';
import { UserThrottlerGuard } from './modules/auth/user-throttler.guard';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { AppearanceRequiredInterceptor } from './modules/character/appearance-required.interceptor';
import { AuthModule } from './modules/auth/auth.module';
import { CharacterModule } from './modules/character/character.module';
import { PartyActionInterceptor } from './modules/party/party-action.interceptor';
import { PartyModule } from './modules/party/party.module';
import { BattleModule } from './modules/battle/battle.module';
import { GambitModule } from './modules/gambit/gambit.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { EquipmentModule } from './modules/equipment/equipment.module';
import { MapModule } from './modules/map/map.module';
import { TownModule } from './modules/town/town.module';
import { TownEventModule } from './modules/town-event/town-event.module';
import { TownFaunaModule } from './modules/town-fauna/town-fauna.module';
import { MarketModule } from './modules/market/market.module';
import { MailModule } from './modules/mail/mail.module';
import { MailerModule } from './modules/mailer/mailer.module';
import { ChatModule } from './modules/chat/chat.module';
import { SocialModule } from './modules/social/social.module';
import { BestiaryModule } from './modules/bestiary/bestiary.module';
import { DataModule } from './modules/data/data.module';
import { QuestModule } from './modules/quests/quest.module';
import { GatewayModule } from './modules/gateway/gateway.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { TournamentModule } from './modules/tournament/tournament.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { AdminModule } from './modules/admin/admin.module';
import { VideoAnnouncerModule } from './modules/video-announcer/video-announcer.module';
import { getMasteryXpPolicy } from './config/mastery-xp-policy';
import { getRedisConnectionOptions } from './config/redis.config';
import { getBattleRuntimeConfig } from './config/battle-runtime.config';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // `pnpm dev:local` sets NANOMMO_ENV_FILE to .env.development (see docs/local-dev.md).
      envFilePath: process.env.NANOMMO_ENV_FILE || '../../.env',
      validate: (env) => {
        getMasteryXpPolicy(env);
        getBattleRuntimeConfig(env);
        const questLimitRaw = env.QUEST_ACTIVE_LIMIT;
        if (questLimitRaw !== undefined && (!/^\d+$/.test(String(questLimitRaw)) || Number(questLimitRaw) < 1 || !Number.isSafeInteger(Number(questLimitRaw)))) throw new Error('QUEST_ACTIVE_LIMIT must be a positive integer');
        return env;
      },
    }),
    // Per route, per player (UserThrottlerGuard). Once exceeded, the route stays blocked for one
    // whole window (blockDuration defaults to ttl), so the window is short: a burst costs at most
    // 10 s, never the 60 s lockout players used to hit. Auth routes keep their own 60 s @Throttle.
    ThrottlerModule.forRoot([
      {
        ttl: parseInt(process.env.THROTTLE_TTL || '10000', 10),
        limit: parseInt(process.env.THROTTLE_LIMIT || '20', 10),
      },
    ]),
    BullModule.forRoot({
      redis: getRedisConnectionOptions(),
    }),
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT || '5432', 10),
      username: process.env.DB_USER || 'nanommo',
      password: process.env.DB_PASSWORD || 'nanommo_dev_password',
      database: process.env.DB_NAME || 'nanommo',
      // Schema changes are explicitly migration-driven. Do NOT auto-run migrations
      // during API startup: all API/Bull consumers must be stopped and migration
      // history audited before an operator runs db:migrate.
      synchronize: false,
      logging: process.env.DB_LOGGING === 'true',
      entities: [__dirname + '/**/*.entity{.ts,.js}'],
      migrations: [__dirname + '/database/migrations/*{.ts,.js}'],
      migrationsRun: false,
      // Pool: up to ~12 Bull jobs (concurrencies add up per queue) can each hold an encounter-chain lock
      // connection and open a transaction, plus party pulses and HTTP. A bounded wait for a connection
      // turns any remaining hold-and-wait into an error the job retries, never a frozen API.
      extra: {
        max: Number(process.env.DB_POOL_MAX ?? 30),
        connectionTimeoutMillis: Number(process.env.DB_POOL_CONNECTION_TIMEOUT_MS ?? 15_000),
      },
    }),
    PassportModule,
    AuthModule,
    CharacterModule,
    BattleModule,
    PartyModule,
    GambitModule,
    InventoryModule,
    EquipmentModule,
    MapModule,
    TownModule,
    TownEventModule,
    TownFaunaModule,
    MarketModule,
    MailModule,
    MailerModule,
    ChatModule,
    SocialModule,
    BestiaryModule,
    DataModule,
    QuestModule,
    GatewayModule,
    NotificationsModule,
    TournamentModule,
    PaymentsModule,
    AdminModule,
    VideoAnnouncerModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: UserThrottlerGuard,
    },
    {
      // Deny-by-default: a character without a 3D appearance cannot perform game actions.
      provide: APP_INTERCEPTOR,
      useClass: AppearanceRequiredInterceptor,
    },
    { provide: APP_INTERCEPTOR, useClass: PartyActionInterceptor },
  ],
})
export class AppModule {}
