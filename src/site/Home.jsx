import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useConfig, inr, I, EvIcon, istToday, addDays, api, useToast } from '../lib.jsx';
import { SiteShell, Footer } from '../ui.jsx';
import { Reel, EditsStrip } from './Reel.jsx';
import { PlanCards } from './Plans.jsx';

export default function Home() {
  const cfg = useConfig();
  const { settings: s, events, packages, cities, showcase, reviews, plans = [] } = cfg;
  const nav = useNavigate();
  const loc = useLocation();
  const live = cities.filter((c) => c.status === 'live');
  const popular = events.filter((e) => e.popular && !e.quote_only);
  const [q, setQ] = useState({ event: popular[0]?.id || events[0]?.id, city: live[0]?.id || '', date: addDays(istToday(), 1) });
  const [reel, setReel] = useState(0);

  useEffect(() => { document.title = `${s.brand_name} — Event photos, videos & reels in ${s.sla_hours} hours`; }, [s]);
  useEffect(() => {
    if (!showcase.length) return;
    const t = setInterval(() => setReel((r) => (r + 1) % showcase.length), 4000);
    return () => clearInterval(t);
  }, [showcase.length]);
  useEffect(() => {
    if (loc.hash) setTimeout(() => document.getElementById(loc.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }), 50);
  }, [loc.hash]);

  const go = (extra = {}) => {
    const p = new URLSearchParams({ ...(q.event && { event: q.event }), ...(q.city && { city: q.city }), ...(q.date && { date: q.date }), ...extra });
    nav('/book?' + p.toString());
  };
  const from = Math.min(...packages.map((p) => p.price));

  return (
    <SiteShell>
      {/* HERO — white, minimal, app-like */}
      <section className="h2">
        <div className="wrap h2-grid">
          <div className="h2-copy">
            <div className="h2-live"><span className="rec" /> Live in {live.map((c) => c.name).join(' · ')}</div>
            <h1>Book a shoot.<br />Get your edits in <span className="hl">{s.sla_hours} hours.</span></h1>
            <p className="h2-lead">Photographer, videographer and reel editor for any event. Fixed prices from {inr(from)}.</p>

            <div className="sbar" role="search">
              <label className="sbar-f grow2">
                <span>Occasion</span>
                <select value={q.event} onChange={(e) => setQ({ ...q, event: e.target.value })}>
                  {['Celebrations', 'Wedding & Rituals', 'Corporate & Brand', 'Portraits & Personal', 'Community & Culture'].map((cat) => (
                    <optgroup key={cat} label={cat}>{events.filter((e) => e.category === cat).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</optgroup>
                  ))}
                </select>
              </label>
              <label className="sbar-f">
                <span>City</span>
                <select value={q.city} onChange={(e) => setQ({ ...q, city: e.target.value })}>{live.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
              </label>
              <label className="sbar-f sdate">
                <span>Date</span>
                <input type="date" min={istToday()} max={addDays(istToday(), s.booking_window_days)} value={q.date} onChange={(e) => setQ({ ...q, date: e.target.value })} />
              </label>
              <button className="btn accent sbar-go" onClick={() => go()}><I.Search size={18} /> <span>Check slots</span></button>
            </div>

            <div className="h2-trust">
              <span><I.BadgeCheck size={16} /> Verified creators</span>
              <span><I.IndianRupee size={16} /> No hidden charges</span>
              <span><I.RefreshCw size={16} /> {s.free_revisions} free revision</span>
            </div>
          </div>

          {showcase.length > 0 && (
            <div className="h2-visual" aria-hidden="true">
              <div className="h2-blob" />
              <div className="hero-phone"><Reel item={showcase[reel]} big active={reel % 3} /></div>
              <div className="h2-chip c1"><span className="dot" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}><I.Check size={14} strokeWidth={3} /></span><div><b>Delivered</b><small>{s.sla_hours} hrs after the shoot</small></div></div>
              <div className="h2-chip c2"><span className="dot" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}><I.Clapperboard size={14} /></span><div><b>3 reels · 150 photos</b><small>Full-day package</small></div></div>
            </div>
          )}
        </div>

        {/* quick categories, app style */}
        <div className="wrap">
          <div className="qcats">
            {popular.slice(0, 7).map((e) => (
              <button key={e.id} className="qcat" onClick={() => nav(`/book?event=${e.id}`)}>
                <span className="qi"><EvIcon name={e.icon} size={22} /></span>
                <span>{e.name.replace(' / Instagram content', '').replace(' / conference', '')}</span>
              </button>
            ))}
            <Link to="/book" className="qcat"><span className="qi more"><I.LayoutGrid size={22} /></span><span>All {events.length} events</span></Link>
          </div>
        </div>
      </section>

      {/* PACKAGES */}
      <section className="section" id="packages">
        <div className="wrap">
          <div className="section-head">
            <div><div className="eyebrow">Simple pricing</div><h2>Pay by the hour. Everything edited.</h2>
              <p>One price covers the creator, editing and delivery. No hidden charges.</p></div>
          </div>
          <div className="pkgs">
            {packages.map((p) => (
              <div key={p.id} className={'pkg' + (p.popular ? ' pop' : '')}>
                {p.popular ? <span className="pill accent tag">Most booked</span> : null}
                <div>
                  <div className="bold" style={{ fontSize: 17 }}>{p.name}</div>
                  <div className="muted small">{p.hours} {p.hours === 1 ? 'hour' : 'hours'} · {p.tagline}</div>
                </div>
                <div className="price">{inr(p.price)}</div>
                <ul>{p.deliverables.map((d) => <li key={d}><I.Check size={16} strokeWidth={2.5} />{d}</li>)}</ul>
                <button className={'btn block ' + (p.popular ? 'accent' : 'light')} style={{ marginTop: 'auto' }} onClick={() => go({ pkg: p.id })}>Book {p.name}</button>
              </div>
            ))}
          </div>
          <p className="small muted mt center">
            Add-ons: extra hour {inr(cfg.addons.find((a) => a.code === 'extra_hour')?.price)} · second creator · drone · express {s.express_sla_hours}-hr delivery.
            &nbsp;Big wedding or multi-day? <Link to="/custom" className="link">Get a custom quote</Link>
          </p>
        </div>
      </section>

      {plans.length > 0 && (
        <section className="section" id="plans">
          <div className="wrap">
            <div className="section-head">
              <div><div className="eyebrow">Monthly plans</div><h2>Shoot every week. Pay once a month.</h2>
                <p>For brands, cafés and creators who need fresh content all the time. Each shoot is a full {plans[0]?.package?.name} shoot.</p></div>
            </div>
            <PlanCards plans={plans} onPick={() => nav('/plans')} />
            <p className="small muted mt center"><Link to="/plans" className="link">How plans work</Link></p>
          </div>
        </section>
      )}

      {/* EDITS */}
      <section className="section" id="edits"><div className="wrap"><EditsStrip sub="Tell us your style while booking — or send a reel you love and we’ll match it. Tap to watch with sound." /></div></section>

      {/* HOW */}
      <section className="section">
        <div className="wrap">
          <div className="section-head"><div><div className="eyebrow">How it works</div><h2>Booked in a minute. Posted by tomorrow.</h2></div></div>
          <div className="steps">
            {[
              ['Book in 60 seconds', `Choose your event, hours and time. Pay online — in full, or ${inr(s.advance_amount)} now and the rest after the shoot.`],
              ['Your creator arrives', 'A verified creator is assigned and shared with you. They start the shoot only after you share your 4-digit start code.'],
              [`Delivered in ${s.sla_hours} working hours`, 'Edited reels, photos and films land in your bookings page — download, share, post. One revision is free.'],
            ].map(([t, d], i) => (
              <div className="stepc" key={t}><div className="n">{i + 1}</div><h3>{t}</h3><p className="muted">{d}</p></div>
            ))}
          </div>
          <div className="promise mt">
            {[
              [I.Timer, `${s.sla_hours}-hour delivery`, `Counted in working hours (${s.work_start}–${s.work_end}). Need it faster? Add express.`],
              [I.ShieldCheck, 'Verified creators', 'Every creator is interviewed, portfolio-checked and ID-verified before their first job.'],
              [I.Wallet, 'Fixed, honest prices', 'The price you see is what you pay. GST-ready invoice for every booking.'],
              [I.HardDriveDownload, 'All raw files too', 'Besides the edits, you get every raw photo and clip on a download link.'],
            ].map(([Ic, t, d]) => <div key={t}><Ic size={22} /><b>{t}</b><p className="small muted">{d}</p></div>)}
          </div>
        </div>
      </section>

      {/* REVIEWS (only real ones) */}
      {reviews.length > 0 && (
        <section className="section">
          <div className="wrap">
            <div className="section-head"><div><div className="eyebrow">Reviews</div><h2>From recent shoots</h2></div></div>
            <div className="reels" style={{ gridAutoColumns: 'minmax(280px, 340px)' }}>
              {reviews.map((r, i) => (
                <div className="card pad" key={i} style={{ scrollSnapAlign: 'start' }}>
                  <div style={{ color: 'var(--accent)' }}>{'★'.repeat(r.rating)}<span style={{ color: 'var(--line-2)' }}>{'★'.repeat(5 - r.rating)}</span></div>
                  <p style={{ marginTop: 8 }}>{r.text}</p>
                  <p className="small muted mt">{r.name} · {r.event}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* FAQ */}
      <section className="section">
        <div className="wrap narrow">
          <div className="section-head"><div><div className="eyebrow">Questions</div><h2>Good to know</h2></div></div>
          <div className="faq">
            {[
              ['What exactly do I get?', 'Edited reels, edited photos and a highlight video (as per your package), plus every raw photo and clip. Everything comes as download links in your bookings page.'],
              [`Is it really ${s.sla_hours} hours?`, `Yes — ${s.sla_hours} working hours from when the shoot ends. Working hours are ${s.work_start}–${s.work_end}, every day. So an evening party is usually delivered by the next evening.`],
              ['What camera do creators use?', 'A mirrorless camera for photos and video plus a flagship phone and gimbal for reels. Add the cinema kit for full-frame cameras and lights.'],
              ['Can I pay only part now?', s.allow_advance ? `Yes. Pay ${inr(s.advance_amount)} to confirm and the rest once your shoot is complete. Edited files unlock when the balance is paid.` : 'Full payment confirms your booking.'],
              ['What if the event runs longer?', 'Your creator can stay on. Extra time is charged per hour and added to your balance — you’ll see it in your bookings page.'],
              ['Can I cancel or reschedule?', `Reschedule free once, up to ${s.reschedule_cutoff_hours} hours before. Cancel ${s.cancel_full_refund_hours}+ hours before for a full refund, ${s.cancel_half_refund_hours}–${s.cancel_full_refund_hours} hours before for 50%.`],
            ].map(([qq, a]) => <details key={qq}><summary>{qq}</summary><p>{a}</p></details>)}
          </div>
        </div>
      </section>

      <Waitlist />

      <section className="section">
        <div className="wrap">
          <div className="cta-band">
            <div>
              <h2>Shoot photos or reels? Earn with every event.</h2>
              <p className="muted" style={{ marginTop: 8 }}>Join as a creator partner — we bring the bookings, you bring the camera. Fixed pay per event, paid weekly.</p>
            </div>
            <Link to="/join" className="btn lg">Join as a creator <I.ArrowRight size={18} /></Link>
          </div>
        </div>
      </section>
      <Footer noEdits />
    </SiteShell>
  );
}

function Waitlist() {
  const { cities } = useConfig();
  const soon = useMemo(() => cities.filter((c) => c.status !== 'live'), [cities]);
  const toast = useToast();
  const [f, setF] = useState({ name: '', phone: '', city: '' });
  const [done, setDone] = useState(false);
  if (!soon.length) return null;
  const submit = async (e) => {
    e.preventDefault();
    try { await api('/leads', { method: 'POST', body: { ...f, kind: 'waitlist' } }); setDone(true); }
    catch (x) { toast(x.message, true); }
  };
  return (
    <section className="section" id="waitlist">
      <div className="wrap">
        <div className="card pad" style={{ padding: 26 }}>
          <div className="row between wrapx" style={{ alignItems: 'flex-start', gap: 20 }}>
            <div style={{ maxWidth: 420 }}>
              <h3 style={{ fontSize: 22 }}>Not in your city yet?</h3>
              <p className="muted small" style={{ marginTop: 6 }}>Coming soon to {soon.slice(0, 6).map((c) => c.name).join(', ')} and more. Leave your number — we’ll message you on launch day.</p>
            </div>
            {done ? <div className="ok">Thanks! You’re on the list.</div> : (
              <form onSubmit={submit} className="row wrapx" style={{ gap: 8, flex: 1, justifyContent: 'flex-end' }}>
                <input className="input sm" style={{ width: 150 }} placeholder="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
                <input className="input sm" style={{ width: 150 }} placeholder="Mobile" inputMode="numeric" maxLength={10} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value.replace(/\D/g, '') })} required />
                <select className="select sm" style={{ width: 150 }} value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} required>
                  <option value="">City</option>{soon.map((c) => <option key={c.id}>{c.name}</option>)}<option>Other</option>
                </select>
                <button className="btn sm">Notify me</button>
              </form>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
