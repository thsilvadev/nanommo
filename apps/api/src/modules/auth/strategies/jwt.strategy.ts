import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '@/database/entities';
import { jwtSecret } from '@/config/jwt-secret';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    @InjectRepository(User)
    private userRepository: Repository<User>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: jwtSecret(),
    });
  }

  async validate(payload: any) {
    // Only access tokens (15 min) open REST routes; the refresh token (7 days) is only for POST /auth/refresh.
    if (payload?.type !== 'access') {
      throw new UnauthorizedException('Invalid token type');
    }

    // Validate that sessionId exists in token
    if (!payload.sessionId) {
      throw new UnauthorizedException('SESSION_INVALIDATED');
    }

    // Fetch user to validate sessionId matches
    const user = await this.userRepository.findOne({ where: { id: payload.userId } });
    if (!user || user.activeSessionId !== payload.sessionId) {
      throw new UnauthorizedException('SESSION_INVALIDATED');
    }

    return {
      userId: payload.userId,
      username: payload.username,
      sessionId: payload.sessionId,
    };
  }
}
