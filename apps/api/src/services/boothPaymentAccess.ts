import jwt from 'jsonwebtoken';
import {
  JWT_SECRET,
  DOKU_MODE,
  MIDTRANS_IS_PRODUCTION,
  PAYMENT_GATEWAY,
} from '../config.js';
import { prisma } from '../prisma.js';

export type PaymentGatewayId = 'DOKU' | 'MIDTRANS';

export function expectedProviderForGateway(gateway: PaymentGatewayId): string {
  if (gateway === 'MIDTRANS') {
    return MIDTRANS_IS_PRODUCTION ? 'MIDTRANS_PRODUCTION' : 'MIDTRANS_SANDBOX';
  }
  return `DOKU_${DOKU_MODE.toUpperCase()}`;
}

export function activeDefaultGateway(): PaymentGatewayId {
  return PAYMENT_GATEWAY === 'doku' ? 'DOKU' : 'MIDTRANS';
}

export const paymentProvider = () => expectedProviderForGateway(activeDefaultGateway());

export function gatewayFromProvider(provider: string): PaymentGatewayId {
  return provider.startsWith('MIDTRANS') ? 'MIDTRANS' : 'DOKU';
}

export function issuePaymentTicket(sessionId: string, eventId: string) {
  return jwt.sign({ sessionId, eventId, purpose: 'booth-payment' }, JWT_SECRET, { expiresIn: '6h' });
}

export function readPaymentTicket(token: unknown, sessionId: string) {
  if (typeof token !== 'string') return null;
  try {
    const data = jwt.verify(token, JWT_SECRET) as jwt.JwtPayload;
    return data.purpose === 'booth-payment' && data.sessionId === sessionId && typeof data.eventId === 'string' ? data : null;
  } catch { return null; }
}

let runtimeOperatorPin: string | null = null;

export function getActiveOperatorPin(): string {
  return (runtimeOperatorPin || process.env.BOOTH_OPERATOR_PIN || '1234').trim();
}

export function setActiveOperatorPin(pin: string): void {
  const clean = pin.trim();
  if (clean.length >= 4 && clean.length <= 16) {
    runtimeOperatorPin = clean;
  }
}

export function isAuthorizedBoothProvider(provider: string): boolean {
  return (
    provider === paymentProvider() ||
    provider === 'OPERATOR_CASH' ||
    provider === 'OPERATOR_VOUCHER'
  );
}

// Re-check on the server even if the kiosk skips the payment screen.
export async function hasRequiredBoothPayment(sessionId: string, eventId: string) {
  const settings = await prisma.boothSetting.findUnique({ where: { id: 'default' } });
  if (!settings?.isPaid) return true;
  const payment = await prisma.boothPayment.findUnique({ where: { sessionId } });
  if (!payment || payment.status !== 'PAID' || payment.eventId !== eventId || payment.currency !== 'IDR') {
    return false;
  }
  if (payment.provider === 'OPERATOR_VOUCHER') {
    return payment.amount >= 0;
  }
  if (payment.provider === 'OPERATOR_CASH') {
    return payment.amount >= 1000;
  }
  return payment.provider === paymentProvider() && payment.amount >= 1000;
}
