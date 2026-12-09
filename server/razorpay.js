import crypto from 'node:crypto';
import { IS_PROD, IS_UAT } from './auth.js';

const KEY_ID = process.env.RAZORPAY_KEY_ID || '';
const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || '';
const WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET || '';

/** Without keys the app runs in demo mode (local testing and APP_MODE=uat only — refused in real production). */
export const rzp = {
  configured: Boolean(KEY_ID && KEY_SECRET),
  keyId: KEY_ID,
  live: KEY_ID.startsWith('rzp_live_'),
  demo: !(KEY_ID && KEY_SECRET) && (!IS_PROD || IS_UAT),
};

async function call(method, path, body) {
  const r = await fetch('https://api.razorpay.com/v1' + path, {
    method,
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString('base64'),
      'content-type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data?.error?.description || `Razorpay error ${r.status}`);
  return data;
}

export async function createOrder({ amount, receipt, notes }) {
  if (rzp.configured) return call('POST', '/orders', { amount: amount * 100, currency: 'INR', receipt, notes });
  if (rzp.demo) return { id: 'order_demo_' + crypto.randomBytes(7).toString('hex'), amount: amount * 100, demo: true };
  throw new Error('Payments are not configured. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.');
}

export function verifySignature(orderId, paymentId, signature) {
  if (!rzp.configured) return rzp.demo && signature === 'demo';
  const good = crypto.createHmac('sha256', KEY_SECRET).update(`${orderId}|${paymentId}`).digest('hex');
  return typeof signature === 'string' && signature.length === good.length &&
    crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(good));
}

export function verifyWebhook(rawBody, signature) {
  if (!WEBHOOK_SECRET || !signature) return false;
  const good = crypto.createHmac('sha256', WEBHOOK_SECRET).update(rawBody).digest('hex');
  return signature.length === good.length && crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(good));
}

export async function fetchPayment(paymentId) {
  if (!rzp.configured) return null;
  return call('GET', `/payments/${paymentId}`);
}

export async function refund(paymentId, amount, notes) {
  if (!rzp.configured) {
    if (rzp.demo) return { id: 'rfnd_demo_' + crypto.randomBytes(6).toString('hex'), amount: amount * 100 };
    throw new Error('Payments are not configured.');
  }
  return call('POST', `/payments/${paymentId}/refund`, { amount: amount * 100, notes });
}
