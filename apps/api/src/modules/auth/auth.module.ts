import { Module, forwardRef } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { jwtSecret } from '@/config/jwt-secret';
import { User } from '@/database/entities';
import { Character } from '@/database/entities/character.entity';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { GoogleOAuthController } from './google-oauth.controller';
import { GoogleOAuthService } from './google-oauth.service';
import { HumanCheckService } from './human-check.service';
import { JwtStrategy } from './strategies/jwt.strategy';
import { AccessModule } from '../access/access.module';
import { MailerModule } from '../mailer/mailer.module';
import { RedisModule } from '../../config/redis.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([User, Character]),
    RedisModule,
    AccessModule,
    JwtModule.registerAsync({
      useFactory: () => ({ secret: jwtSecret() }),
    }),
    MailerModule,
    forwardRef(() => require('../character/character.module').CharacterModule),
  ],
  providers: [AuthService, HumanCheckService, GoogleOAuthService, JwtStrategy],
  controllers: [AuthController, GoogleOAuthController],
  exports: [AuthService, JwtModule],
})
export class AuthModule {}
