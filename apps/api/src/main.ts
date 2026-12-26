import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { AppModule } from './app.module';
import { corsOrigin, securityHeaders } from './security/http-security';
import { assertRewardDrawSecret } from './config/reward-draw';
import { installMinuteLogFiles } from './logging/minute-log-files';
import { installRecentLogBuffer } from './logging/recent-log-buffer';

async function bootstrap() {
  // One log file per UTC minute, last 30 minutes kept (see DEBUGGING.md). Off unless LOG_MINUTE_DIR is set.
  if (process.env.LOG_MINUTE_DIR) installMinuteLogFiles({ dir: process.env.LOG_MINUTE_DIR });
  // Last errors/warnings in memory for the GM admin panel (/admin).
  installRecentLogBuffer();

  const app = await NestFactory.create(AppModule);
  // After the modules: ConfigModule is what loads .env.
  assertRewardDrawSecret(process.env, (text) => new Logger('Bootstrap').warn(text));

  // Trust only the first proxy (Caddy) - enables Express to read X-Forwarded-For header for rate limiting
  const expressApp = app.getHttpAdapter().getInstance();
  expressApp.set('trust proxy', 1);

  expressApp.disable('x-powered-by');
  app.use(securityHeaders);

  // Global pipes
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: false,
      forbidNonWhitelisted: false,
      transform: true,
    }),
  );

  // Enable CORS
  app.enableCors({
    origin: corsOrigin(),
    credentials: true,
    exposedHeaders: ['Retry-After'], maxAge: 7200,
  });

  const port = parseInt(process.env.PORT || '3000', 10);
  await app.listen(port);

  const logger = new Logger('Bootstrap');
  logger.log(`Application listening on port ${port}`);
}

bootstrap();
