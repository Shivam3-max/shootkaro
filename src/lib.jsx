import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import * as I from 'lucide-react';

// ---------------------------------------------------------------- API
export async function api(path, { method = 'GET', body } = {}) {
  const r = await fetch('/api' + path, {
    method, credentials: 'same-origin',
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || 'Something went wrong. Please try again.'), { status: r.status });
  return data;
}

export function useApi(path, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const load = useCallback(() => {
    if (!path) return;
    setState((s) => ({ ...s, loading: true }));
    api(path).then((data) => setState({ data, error: null, loading: false }))
      .catch((error) => setState({ data: null, error, loading: false }));
  }, [path]);
  useEffect(load, [load, ...deps]);
  return { ...state, reload: load, setData: (fn) => setState((s) => ({ ...s, data: typeof fn === 'function' ? fn(s.data) : fn })) };
}

// ---------------------------------------------------------------- app config (catalogue + settings)
const ConfigCtx = createContext(null);
export function ConfigProvider({ children }) {
  const [cfg, setCfg] = useState(null);
  const [err, setErr] = useState(null);
  useEffect(() => { api('/config').then(setCfg).catch(setErr); }, []);
  if (err) return <div className="loading"><p className="muted">Could not load. Please refresh.</p></div>;
  if (!cfg) return <div className="loading"><div className="spin" /></div>;
  return <ConfigCtx.Provider value={cfg}>{children}</ConfigCtx.Provider>;
}
export const useConfig = () => useContext(ConfigCtx);

// ---------------------------------------------------------------- customer session
const MeCtx = createContext(null);
export function MeProvider({ children }) {
  const [me, setMe] = useState(undefined);
  const refresh = useCallback(() => api('/me').then((d) => setMe(d.customer)).catch(() => setMe(null)), []);
  useEffect(() => { refresh(); }, [refresh]);
  return <MeCtx.Provider value={{ me, setMe, refresh }}>{children}</MeCtx.Provider>;
}
export const useMe = () => useContext(MeCtx);

// ---------------------------------------------------------------- toast
const ToastCtx = createContext(() => {});
export function ToastProvider({ children }) {
  const [t, setT] = useState(null);
  const show = useCallback((msg, bad = false) => {
    setT({ msg, bad, id: Date.now() });
  }, []);
  useEffect(() => { if (!t) return; const h = setTimeout(() => setT(null), 3200); return () => clearTimeout(h); }, [t]);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {t && <div className={'toast' + (t.bad ? ' bad' : '')} role="status">{t.msg}</div>}
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

// ---------------------------------------------------------------- formatting
export const inr = (n) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
const D = (s) => new Date(s.length === 10 ? s + 'T12:00:00+05:30' : s);
export const fmtDate = (s, opts = {}) => (s ? D(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: opts.year ? 'numeric' : undefined, weekday: opts.weekday ? 'short' : undefined, timeZone: 'Asia/Kolkata' }) : '');
export const fmtDT = (s) => (s ? new Date(s).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : '');
export const fmtTime = (hhmm) => {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
export const endTime = (hhmm, hours) => {
  const [h, m] = hhmm.split(':').map(Number);
  const t = h * 60 + m + hours * 60;
  return fmtTime(`${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`);
};
export const istToday = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
export const addDays = (ymd, n) => new Date(new Date(ymd + 'T12:00:00Z').getTime() + n * 864e5).toISOString().slice(0, 10);
export const ago = (iso) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return 'just now'; if (m < 60) return m + 'm ago';
  const h = Math.round(m / 60); if (h < 24) return h + 'h ago';
  return Math.round(h / 24) + 'd ago';
};
export const until = (iso) => {
  const m = Math.round((new Date(iso).getTime() - Date.now()) / 60000);
  const a = Math.abs(m); const txt = a < 60 ? a + 'm' : a < 1440 ? Math.floor(a / 60) + 'h ' + (a % 60) + 'm' : Math.round(a / 1440) + 'd';
  return m < 0 ? txt + ' overdue' : txt + ' left';
};
export const waLink = (phone, text = '') => `https://wa.me/${String(phone || '').replace(/\D/g, '').replace(/^(\d{10})$/, '91$1')}${text ? '?text=' + encodeURIComponent(text) : ''}`;
/** Only http(s) links may become an href — blocks javascript:/data: links typed by users. */
export const safeUrl = (u) => {
  const s = String(u || '').trim();
  if (!s) return undefined;
  const full = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : 'https://' + s;
  return /^https?:\/\//i.test(full) ? full : undefined;
};
export const telLink = (phone) => 'tel:+91' + String(phone || '').replace(/\D/g, '').slice(-10);

export function icsFor(b, brand) {
  const start = new Date(`${b.date}T${b.start_time}:00+05:30`);
  const end = new Date(start.getTime() + (b.total_hours || b.hours) * 3600000);
  const f = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ShootKaro//EN', 'BEGIN:VEVENT', `UID:${b.code}@shootkaro`, `DTSTAMP:${f(new Date())}`,
    `DTSTART:${f(start)}`, `DTEND:${f(end)}`, `SUMMARY:${brand} shoot — ${b.event?.name || ''}`, `LOCATION:${(b.address || b.area || '').replace(/[,;]/g, ' ')}`,
    `DESCRIPTION:Booking ${b.code}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  a.download = `${b.code}.ics`; a.click();
}

// ---------------------------------------------------------------- Razorpay checkout
let rzpLoading;
function loadRzp() {
  if (window.Razorpay) return Promise.resolve();
  rzpLoading ||= new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = res; s.onerror = () => { rzpLoading = null; rej(new Error('Could not load the payment window. Check your connection.')); };
    document.body.appendChild(s);
  });
  return rzpLoading;
}
/** Opens checkout for a booking. Resolves with the updated booking, rejects on failure/dismiss. */
export async function payBooking(code, { onDemo } = {}) {
  return (await checkoutOrder(`/my/bookings/${code}/pay`, onDemo)).booking;
}
/** Pay for a monthly plan; resolves with the activated subscription. */
export async function paySubscription(code, { onDemo } = {}) {
  return (await checkoutOrder(`/my/subscriptions/${code}/pay`, onDemo)).subscription;
}
async function checkoutOrder(path, onDemo) {
  const o = await api(path, { method: 'POST' });
  if (o.demo) {
    const ok = await onDemo(o);
    if (!ok) throw new Error('Payment cancelled');
    return api('/payments/verify', { method: 'POST', body: { order_id: o.order_id, payment_id: 'pay_demo_' + Date.now(), signature: 'demo' } });
  }
  await loadRzp();
  return new Promise((resolve, reject) => {
    const rz = new window.Razorpay({
      key: o.key, order_id: o.order_id, amount: o.amount, currency: o.currency, name: o.name, description: o.description, prefill: o.prefill,
      theme: { color: '#0E0E10' },
      handler: (r) => api('/payments/verify', { method: 'POST', body: { order_id: r.razorpay_order_id, payment_id: r.razorpay_payment_id, signature: r.razorpay_signature } })
        .then(resolve).catch(reject),
      modal: { ondismiss: () => reject(new Error('Payment cancelled')) },
    });
    rz.on('payment.failed', (r) => reject(new Error(r.error?.description || 'Payment failed')));
    rz.open();
  });
}

// ---------------------------------------------------------------- icons
const ICONS = {
  cake: I.Cake, 'party-popper': I.PartyPopper, baby: I.Baby, heart: I.Heart, sparkles: I.Sparkles, music: I.Music, coffee: I.Coffee,
  users: I.Users, award: I.Award, flame: I.Flame, camera: I.Camera, gem: I.Gem, flower: I.Flower, mic: I.Mic, 'heart-handshake': I.HeartHandshake,
  crown: I.Crown, gift: I.Gift, sun: I.Sun, home: I.House, 'flame-kindling': I.FlameKindling, presentation: I.Presentation, 'building-2': I.Building2,
  rocket: I.Rocket, contact: I.Contact, clapperboard: I.Clapperboard, package: I.Package, utensils: I.Utensils, 'key-round': I.KeyRound,
  dumbbell: I.Dumbbell, video: I.Video, 'flower-2': I.Flower2, aperture: I.Aperture, 'graduation-cap': I.GraduationCap, 'user-round': I.UserRound,
  school: I.School, guitar: I.Guitar, trophy: I.Trophy, landmark: I.Landmark, 'hand-heart': I.HandHeart,
};
export const EvIcon = ({ name, size = 20, ...p }) => { const C = ICONS[name] || I.Camera; return <C size={size} strokeWidth={1.9} {...p} />; };
export { I };

export const STATUS_PILL = (s, label) => <span className={`pill st-${s}`}>{label || s}</span>;
