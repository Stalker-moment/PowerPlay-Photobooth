import {
  createHash,
  createHmac,
  randomBytes,
  sign,
  timingSafeEqual,
} from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { createPrivateKey } from 'node:crypto';
import {
  DOKU_MODE,
  DOKU_SANDBOX_CLIENT_ID,
  DOKU_SANDBOX_SECRET_KEY,
  DOKU_SANDBOX_MERCHANT_ID,
  DOKU_SANDBOX_TERMINAL_ID,
  DOKU_SANDBOX_POSTAL_CODE,
  DOKU_SANDBOX_PRIVATE_KEY_PATH,
  DOKU_SANDBOX_PUBLIC_KEY_PATH,
  DOKU_PROD_CLIENT_ID,
  DOKU_PROD_SECRET_KEY,
  DOKU_PROD_MERCHANT_ID,
  DOKU_PROD_TERMINAL_ID,
  DOKU_PROD_POSTAL_CODE,
  DOKU_PROD_PRIVATE_KEY_PATH,
  DOKU_PROD_PUBLIC_KEY_PATH,
} from '../config.js';

export function dokuSettings(mode = DOKU_MODE) {
  const live = mode === 'production';
  return {
    base: live ? 'https://api.doku.com' : 'https://api-sandbox.doku.com',
    clientId: live ? DOKU_PROD_CLIENT_ID : DOKU_SANDBOX_CLIENT_ID,
    secret: live ? DOKU_PROD_SECRET_KEY : DOKU_SANDBOX_SECRET_KEY,
    merchantId: live ? DOKU_PROD_MERCHANT_ID : DOKU_SANDBOX_MERCHANT_ID,
    terminalId: live ? DOKU_PROD_TERMINAL_ID : DOKU_SANDBOX_TERMINAL_ID,
    postalCode: live ? DOKU_PROD_POSTAL_CODE : DOKU_SANDBOX_POSTAL_CODE,
    keyPath: live ? DOKU_PROD_PRIVATE_KEY_PATH : DOKU_SANDBOX_PRIVATE_KEY_PATH,
    publicKeyPath: live ? DOKU_PROD_PUBLIC_KEY_PATH : DOKU_SANDBOX_PUBLIC_KEY_PATH,
  };
}

export function dokuConfiguration(mode = DOKU_MODE) {
  const s = dokuSettings(mode);
  const missing = Object.entries({ clientId: s.clientId, secret: s.secret, merchantId: s.merchantId, terminalId: s.terminalId, postalCode: s.postalCode, privateKey: s.keyPath }).filter(([, value]) => !value).map(([key]) => key);
  if (s.keyPath) {
    try { const key = createPrivateKey(readFileSync(s.keyPath)); if (key.asymmetricKeyType !== 'rsa') missing.push('rsaPrivateKey'); }
    catch { missing.push('readablePrivateKey'); }
  }
  if (s.terminalId && !/^[a-zA-Z0-9]{3,16}$/.test(s.terminalId)) missing.push('validTerminalId');
  if (s.postalCode && !/^\d{5}$/.test(s.postalCode)) missing.push('validPostalCode');
  if (!['sandbox', 'production'].includes(mode)) missing.push('activeMode');
  return { mode, ready: missing.length === 0, missing, merchantId: s.merchantId, terminalId: s.terminalId };
}
export function dokuReady() { return dokuConfiguration().ready; }

export function snapSignature(
  secret: string,
  path: string,
  token: string,
  body: unknown,
  timestamp: string
) {
  const digest = createHash('sha256')
    .update(JSON.stringify(body))
    .digest('hex');
  return createHmac('sha512', secret)
    .update(`POST:${path}:${token}:${digest}:${timestamp}`)
    .digest('base64');
}

let cachedToken: { token: string; expires: number } | undefined;
let pendingToken: Promise<string> | undefined;

export async function accessToken(): Promise<string> {
  if (cachedToken && cachedToken.expires > Date.now()) {
    return cachedToken.token;
  }
  if (pendingToken) return pendingToken;

  pendingToken = (async () => {
    const s = dokuSettings();
    if (!s.clientId || !s.keyPath) throw new Error('DOKU_AUTH_NOT_CONFIGURED');

    const time = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const privateKey = await readFile(s.keyPath);
    const signature = sign(
      'RSA-SHA256',
      Buffer.from(`${s.clientId}|${time}`),
      privateKey
    ).toString('base64');

    const res = await fetch(`${s.base}/authorization/v1/access-token/b2b`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CLIENT-KEY': s.clientId,
        'X-TIMESTAMP': time,
        'X-SIGNATURE': signature,
      },
      body: JSON.stringify({ grantType: 'client_credentials' }),
      signal: AbortSignal.timeout(12000),
    });

    const data = (await res.json()) as {
      accessToken?: string;
      expiresIn?: number;
      responseCode?: string;
    };

    if (!res.ok || data.responseCode !== '2007300' || !data.accessToken) {
      throw new Error(`DOKU_AUTH_FAILED_${data.responseCode || res.status}`);
    }

    cachedToken = {
      token: data.accessToken,
      expires: Date.now() + Math.max(1, (Number(data.expiresIn) || 900) - 60) * 1000,
    };
    return cachedToken.token;
  })();

  try {
    return await pendingToken;
  } finally {
    pendingToken = undefined;
  }
}

export interface DokuQrisResult {
  responseCode: string;
  responseMessage?: string;
  referenceNo?: string;
  partnerReferenceNo?: string;
  qrContent?: string;
  terminalId?: string;
  amount?: { value: number | string; currency: string };
  additionalInfo?: { validityPeriod?: string };
}

export interface DokuQueryResult {
  responseCode: string;
  responseMessage?: string;
  originalReferenceNo?: string;
  originalPartnerReferenceNo?: string;
  serviceCode?: string;
  latestTransactionStatus?: string; // '00' = Success, '03' = Pending, '04' = Failed, '05' = Expired
  transactionStatusDesc?: string;
  amount?: { value: number | string; currency: string };
  paidTime?: string;
}

export async function dokuRequest<T = any>(path: string, body: unknown): Promise<T> {
  if (!dokuReady()) throw new Error('DOKU_NOT_CONFIGURED');
  const s = dokuSettings();
  const token = await accessToken();
  const time = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const signature = snapSignature(s.secret, path, token, body, time);

  const res = await fetch(`${s.base}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      'X-PARTNER-ID': s.clientId,
      'X-EXTERNAL-ID': Date.now().toString() + BigInt('0x' + randomBytes(8).toString('hex')).toString().padStart(20, '0'),
      'X-TIMESTAMP': time,
      'X-SIGNATURE': signature,
      'CHANNEL-ID': 'H2H',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) throw new Error(`DOKU_HTTP_${res.status}`);
  const data = (await res.json()) as T;
  return data;
}

/** Generate SNAP QRIS */
export async function generateQris(
  orderId: string,
  amount: number,
  validityMinutes: number = 15
): Promise<DokuQrisResult> {
  const s = dokuSettings();
  const expiresAt = new Date(Date.now() + validityMinutes * 60 * 1000);
  const validityPeriod = expiresAt.toISOString().replace(/\.\d{3}Z$/, 'Z');

  const body = {
    partnerReferenceNo: orderId,
    amount: {
      value: `${amount.toFixed(2)}`,
      currency: 'IDR',
    },
    merchantId: s.merchantId,
    terminalId: s.terminalId,
    validityPeriod,
    additionalInfo: {
      postalCode: s.postalCode,
      feeType: '1',
    },
  };

  const result = await dokuRequest<DokuQrisResult>(
    '/snap-adapter/b2b/v1.0/qr/qr-mpm-generate',
    body
  );

  if (!result || result.responseCode !== '2004700' || !result.qrContent || !result.referenceNo) {
    throw new Error(result?.responseMessage || 'Gagal menghasilkan kode QRIS dari DOKU.');
  }

  return result;
}

/** Check QRIS Payment Status */
export async function checkQrisStatus(
  orderId: string,
  referenceNo?: string
): Promise<DokuQueryResult> {
  const s = dokuSettings();
  const body = {
    serviceCode: '47',
    originalPartnerReferenceNo: orderId,
    originalReferenceNo: referenceNo || orderId,
    merchantId: s.merchantId,
  };

  const result = await dokuRequest<DokuQueryResult>(
    '/snap-adapter/b2b/v1.0/qr/qr-mpm-query',
    body
  );

  return result;
}

/** Verify DOKU Webhook Notification */
export function verifyNotification(
  headers: Record<string, string | string[] | undefined>,
  path: string,
  body: unknown
): boolean {
  try {
    const s = dokuSettings();
    const time = String(headers['x-timestamp'] || '');
    const signature = String(headers['x-signature'] || '');
    const partnerId = String(headers['x-partner-id'] || '');
    const authHeader = String(headers['authorization'] || '');

    if (!dokuReady() || !partnerId || partnerId !== s.clientId || !/^Bearer \S+$/i.test(authHeader) || !signature) return false;
    const stamp = Date.parse(time);
    if (!Number.isFinite(stamp) || Math.abs(Date.now() - stamp) > 300000) return false;

    const token = authHeader.replace(/^Bearer\s+/i, '');
    const expected = Buffer.from(snapSignature(s.secret, path, token, body, time), 'base64');
    const actual = Buffer.from(signature, 'base64');

    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}
