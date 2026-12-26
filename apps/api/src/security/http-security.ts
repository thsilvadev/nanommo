import type { NextFunction, Request, Response } from 'express';

/** The API only answers JSON and redirects: nothing in it may be framed, sniffed or run. */
export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  if (process.env.NODE_ENV === 'production') res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  next();
}

/** CORS_ORIGIN, else the frontend's own address; any origin only outside production. */
export function corsOrigin(env: NodeJS.ProcessEnv = process.env): string | false {
  return env.CORS_ORIGIN || env.FRONTEND_URL || (env.NODE_ENV === 'production' ? false : '*');
}
