import { createHmac, timingSafeEqual } from 'node:crypto';

export function verifyMercadoPagoSignature(args: {
  signatureHeader: string | undefined;
  requestId: string | undefined;
  dataId: string;
  secret: string;
}): boolean {
  const { signatureHeader, requestId, dataId, secret } = args;
  if (!signatureHeader || !requestId || !dataId || !secret) return false;

  let ts: string | undefined;
  let v1: string | undefined;
  for (const part of signatureHeader.split(',')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key === 'ts') ts = value;
    else if (key === 'v1') v1 = value;
  }
  if (!ts || !v1) return false;

  const manifest = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${ts};`;
  const expected = Buffer.from(createHmac('sha256', secret).update(manifest).digest('hex'));
  const received = Buffer.from(v1);
  if (expected.length !== received.length) return false;
  return timingSafeEqual(expected, received);
}
