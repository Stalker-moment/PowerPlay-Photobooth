import { createHash, timingSafeEqual } from 'node:crypto';
import {
  MIDTRANS_IS_PRODUCTION,
  MIDTRANS_FLOW,
  MIDTRANS_QRIS_ACQUIRER,
  MIDTRANS_SANDBOX_SERVER_KEY,
  MIDTRANS_SANDBOX_CLIENT_KEY,
  MIDTRANS_PROD_SERVER_KEY,
  MIDTRANS_PROD_CLIENT_KEY,
  MIDTRANS_SERVER_KEY,
  MIDTRANS_CLIENT_KEY,
  WEB_ORIGIN,
} from '../config.js';

export const midtransNotifyPath = '/api/payment/midtrans/notify';

export function midtransSettings(isProduction = MIDTRANS_IS_PRODUCTION) {
  const serverKey = isProduction
    ? (MIDTRANS_PROD_SERVER_KEY ||
        (MIDTRANS_SERVER_KEY && !MIDTRANS_SERVER_KEY.startsWith('SB-Mid-')
          ? MIDTRANS_SERVER_KEY
          : ''))
    : (MIDTRANS_SANDBOX_SERVER_KEY || MIDTRANS_SERVER_KEY || '');

  const clientKey = isProduction
    ? (MIDTRANS_PROD_CLIENT_KEY ||
        (MIDTRANS_CLIENT_KEY && !MIDTRANS_CLIENT_KEY.startsWith('SB-Mid-')
          ? MIDTRANS_CLIENT_KEY
          : ''))
    : (MIDTRANS_SANDBOX_CLIENT_KEY || MIDTRANS_CLIENT_KEY || '');

  return {
    isProduction,
    environment: isProduction ? ('production' as const) : ('sandbox' as const),
    flow: MIDTRANS_FLOW,
    apiBase: isProduction
      ? 'https://api.midtrans.com'
      : 'https://api.sandbox.midtrans.com',
    snapBase: isProduction
      ? 'https://app.midtrans.com'
      : 'https://app.sandbox.midtrans.com',
    snapJsUrl: isProduction
      ? 'https://app.midtrans.com/snap/snap.js'
      : 'https://app.sandbox.midtrans.com/snap/snap.js',
    serverKey,
    clientKey,
    qrisAcquirer: MIDTRANS_QRIS_ACQUIRER,
  };
}

export function midtransConfigurationIssues(isProduction = MIDTRANS_IS_PRODUCTION): string[] {
  const s = midtransSettings(isProduction);
  const prefix = s.isProduction ? 'MIDTRANS_PROD' : 'MIDTRANS_SANDBOX';
  const issues: string[] = [];

  if (!s.serverKey) {
    issues.push(`${prefix}_SERVER_KEY belum diisi.`);
  } else if (s.isProduction && s.serverKey.startsWith('SB-Mid-')) {
    issues.push('MIDTRANS_IS_PRODUCTION=true tidak boleh memakai Server Key sandbox.');
  }

  if (s.flow === 'snap' && !s.clientKey) {
    issues.push(`${prefix}_CLIENT_KEY belum diisi.`);
  } else if (s.isProduction && s.clientKey?.startsWith('SB-Mid-')) {
    issues.push('MIDTRANS_IS_PRODUCTION=true tidak boleh memakai Client Key sandbox.');
  }

  return issues;
}

export function midtransConfiguration(isProduction = MIDTRANS_IS_PRODUCTION) {
  const s = midtransSettings(isProduction);
  const issues = midtransConfigurationIssues(isProduction);
  return {
    mode: s.environment,
    flow: s.flow,
    ready: issues.length === 0,
    missing: issues,
    hasClientKey: Boolean(s.clientKey),
  };
}

export function midtransReady(isProduction = MIDTRANS_IS_PRODUCTION): boolean {
  return midtransConfigurationIssues(isProduction).length === 0;
}

export function formatMidtransTime(date: Date): string {
  const wib = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${wib.getUTCFullYear()}-${pad(wib.getUTCMonth() + 1)}-${pad(wib.getUTCDate())} ${pad(wib.getUTCHours())}:${pad(wib.getUTCMinutes())}:${pad(wib.getUTCSeconds())} +0700`;
}

export function parseMidtransTime(value?: string): number {
  if (!value) return NaN;
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)) {
    return Date.parse(`${trimmed.replace(' ', 'T')}+07:00`);
  }
  const withOffset = trimmed.match(
    /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) ([+-]\d{2})(\d{2})$/,
  );
  if (withOffset) {
    return Date.parse(
      `${withOffset[1]}T${withOffset[2]}${withOffset[3]}:${withOffset[4]}`,
    );
  }
  return Date.parse(trimmed);
}

/** Midtrans status/notification gross_amount may be an integer JSON number, "25000", or "25000.00". */
export function matchesMidtransRupiah(value: unknown, expected: number): boolean {
  if (!Number.isSafeInteger(expected) || expected < 0) return false;
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value === expected;
  }
  return (
    typeof value === 'string' &&
    /^(?:0|[1-9]\d*)(?:\.00)?$/.test(value) &&
    (value === String(expected) || value === `${expected}.00`)
  );
}

export function matchesDokuRupiah(value: unknown, expected: number): boolean {
  if (!Number.isSafeInteger(expected) || expected < 0) return false;
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value === expected;
  }
  return (
    typeof value === 'string' &&
    /^\d+\.00$/.test(value) &&
    value === `${expected}.00`
  );
}

export function isMidtransPaidStatus(data: MidtransStatusResult): boolean {
  return (
    data.transaction_status === 'settlement' ||
    (data.transaction_status === 'capture' && data.fraud_status === 'accept')
  );
}

function authHeader(serverKey: string) {
  return `Basic ${Buffer.from(`${serverKey}:`).toString('base64')}`;
}

export type MidtransStatusResult = {
  status_code?: string;
  status_message?: string;
  transaction_id?: string;
  order_id?: string;
  gross_amount?: string | number;
  currency?: string;
  payment_type?: string;
  transaction_status?: string;
  fraud_status?: string;
  transaction_time?: string;
  settlement_time?: string;
  expiry_time?: string;
};

type MidtransChargeResponse = MidtransStatusResult & {
  qr_string?: string;
  qris?: { acquirer?: string; qr_string?: string };
  actions?: { name?: string; method?: string; url?: string }[];
};

type MidtransSnapResponse = {
  token?: string;
  redirect_url?: string;
  error_messages?: string[];
};

export type MidtransOrderInput = {
  orderId: string;
  amount: number;
  unitPrice: number;
  quantity: number;
  itemName: string;
  createdAt: Date;
  expiryMinutes: number;
  customer?: {
    name?: string | null;
    email?: string | null;
    phone?: string | null;
  };
};

function buildCommonPayload(params: MidtransOrderInput) {
  const safeName =
    params.itemName.replace(/\s+/g, ' ').trim().slice(0, 50) || 'Sesi Photobooth CAM.';
  return {
    transaction_details: {
      order_id: params.orderId,
      gross_amount: params.amount,
    },
    item_details: [
      {
        id: 'photobooth-session',
        price: params.unitPrice,
        quantity: params.quantity,
        name: safeName,
      },
    ],
    ...(params.customer && (params.customer.name || params.customer.email || params.customer.phone)
      ? {
          customer_details: {
            ...(params.customer.name ? { first_name: params.customer.name.slice(0, 50) } : {}),
            ...(params.customer.email ? { email: params.customer.email } : {}),
            ...(params.customer.phone ? { phone: params.customer.phone } : {}),
          },
        }
      : {}),
  };
}

async function midtransFetch<T>(
  url: string,
  init: RequestInit,
): Promise<{ status: number; data: T }> {
  const s = midtransSettings();
  if (!s.serverKey) throw new Error('MIDTRANS_NOT_CONFIGURED');
  const res = await fetch(url, {
    ...init,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: authHeader(s.serverKey),
      ...init.headers,
    },
    signal: AbortSignal.timeout(15000),
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { status: res.status, data };
}

export async function createMidtransQris(params: MidtransOrderInput) {
  const s = midtransSettings();
  const acquirer = s.qrisAcquirer ?? 'airpay shopee';
  const charge = async (selectedAcquirer?: string) =>
    midtransFetch<MidtransChargeResponse>(`${s.apiBase}/v2/charge`, {
      method: 'POST',
      body: JSON.stringify({
        payment_type: 'qris',
        ...buildCommonPayload(params),
        custom_expiry: {
          order_time: formatMidtransTime(params.createdAt),
          expiry_duration: params.expiryMinutes,
          unit: 'minute',
        },
        ...(selectedAcquirer ? { qris: { acquirer: selectedAcquirer } } : {}),
      }),
    });

  let { status, data } = await charge(acquirer);
  if (
    !s.qrisAcquirer &&
    (status >= 400 || !['200', '201'].includes(String(data.status_code ?? '')))
  ) {
    ({ status, data } = await charge(undefined));
  }

  const qrString = data.qr_string ?? data.qris?.qr_string;
  if (
    status >= 400 ||
    !['200', '201'].includes(String(data.status_code ?? '')) ||
    data.order_id !== params.orderId ||
    !data.transaction_id ||
    !qrString
  ) {
    throw new Error(`MIDTRANS_QRIS_UNAVAILABLE_${data.status_code || status}`);
  }

  const qrUrl =
    data.actions?.find((a) => a.name === 'generate-qr-code')?.url ??
    `${s.apiBase}/v2/qris/${data.transaction_id}/qr-code`;

  return {
    transactionId: data.transaction_id,
    qrString,
    qrUrl,
    expiryTime: data.expiry_time,
  };
}

export async function createMidtransSnap(params: MidtransOrderInput) {
  const s = midtransSettings();
  const { status, data } = await midtransFetch<MidtransSnapResponse>(
    `${s.snapBase}/snap/v1/transactions`,
    {
      method: 'POST',
      body: JSON.stringify({
        ...buildCommonPayload(params),
        expiry: {
          start_time: formatMidtransTime(params.createdAt),
          unit: 'minutes',
          duration: params.expiryMinutes,
        },
        callbacks: {
          finish: `${WEB_ORIGIN}/photobooth`,
        },
      }),
    },
  );
  if (status >= 400 || !data.token || !data.redirect_url) {
    throw new Error(`MIDTRANS_SNAP_UNAVAILABLE_${status}`);
  }
  return {
    token: data.token,
    redirectUrl: data.redirect_url,
  };
}

export async function queryMidtransStatus(
  orderId: string,
): Promise<{ found: false } | ({ found: true } & MidtransStatusResult)> {
  const s = midtransSettings();
  const { status, data } = await midtransFetch<MidtransStatusResult>(
    `${s.apiBase}/v2/${encodeURIComponent(orderId)}/status`,
    { method: 'GET' },
  );
  if (status === 404 || String(data.status_code ?? '') === '404') {
    return { found: false };
  }
  if (status >= 400 || !data.order_id) {
    throw new Error(`MIDTRANS_STATUS_UNAVAILABLE_${status}`);
  }
  return { found: true, ...data };
}

export async function expireMidtransTransaction(orderId: string) {
  const s = midtransSettings();
  const { status, data } = await midtransFetch<MidtransStatusResult>(
    `${s.apiBase}/v2/${encodeURIComponent(orderId)}/expire`,
    { method: 'POST' },
  );
  if (status >= 500) {
    throw new Error(`MIDTRANS_EXPIRE_UNAVAILABLE_${status}`);
  }
  return data;
}

export function verifyMidtransSignature(payload: unknown): boolean {
  const s = midtransSettings();
  if (
    !midtransReady() ||
    !s.serverKey ||
    !payload ||
    typeof payload !== 'object'
  ) {
    return false;
  }
  const p = payload as Record<string, unknown>;
  const orderId = typeof p.order_id === 'string' ? p.order_id : '';
  const statusCode = typeof p.status_code === 'string' ? p.status_code : '';
  const grossAmount =
    typeof p.gross_amount === 'string'
      ? p.gross_amount
      : typeof p.gross_amount === 'number' && Number.isFinite(p.gross_amount)
        ? String(p.gross_amount)
        : '';
  const signatureKey =
    typeof p.signature_key === 'string' ? p.signature_key.toLowerCase() : '';
  if (
    !orderId ||
    !statusCode ||
    !grossAmount ||
    !/^[a-f0-9]{128}$/.test(signatureKey)
  ) {
    return false;
  }
  const expected = createHash('sha512')
    .update(`${orderId}${statusCode}${grossAmount}${s.serverKey}`)
    .digest('hex');
  const actualBuf = Buffer.from(signatureKey, 'hex');
  const expectedBuf = Buffer.from(expected, 'hex');
  return (
    actualBuf.length === expectedBuf.length &&
    timingSafeEqual(actualBuf, expectedBuf)
  );
}
