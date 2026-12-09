import { useEffect, useState } from 'react';
import { Routes, Route, NavLink, Link, useLocation } from 'react-router-dom';
import { useApi, api, I, useConfig } from '../lib.jsx';
import { Logo, Spinner, Field, useLogout } from '../ui.jsx';
import { Bookings, BookingDetail, NewBooking, CalendarView } from './Bookings.jsx';
import { Overview, Partners, PartnerDetail, Customers, Payments, Payouts, Reviews, Leads, Catalog, Settings, Subscriptions } from './More.jsx';

export default function Admin() {
  const { data, loading, reload } = useApi('/admin/me');
  const { settings: s } = useConfig();
  useEffect(() => { document.title = `Admin · ${s.brand_name}`; }, [s]);
  if (loading) return <Spinner />;
  if (!data?.admin) return <AdminLogin onDone={reload} />;
  return <Shell me={data} />;
}

function AdminLogin({ onDone }) {
  const [f, setF] = useState({ email: '', password: '' });
  const [err, setErr] = useState('');
  const submit = async (e) => {
    e.preventDefault(); setErr('');
    try { await api('/admin/login', { method: 'POST', body: f }); onDone(); } catch (x) { setErr(x.message); }
  };
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: 'var(--soft)', padding: 20 }}>
      <form onSubmit={submit} className="card pad stack" style={{ width: '100%', maxWidth: 380, padding: 28 }}>
        <Logo to="/admin" sub="Admin" />
        <h1 style={{ fontSize: 24, fontWeight: 800 }}>Team login</h1>
        <Field label="Email"><input className="input" type="email" autoComplete="username" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoFocus /></Field>
        <Field label="Password"><input className="input" type="password" autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
        {err && <div className="err">{err}</div>}
        <button className="btn lg block">Log in</button>
      </form>
    </div>
  );
}

function Shell({ me }) {
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const logout = useLogout('admin', '/admin');
  const { data: ov, reload } = useApi('/admin/overview');
  useEffect(() => { setOpen(false); }, [loc.pathname]);
  useEffect(() => { const t = setInterval(reload, 60000); return () => clearInterval(t); }, []);
  const k = ov?.kpi || {};
  const L = ({ to, icon: Ic, children, badge, end }) => (
    <NavLink to={to} end={end} className={({ isActive }) => (isActive ? 'on' : '')}><Ic size={18} />{children}{badge ? <span className="badge">{badge}</span> : null}</NavLink>
  );
  return (
    <div className="dash">
      <div className="mbar"><button onClick={() => setOpen(true)} aria-label="Menu"><I.Menu size={24} /></button><Logo to="/admin" /></div>
      {open && <div className="overlay" style={{ zIndex: 70 }} onClick={() => setOpen(false)} />}
      <aside className={'side' + (open ? ' open' : '')}>
        <Logo to="/admin" sub="Admin" />
        <L to="/admin" end icon={I.LayoutDashboard}>Overview</L>
        <L to="/admin/bookings" icon={I.CalendarCheck} badge={k.unassigned}>Bookings</L>
        <L to="/admin/calendar" icon={I.CalendarDays}>Calendar</L>
        <L to="/admin/new" icon={I.CirclePlus}>New booking</L>
        <div className="grp">People</div>
        <L to="/admin/partners" icon={I.Camera} badge={k.applications}>Creator partners</L>
        <L to="/admin/customers" icon={I.Users}>Customers</L>
        <L to="/admin/leads" icon={I.Inbox} badge={k.leads_new}>Leads & waitlist</L>
        <L to="/admin/reviews" icon={I.Star}>Reviews</L>
        <div className="grp">Money</div>
        <L to="/admin/plans" icon={I.Ticket}>Monthly plans</L>
        <L to="/admin/payments" icon={I.CreditCard} badge={k.refunds_pending}>Payments</L>
        <L to="/admin/payouts" icon={I.Wallet}>Partner payouts</L>
        <div className="grp">Setup</div>
        <L to="/admin/catalog" icon={I.Boxes}>Events & pricing</L>
        <L to="/admin/settings" icon={I.Settings}>Settings</L>
        <div style={{ marginTop: 'auto', paddingTop: 16 }}>
          <div className="tiny" style={{ padding: '0 10px 8px', opacity: .6 }}>{me.admin.email}<br />Payments: {me.payments.mode} · OTP: {me.otp}</div>
          <Link to="/" target="_blank" className="tiny"><I.ExternalLink size={16} /> Open website</Link>
          <button className="navb" onClick={logout}><I.LogOut size={18} /> Log out</button>
        </div>
      </aside>
      <main className="main">
        {me.payments.mode === 'demo' && <div className="note" style={{ marginBottom: 14 }}>Payments are in <b>test/demo mode</b> — add your Razorpay keys in the server <code>.env</code> to take real payments.</div>}
        {me.otp === 'console' && <div className="note" style={{ marginBottom: 14 }}>Login OTPs are not being sent by SMS/WhatsApp yet — set an OTP provider in <code>.env</code> before launch.</div>}
        <Routes>
          <Route index element={<Overview data={ov} />} />
          <Route path="bookings" element={<Bookings />} />
          <Route path="bookings/:code" element={<BookingDetail onChange={reload} />} />
          <Route path="new" element={<NewBooking />} />
          <Route path="calendar" element={<CalendarView />} />
          <Route path="partners" element={<Partners />} />
          <Route path="partners/:id" element={<PartnerDetail />} />
          <Route path="customers" element={<Customers />} />
          <Route path="leads" element={<Leads />} />
          <Route path="reviews" element={<Reviews />} />
          <Route path="payments" element={<Payments />} />
          <Route path="plans" element={<Subscriptions />} />
          <Route path="payouts" element={<Payouts />} />
          <Route path="catalog" element={<Catalog />} />
          <Route path="settings" element={<Settings me={me} />} />
        </Routes>
      </main>
    </div>
  );
}
