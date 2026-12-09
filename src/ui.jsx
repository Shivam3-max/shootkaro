import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { I, useConfig, useMe, api, useToast, waLink } from './lib.jsx';
import { EditsStrip } from './site/Reel.jsx';

/** ShootKaro mark: a camera viewfinder with a record dot. */
export const BrandMark = ({ size = 32, dark = true }) => (
  <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" style={{ flex: 'none', display: 'block' }}>
    <rect width="40" height="40" rx="12" fill={dark ? '#111113' : '#fff'} />
    <g fill="none" stroke={dark ? '#fff' : '#111113'} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 16.5V13a3 3 0 0 1 3-3h3.5" /><path d="M23.5 10H27a3 3 0 0 1 3 3v3.5" />
      <path d="M30 23.5V27a3 3 0 0 1-3 3h-3.5" /><path d="M16.5 30H13a3 3 0 0 1-3-3v-3.5" />
    </g>
    <circle cx="20" cy="20" r="5.2" fill="#FF4F1F" />
  </svg>
);

export const Wordmark = ({ name }) => {
  const n = name || 'ShootKaro';
  const m = /^shoot\s?karo$/i.test(n);
  return <span className="wordmark">{m ? <>shoot<em>karo</em></> : n}</span>;
};

export const Logo = ({ to = '/', sub, size = 32 }) => (
  <Link to={to} className="logo" aria-label="Home">
    <BrandMark size={size} />
    <Wordmark name={useConfig()?.settings.brand_name} />
    {sub && <small>{sub}</small>}
  </Link>
);

export function Sheet({ open, onClose, children, wide, title }) {
  useEffect(() => {
    if (!open) return;
    const k = (e) => e.key === 'Escape' && onClose?.();
    document.addEventListener('keydown', k);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', k); document.body.style.overflow = ''; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={'sheet' + (wide ? ' wide' : '')} role="dialog" aria-modal="true">
        {title && (
          <div className="row between" style={{ marginBottom: 16 }}>
            <h3 style={{ fontSize: 21 }}>{title}</h3>
            <button className="btn ghost icon sm" onClick={onClose} aria-label="Close"><I.X size={20} /></button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

export const Field = ({ label, hint, children, style }) => (
  <label className="field" style={style}>
    {label && <span>{label}</span>}
    {children}
    {hint && <small>{hint}</small>}
  </label>
);

export const Spinner = () => <div className="loading"><div className="spin" /></div>;
export const Empty = ({ icon: Ic = I.Camera, title, children }) => (
  <div className="empty"><div className="ic"><Ic size={24} /></div><b style={{ color: 'var(--ink)' }}>{title}</b>{children && <div className="small mt">{children}</div>}</div>
);

/** Phone → OTP → verified. Used in booking checkout and the login page. */
export function OtpLogin({ role = 'customer', onDone, name, email, compact }) {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [dev, setDev] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const send = async (e) => {
    e?.preventDefault(); setErr(''); setBusy(true);
    try { const r = await api('/auth/otp', { method: 'POST', body: { phone, role } }); setSent(true); setDev(r.devCode || null); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const verify = async (e) => {
    e?.preventDefault(); setErr(''); setBusy(true);
    try { const r = await api('/auth/verify', { method: 'POST', body: { phone, code, role, name, email } }); onDone?.(r); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <form className="col" style={{ gap: 12 }} onSubmit={sent ? verify : send}>
      {!sent ? (
        <Field label={compact ? null : 'Mobile number'}>
          <div className="row" style={{ gap: 8 }}>
            <span className="input" style={{ width: 64, display: 'grid', placeItems: 'center', fontWeight: 600 }}>+91</span>
            <input className="input" inputMode="numeric" autoComplete="tel-national" maxLength={10} placeholder="10-digit mobile" value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))} autoFocus={!compact} />
          </div>
        </Field>
      ) : (
        <Field label={`Enter the 6-digit code sent to +91 ${phone}`}>
          <input className="input otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} autoFocus />
        </Field>
      )}
      {dev && <div className="note">Test mode — your code is <b>{dev}</b>. (Real SMS/WhatsApp is sent once an OTP provider is set.)</div>}
      {err && <div className="err">{err}</div>}
      <button className="btn block lg" disabled={busy || (sent ? code.length !== 6 : phone.length !== 10)}>
        {busy ? 'Please wait…' : sent ? 'Verify & continue' : 'Get OTP'}
      </button>
      {sent && <button type="button" className="btn ghost sm" onClick={() => { setSent(false); setCode(''); setDev(null); }}>Change number</button>}
    </form>
  );
}

export function DemoPay({ req, onResult }) {
  if (!req) return null;
  return (
    <Sheet open onClose={() => onResult(false)} title="Test payment">
      <p className="muted">Razorpay keys are not added yet, so this is a simulated payment for testing. On the live site the Razorpay window opens here.</p>
      <div className="card pad mt flat" style={{ background: '#f6f3ee' }}>
        <div className="row between"><span>{req.description}</span><b>₹{(req.amount / 100).toLocaleString('en-IN')}</b></div>
      </div>
      <div className="row mt">
        <button className="btn light grow" onClick={() => onResult(false)}>Fail / cancel</button>
        <button className="btn green grow" onClick={() => onResult(true)}>Pay successfully</button>
      </div>
    </Sheet>
  );
}

/** Promise-based demo payment hook. */
export function useDemoPay() {
  const [req, setReq] = useState(null);
  const ask = (o) => new Promise((resolve) => setReq({ ...o, resolve }));
  const el = <DemoPay req={req} onResult={(ok) => { req?.resolve(ok); setReq(null); }} />;
  return [ask, el];
}

// ---------------------------------------------------------------- public site chrome
export function SiteShell({ children, hideTabs }) {
  const { me } = useMe();
  const cfg = useConfig();
  const loc = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [loc.pathname]);
  useEffect(() => {
    document.body.classList.toggle('has-tabbar', !hideTabs);
    return () => document.body.classList.remove('has-tabbar');
  }, [hideTabs]);
  const wa = cfg.settings.whatsapp;
  return (
    <>
      <header className="topbar no-print">
        <div className="wrap">
          <Logo sub={cfg.settings.parent ? `by ${cfg.settings.parent}` : null} />
          <nav className="navlinks">
            <Link className="hide-m" to="/#packages">Prices</Link>
            <Link className="hide-m" to="/plans">Monthly plans</Link>
            <Link className="hide-m" to="/#edits">Our edits</Link>
            <Link className="hide-m" to="/join">Join as creator</Link>
            <Link className="hide-m" to={me ? '/my' : '/login'}>{me ? 'My bookings' : 'Log in'}</Link>
            <Link to="/book" className="btn sm accent">Book a shoot</Link>
          </nav>
        </div>
      </header>
      <main>{children}</main>
      {!hideTabs && (
        <nav className="tabbar no-print">
          <NavLink to="/" end className={({ isActive }) => (isActive ? 'on' : '')}><I.House size={22} />Home</NavLink>
          <NavLink to="/book" className={({ isActive }) => 'book ' + (isActive ? 'on' : '')}><span className="b"><I.Plus size={20} /></span>Book</NavLink>
          <NavLink to="/my" className={({ isActive }) => (isActive ? 'on' : '')}><I.CalendarCheck size={22} />Bookings</NavLink>
          {wa ? <a href={waLink(wa, 'Hi, I have a question about a shoot.')} target="_blank" rel="noreferrer"><I.MessageCircle size={22} />Help</a>
            : <NavLink to="/contact" className={({ isActive }) => (isActive ? 'on' : '')}><I.MessageCircle size={22} />Help</NavLink>}
        </nav>
      )}
    </>
  );
}

export function Footer({ noEdits }) {
  const { settings: s } = useConfig();
  return (
    <>
    {!noEdits && <section className="section no-print"><div className="wrap"><EditsStrip /></div></section>}
    <footer className="footer no-print">
      <div className="wrap">
        <div className="cols">
          <div>
            <Logo />
            <p style={{ marginTop: 12, maxWidth: 320 }}>{s.brand_tagline}</p>
            <p className="tiny" style={{ marginTop: 14, opacity: .6 }}>A {s.parent} company{s.gstin ? ` · GSTIN ${s.gstin}` : ''}</p>
          </div>
          <div><h4>Book</h4><Link to="/book">Book a shoot</Link><Link to="/#packages">Prices</Link><Link to="/plans">Monthly plans</Link><Link to="/events">All events</Link><Link to="/custom">Weddings & custom quotes</Link></div>
          <div><h4>Company</h4><Link to="/join">Become a creator partner</Link><Link to="/partner">Partner login</Link><Link to="/contact">Contact us</Link><Link to="/my">My bookings</Link></div>
          <div><h4>Policies</h4><Link to="/terms">Terms of service</Link><Link to="/privacy">Privacy policy</Link><Link to="/refunds">Cancellation & refunds</Link></div>
        </div>
        <p className="tiny" style={{ marginTop: 30, opacity: .5 }}>© {new Date().getFullYear()} {s.legal_name || s.parent}. Payments secured by Razorpay.</p>
      </div>
    </footer>
    </>
  );
}

export function useLogout(role, to = '/') {
  const toast = useToast();
  return async () => { await api(role === 'admin' ? '/admin/logout' : role === 'shooter' ? '/partner/logout' : '/auth/logout', { method: 'POST', body: { role } }); toast('Logged out'); window.location.href = to; };
}
