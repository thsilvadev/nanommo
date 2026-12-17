export interface MpPayment {
  id: number | string;
  status: string;
  transaction_amount: number;
  currency_id: string;
  external_reference: string | null;
  point_of_interaction?: {
    transaction_data?: { qr_code?: string; qr_code_base64?: string; ticket_url?: string };
  };
}

export interface CreatePixInput {
  idempotencyKey: string;
  amountCents: number;
  description: string;
  payerEmail: string;
  externalReference: string;
  notificationUrl: string | null;
  expiresAt: Date;
}

export class MercadoPagoError extends Error {
  constructor(
    readonly httpStatus: number,
    readonly detail: string,
  ) {
    super(`Mercado Pago request failed with HTTP ${httpStatus}`);
    this.name = 'MercadoPagoError';
  }
}

const REQUEST_TIMEOUT_MS = 10_000;

export class MercadoPagoClient {
  constructor(
    private readonly accessToken: string,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly baseUrl = 'https://api.mercadopago.com',
  ) {}

  createPixPayment(input: CreatePixInput): Promise<MpPayment> {
    const body: Record<string, unknown> = {
      transaction_amount: input.amountCents / 100,
      description: input.description,
      payment_method_id: 'pix',
      payer: { email: input.payerEmail },
      external_reference: input.externalReference,
      date_of_expiration: input.expiresAt.toISOString(),
    };
    if (input.notificationUrl) body.notification_url = input.notificationUrl;
    return this.request('POST', '/v1/payments', {
      'Content-Type': 'application/json',
      'X-Idempotency-Key': input.idempotencyKey,
    }, JSON.stringify(body));
  }

  getPayment(id: string): Promise<MpPayment> {
    return this.request('GET', `/v1/payments/${encodeURIComponent(id)}`);
  }

  private async request(
    method: string,
    path: string,
    extraHeaders: Record<string, string> = {},
    body?: string,
  ): Promise<MpPayment> {
    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method,
      headers: { Authorization: `Bearer ${this.accessToken}`, ...extraHeaders },
      body,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new MercadoPagoError(res.status, text.slice(0, 500));
    }
    return (await res.json()) as MpPayment;
  }
}
