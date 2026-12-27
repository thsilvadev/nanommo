import { randomBytes } from 'node:crypto';
import { Logger } from '@nestjs/common';

/** Four lowercase words, as in "one-two-three-four". The site only tries addresses of this shape (app.routes.ts). */
const SHAPE = /^[a-z0-9]+(?:-[a-z0-9]+){3}$/;

/**
 * Path of the GM panel's routes, from ADMIN_PATH. The source code is public and so is the site's bundle, so the value
 * lives only in the server's .env. Without a valid one the panel answers at an address nobody knows. AdminGuard, not
 * this, is what protects the panel.
 */
export function adminPath(value = process.env.ADMIN_PATH): string {
  const path = value?.trim() ?? '';
  if (SHAPE.test(path)) return path;
  new Logger('Admin').warn('ADMIN_PATH is not four words joined by "-": the GM panel is off');
  return randomBytes(24).toString('hex');
}
