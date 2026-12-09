import crypto from 'node:crypto';

export const IS_PROD = process.env.NODE_ENV === 'production';
/** User-acceptance testing: production build, but demo payments and on-screen login codes (no Razorpay/MSG91 needed). */
export const IS_UAT = (process.env.APP_MODE || '').toLowerCase() === 'uat';
// In production a missing or short secret would let anyone forge login cookies, so the server refuses to start.
if (IS_PROD && (process.env.SESSION_SECRET || '').length < 32) {
  console.error('[auth] SESSION_SECRET must be set to a random value of at least 32 characters (e.g. `openssl rand -hex 48`). Refusing to start.');
  process.exit(1);
}
const SECRET = process.env.SESSION_SECRET || 'shootkaro-local-development-only-secret';

// ---------------------------------------------------------------- passwords
export function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64);
  return salt.toString('hex') + ':' + hash.toString('hex');
}
export function checkPassword(pw, stored) {
  if (!stored) return false;
  const [salt, hash] = stored.split(':');
  const test = crypto.scryptSync(pw, Buffer.from(salt, 'hex'), 64);
  return crypto.timingSafeEqual(test, Buffer.from(hash, 'hex'));
}

// ---------------------------------------------------------------- session tokens
export function signToken(payload, days = 30) {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Date.now() + days * 864e5 })).toString('base64url');
  return body + '.' + crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
}
export function readToken(token) {
  if (!token || typeof token !== 'string') return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const good = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    return p.exp > Date.now() ? p : null;
  } catch { return null; }
}
export function cookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
export const COOKIE = { customer: 'sk_c', shooter: 'sk_s', admin: 'sk_a' };
export function setSession(res, role, payload) {
  const days = role === 'admin' ? 7 : 60;
  const v = signToken({ role, ...payload }, days);
  res.append('Set-Cookie', `${COOKIE[role]}=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${days * 86400}${IS_PROD ? '; Secure' : ''}`);
}
export function clearSession(res, role) {
  res.append('Set-Cookie', `${COOKIE[role]}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}
export function sessionOf(req, role) {
  const p = readToken(cookies(req)[COOKIE[role]]);
  return p && p.role === role ? p : null;
}

// ---------------------------------------------------------------- phone + OTP
export function normPhone(p) {
  const d = String(p || '').replace(/\D/g, '');
  const ten = d.length === 12 && d.startsWith('91') ? d.slice(2) : d.length === 11 && d.startsWith('0') ? d.slice(1) : d;
  return /^[6-9]\d{9}$/.test(ten) ? ten : null;
}
export const otpHash = (phone, role, code) => crypto.createHmac('sha256', SECRET).update(`${phone}:${role}:${code}`).digest('hex');

/**
 * Sends a login OTP. Provider is chosen by OTP_PROVIDER:
 *  - msg91            : MSG91_AUTHKEY + MSG91_TEMPLATE_ID (DLT-approved OTP template)
 *  - twilio_whatsapp  : TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN + TWILIO_WHATSAPP_FROM
 *  - console (default): printed in the server log; in development it is also returned to the browser.
 */
export async function sendOtp(phone, code, brand) {
  const provider = process.env.OTP_PROVIDER || 'console';
  if (provider === 'msg91') {
    const url = `https://control.msg91.com/api/v5/otp?template_id=${encodeURIComponent(process.env.MSG91_TEMPLATE_ID)}&mobile=91${phone}&otp=${code}`;
    const r = await fetch(url, { method: 'POST', headers: { authkey: process.env.MSG91_AUTHKEY, 'content-type': 'application/json' }, body: '{}' });
    if (!r.ok) throw new Error('Could not send OTP (MSG91 ' + r.status + ')');
    return { sent: true };
  }
  if (provider === 'twilio_whatsapp') {
    const sid = process.env.TWILIO_ACCOUNT_SID;
    const body = new URLSearchParams({
      From: process.env.TWILIO_WHATSAPP_FROM,
      To: `whatsapp:+91${phone}`,
      Body: `${code} is your ${brand} login code. It expires in 10 minutes. Do not share it with anyone.`,
    });
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST', body,
      headers: { Authorization: 'Basic ' + Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64') },
    });
    if (!r.ok) throw new Error('Could not send OTP (WhatsApp ' + r.status + ')');
    return { sent: true };
  }
  console.log(`[otp] ${phone} → ${code}`);
  return { sent: true, devCode: IS_PROD && !IS_UAT ? undefined : code };
}
