import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useConfig, api, inr, I, EvIcon, waLink } from '../lib.jsx';
import { SiteShell, Footer, Field, Empty } from '../ui.jsx';

function Doc({ title, children }) {
  const { settings: s } = useConfig();
  useEffect(() => { document.title = `${title} · ${s.brand_name}`; }, [title]);
  return (
    <SiteShell>
      <div className="wrap narrow" style={{ padding: '36px 20px' }}>
        <h1 style={{ fontSize: 34, fontWeight: 800 }}>{title}</h1>
        <div className="stack mt doc" style={{ color: 'var(--ink-3)' }}>{children}</div>
      </div>
      <Footer />
    </SiteShell>
  );
}

export function Terms() {
  const { settings: s } = useConfig();
  return (
    <Doc title="Terms of service">
      <p>These terms apply to bookings made on {s.brand_name}, a service operated by {s.legal_name || s.parent} (“we”, “us”). By booking, you agree to them.</p>
      <h3>The service</h3>
      <p>We send a photographer / videographer / reel creator (“creator”) to your venue for the hours you book, then edit and deliver the files listed in your package. Delivery is within {s.sla_hours} working hours ({s.work_start}–{s.work_end}) after the shoot ends, or {s.express_sla_hours} working hours with Express delivery.</p>
      <h3>Booking & payment</h3>
      <p>A booking is confirmed once payment (full or the advance of {inr(s.advance_amount)}) succeeds. With the advance option, the balance (including any extra time used on site) becomes due when the shoot is complete, and final files are released once it is paid. Prices are inclusive of applicable taxes.</p>
      <h3>Monthly plans</h3>
      <p>A monthly plan is paid in advance and runs for 30 days from payment. It includes the number of shoots shown for the plan; each one covers a standard plan shoot, and a bigger package or add-ons are paid separately. Shoots must be scheduled on dates inside the plan period, and unused shoots do not carry over. Plans do not renew automatically. A plan shoot cancelled at least {s.cancel_full_refund_hours} hours before it starts goes back to the plan; later cancellations use it up. Plan fees are non-refundable once a shoot has been booked on the plan, except where we cancel.</p>
      <h3>On the day</h3>
      <p>Share your 4-digit start code with the creator when they arrive. Please make sure the venue allows photography/videography and that drone use (if booked) is permitted at the location; we may skip drone shots where flying is not legally allowed, with a refund of that add-on. If the event runs past the booked time, extra hours are billed at the listed rate.</p>
      <h3>Content & usage</h3>
      <p>You own the delivered photos and videos for personal and business use. We may use non-sensitive clips in our portfolio only if you allow it; tell us anytime if you do not want this. Download links stay active for at least 30 days.</p>
      <h3>Revisions</h3>
      <p>{s.free_revisions} free revision per booking, requested within {s.revision_days} days of delivery. Re-shoots are not included.</p>
      <h3>Liability</h3>
      <p>Our liability is limited to the amount paid for the booking. We are not responsible for moments missed due to venue restrictions, power or lighting failures, or delays outside our control.</p>
      <p className="small muted">Contact: {s.support_email || 'support email'} {s.support_phone}</p>
    </Doc>
  );
}

export function Privacy() {
  const { settings: s } = useConfig();
  return (
    <Doc title="Privacy policy">
      <p>We collect only what we need to run your booking: your name, mobile number, email (optional), venue address and shoot notes.</p>
      <h3>How we use it</h3>
      <p>To confirm and deliver your booking, share your venue and contact with the creator assigned to your job, send booking updates, and issue invoices. Creators see your address and phone only after accepting your job.</p>
      <h3>Payments</h3>
      <p>Payments are processed by Razorpay. We never see or store your card, UPI PIN or bank details.</p>
      <h3>Your photos & videos</h3>
      <p>Raw and edited files are stored on secure cloud links shared only with you and our team. Creators must not keep or share client files.</p>
      <h3>Your choices</h3>
      <p>Ask us anytime to correct or delete your data at {s.support_email || 'our support email'}. We keep invoices as required by law.</p>
    </Doc>
  );
}

export function Refunds() {
  const { settings: s } = useConfig();
  return (
    <Doc title="Cancellation & refund policy">
      <ul>
        <li>Cancel <b>{s.cancel_full_refund_hours}+ hours</b> before the shoot: <b>100% refund</b> of the amount paid.</li>
        <li>Cancel <b>{s.cancel_half_refund_hours}–{s.cancel_full_refund_hours} hours</b> before: <b>50% refund</b>.</li>
        <li>Cancel less than <b>{s.cancel_half_refund_hours} hours</b> before, or no-show: no refund.</li>
        <li>Reschedule <b>once, free</b>, up to {s.reschedule_cutoff_hours} hours before the shoot (subject to availability).</li>
        <li>If we cannot provide a creator for your confirmed booking, you get a <b>full refund</b>.</li>
        <li>If we miss the delivery promise, write to us — we’ll make it right.</li>
      </ul>
      <p>Refunds go back to the original payment method within 5–7 working days of approval.</p>
    </Doc>
  );
}

export function Contact() {
  const { settings: s } = useConfig();
  return (
    <Doc title="Contact us">
      <p>We usually reply within an hour between {s.work_start} and {s.work_end}.</p>
      <div className="col">
        {s.whatsapp && <a className="bk" href={waLink(s.whatsapp, 'Hi!')} target="_blank" rel="noreferrer"><span className="ic"><I.MessageCircle /></span><div><b>WhatsApp</b><div className="small muted">+91 {s.whatsapp}</div></div></a>}
        {s.support_phone && <a className="bk" href={`tel:${s.support_phone}`}><span className="ic"><I.Phone /></span><div><b>Call</b><div className="small muted">{s.support_phone}</div></div></a>}
        {s.support_email && <a className="bk" href={`mailto:${s.support_email}`}><span className="ic"><I.Mail /></span><div><b>Email</b><div className="small muted">{s.support_email}</div></div></a>}
        {!s.whatsapp && !s.support_phone && !s.support_email && <LeadForm kind="contact" />}
      </div>
      {s.business_address && <p className="small muted">{s.business_address}</p>}
      {(s.whatsapp || s.support_phone || s.support_email) && <><h3>Or leave a message</h3><LeadForm kind="contact" /></>}
    </Doc>
  );
}

function LeadForm({ kind, preset = '' }) {
  const [f, setF] = useState({ name: '', phone: '', email: '', city: '', message: preset });
  const [done, setDone] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { setF((x) => ({ ...x, message: preset })); }, [preset]);
  if (done) return <div className="ok">Thanks! We’ll call you back shortly.</div>;
  return (
    <form className="card pad stack" onSubmit={async (e) => { e.preventDefault(); setErr(''); try { await api('/leads', { method: 'POST', body: { ...f, kind } }); setDone(true); } catch (x) { setErr(x.message); } }}>
      <div className="grid2">
        <Field label="Name"><input className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Mobile"><input className="input" required inputMode="numeric" maxLength={10} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value.replace(/\D/g, '') })} /></Field>
        <Field label="Email"><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="City"><input className="input" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></Field>
      </div>
      <Field label="Tell us about the event"><textarea className="textarea" rows={4} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></Field>
      {err && <div className="err">{err}</div>}
      <button className="btn lg">Send</button>
    </form>
  );
}

export function Custom() {
  const { events } = useConfig();
  const [p] = useSearchParams();
  const ev = events.find((e) => e.id === Number(p.get('event')));
  return (
    <Doc title="Custom quote">
      <p>Weddings, multi-day events, multiple venues, a team of creators or a monthly content plan for your brand — tell us what you need and we’ll send a quote within a few hours.</p>
      <LeadForm kind="custom" preset={ev ? `${ev.name}: ` : ''} />
    </Doc>
  );
}

export function AllEvents() {
  const { events } = useConfig();
  const nav = useNavigate();
  const cats = [...new Set(events.map((e) => e.category))];
  return (
    <SiteShell>
      <div className="wrap" style={{ padding: '30px 20px' }}>
        <h1 style={{ fontSize: 34, fontWeight: 800 }}>Every event we shoot</h1>
        <p className="muted">Don’t see yours? <Link className="link" to="/custom">Ask us</Link> — if there’s a camera involved, we’re in.</p>
        {cats.map((cat) => (
          <div key={cat} className="mt-l">
            <h3 style={{ fontSize: 20, marginBottom: 12 }}>{cat}</h3>
            <div className="events">
              {events.filter((e) => e.category === cat).map((e) => (
                <button key={e.id} className="ev" onClick={() => nav(e.quote_only ? `/custom?event=${e.id}` : `/book?event=${e.id}`)}>
                  <span className="ic"><EvIcon name={e.icon} /></span><b>{e.name}</b><span className="tiny muted">{e.blurb}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <Footer />
    </SiteShell>
  );
}

export const NotFound = () => (
  <SiteShell><div className="wrap"><Empty icon={I.CameraOff} title="Page not found"><Link className="link" to="/">Go home</Link></Empty></div></SiteShell>
);
