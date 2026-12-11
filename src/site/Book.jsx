import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { useConfig, useMe, api, inr, I, EvIcon, istToday, addDays, fmtTime, endTime, fmtDate, payBooking, useToast } from '../lib.jsx';
import { SiteShell, Field, OtpLogin, useDemoPay } from '../ui.jsx';
import { EditsStrip } from './Reel.jsx';

const STEPS = ['Occasion', 'Package', 'When & where', 'Your brief', 'Pay'];
const STYLES = ['Cinematic', 'Trendy reels', 'Candid & natural', 'Clean corporate', 'Fun & colourful', 'Match my reference'];
const KEY = 'sk_booking_draft';
const CAT_ICON = { Celebrations: I.PartyPopper, 'Wedding & Rituals': I.Heart, 'Corporate & Brand': I.Building2, 'Portraits & Personal': I.UserRound, 'Community & Culture': I.Users };

export default function Book() {
  const cfg = useConfig();
  const { settings: s, events, packages, addons: addonList, cities, plans = [] } = cfg;
  const { me, setMe } = useMe();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const [askDemo, demoEl] = useDemoPay();
  const live = cities.filter((c) => c.status === 'live');

  const [f, setF] = useState(() => {
    const saved = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    const base = saved || {
      event: '', pkg: packages.find((p) => p.popular)?.id || packages[0]?.id, addons: {}, city: live[0]?.id || '', area: '', date: addDays(istToday(), 1),
      time: '', address: '', pincode: '', map_link: '', contact_name: '', contact_phone: '', email: '', occasion_for: '', guests: '',
      style: '', music: '', must_capture: '', notes: '', reference_link: '', coupon: '', payment_mode: 'full',
    };
    if (params.get('event')) base.event = Number(params.get('event'));
    if (params.get('pkg')) base.pkg = Number(params.get('pkg'));
    if (params.get('city')) base.city = Number(params.get('city'));
    if (params.get('date')) base.date = params.get('date');
    if (params.get('plan')) { base.use_plan = true; base.payment_mode = 'full'; if (plans[0]?.package_id && !params.get('pkg')) base.pkg = plans[0].package_id; }
    return base;
  });
  const [subs, setSubs] = useState([]);
  // Subscribers book on their plan by default; they can switch to paying on the last step.
  useEffect(() => { if (f.use_plan === undefined && subs.some((x) => ['active', 'upcoming'].includes(x.state) && x.left > 0)) setF((x) => ({ ...x, use_plan: true, payment_mode: 'full', coupon: '' })); }, [subs]);
  const [step, setStep] = useState(() => (params.get('event') ? 1 : 0));
  const [quote, setQuote] = useState(null);
  const [slotData, setSlotData] = useState(null);
  const [couponInput, setCouponInput] = useState(f.coupon || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [search, setSearch] = useState('');
  const [cat, setCat] = useState('popular');
  const [created, setCreated] = useState(() => sessionStorage.getItem(KEY + '_code'));

  const set = (patch) => setF((x) => ({ ...x, ...patch }));
  useEffect(() => { sessionStorage.setItem(KEY, JSON.stringify(f)); }, [f]);
  useEffect(() => { if (step < 4 && created) { setCreated(null); sessionStorage.removeItem(KEY + '_code'); } }, [step]);
  useEffect(() => { document.title = `Book a shoot · ${s.brand_name}`; }, [s]);
  useEffect(() => { if (me) api('/my/subscriptions').then((d) => setSubs(d.subscriptions)).catch(() => {}); }, [me?.id]);
  useEffect(() => { if (me) setF((x) => ({ ...x, contact_name: x.contact_name || me.name || '', contact_phone: x.contact_phone || me.phone, email: x.email || me.email || '' })); }, [me]);

  const event = events.find((e) => e.id === Number(f.event));
  const pkg = packages.find((p) => p.id === Number(f.pkg));
  const city = cities.find((c) => c.id === Number(f.city));
  const addonArr = Object.entries(f.addons).filter(([, q]) => q > 0).map(([code, qty]) => ({ code, qty }));
  const hours = (pkg?.hours || 0) + (f.addons.extra_hour || 0);

  // price
  useEffect(() => {
    if (!pkg) return;
    const t = setTimeout(() => api('/quote', { method: 'POST', body: { package_id: pkg.id, addons: addonArr, coupon_code: f.use_plan ? undefined : f.coupon, use_plan: Boolean(f.use_plan), date: f.date } }).then(setQuote).catch(() => {}), 120);
    return () => clearTimeout(t);
  }, [f.pkg, JSON.stringify(f.addons), f.coupon, f.use_plan, f.date, me?.id]);
  // slots
  useEffect(() => {
    if (!f.city || !f.date || !hours) return;
    setSlotData(null);
    api(`/slots?city_id=${f.city}&date=${f.date}&hours=${hours}`).then((d) => {
      setSlotData(d);
      if (f.time && !d.slots?.find((x) => x.time === f.time && x.available)) set({ time: '' });
    }).catch(() => setSlotData({ open: false, slots: [] }));
  }, [f.city, f.date, hours]);

  const dates = useMemo(() => Array.from({ length: s.booking_window_days }, (_, i) => addDays(istToday(), i)), [s.booking_window_days]);
  const total = quote?.total ?? pkg?.price ?? 0;
  const planSubs = subs.filter((x) => ['active', 'upcoming'].includes(x.state) && x.left > 0);
  const usingPlan = Boolean(f.use_plan && quote?.plan);
  const canAdvance = !f.use_plan && s.allow_advance && total > s.advance_amount;
  const payNow = f.payment_mode === 'advance' && canAdvance ? s.advance_amount : total;

  const valid = [
    Boolean(event && !event.quote_only),
    Boolean(pkg),
    Boolean(f.city && f.date && f.time && f.address.trim().length >= 8 && (city?.areas?.length ? f.area : true)),
    Boolean(f.contact_name.trim() && /^[6-9]\d{9}$/.test(f.contact_phone)),
    true,
  ];
  const next = () => {
    setErr('');
    if (!valid[step]) {
      setErr(['Choose your occasion.', 'Choose a package.', 'Pick a date, time slot, area and the full venue address.', 'Add the contact name and a 10-digit mobile number.'][step]);
      return;
    }
    setStep((x) => Math.min(x + 1, 4)); window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const back = () => { setErr(''); setStep((x) => Math.max(0, x - 1)); window.scrollTo({ top: 0 }); };

  const checkout = async () => {
    setErr('');
    if (f.use_plan && !usingPlan) { setErr('Your plan doesn’t cover this date (or has no shoots left). Pick a date inside your plan month, or pay for this shoot.'); return; }
    setBusy(true);
    try {
      let code = created;
      if (!code) {
        const r = await api('/bookings', { method: 'POST', body: {
          event_type_id: event.id, package_id: pkg.id, addons: addonArr, coupon_code: f.coupon && !quote?.couponError ? f.coupon : undefined, city_id: f.city, area: f.area,
          address: f.address, pincode: f.pincode, map_link: f.map_link, date: f.date, start_time: f.time, guests: f.guests,
          contact_name: f.contact_name, contact_phone: f.contact_phone, name: f.contact_name, email: f.email, occasion_for: f.occasion_for,
          notes: f.notes, style: f.style, music: f.music, must_capture: f.must_capture, reference_link: f.reference_link,
          payment_mode: f.payment_mode, use_plan: Boolean(f.use_plan), source: params.get('utm_source') || 'web',
        } });
        code = r.booking.code;
        if (r.booking.status !== 'pending_payment') { // fully covered by the plan
          sessionStorage.removeItem(KEY); sessionStorage.removeItem(KEY + '_code');
          return nav(`/my/${code}?new=1`);
        }
        setCreated(code); sessionStorage.setItem(KEY + '_code', code);
      }
      await payBooking(code, { onDemo: askDemo });
      sessionStorage.removeItem(KEY); sessionStorage.removeItem(KEY + '_code');
      nav(`/my/${code}?new=1`);
    } catch (x) {
      setErr(x.message === 'Payment cancelled' ? 'Payment was not completed. Your slot is held for 20 minutes — tap Pay to try again.' : x.message);
    } finally { setBusy(false); }
  };

  const shown = events.filter((e) => !search || `${e.name} ${e.blurb} ${e.category}`.toLowerCase().includes(search.toLowerCase()));
  const cats = [...new Set(events.map((e) => e.category))];

  return (
    <SiteShell hideTabs>
      <div className="flow">
        <div className="wrap">
          <div className="row between">
            <button className="btn ghost sm" onClick={step ? back : () => nav('/')} style={{ marginLeft: -10 }}><I.ArrowLeft size={18} /> {step ? 'Back' : 'Home'}</button>
            <span className="small muted">Step {step + 1} of 5 · {STEPS[step]}</span>
          </div>
          <div className="progress">{STEPS.map((x, i) => <i key={x} className={i <= step ? 'on' : ''} />)}</div>

          <div className="flow-grid">
            <div className="stack">
              {step === 0 && (
                <>
                  <div><h1>What’s the occasion?</h1><p className="sub">Pick the closest match — you can add details later.</p></div>
                  <div className="search-wrap">
                    <I.Search size={18} />
                    <input className="input" placeholder="Search — haldi, launch, café, headshots…" value={search} onChange={(e) => setSearch(e.target.value)} />
                  </div>
                  {!search && (
                    <div className="cat-tabs" role="tablist">
                      {[['popular', 'Popular', I.Flame], ...cats.map((c) => [c, c.replace(' & Personal', '').replace(' & Culture', ''), CAT_ICON[c]])].map(([k, label, Ic]) => (
                        <button key={k} role="tab" aria-selected={cat === k} className={'cat-tab' + (cat === k ? ' on' : '')} onClick={() => setCat(k)}>
                          {Ic && <Ic size={16} />}{label}<span className="n">{k === 'popular' ? events.filter((e) => e.popular).length : events.filter((e) => e.category === k).length}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {search && <p className="small muted">{shown.length} result{shown.length === 1 ? '' : 's'} for “{search}”</p>}
                  <div className="events big">
                    {(search ? shown : cat === 'popular' ? events.filter((e) => e.popular) : events.filter((e) => e.category === cat)).map((e) => (
                      <button key={e.id} className={'ev' + (Number(f.event) === e.id ? ' on' : '')}
                        onClick={() => { if (e.quote_only) return nav(`/custom?event=${e.id}`); set({ event: e.id }); setStep(1); window.scrollTo({ top: 0 }); }}>
                        <span className="ic"><EvIcon name={e.icon} /></span>
                        <b>{e.name}</b>
                        <small>{e.quote_only ? 'Custom quote' : e.blurb}</small>
                      </button>
                    ))}
                  </div>
                  {search && !shown.length && <div className="note">No match. <Link className="link" to="/custom">Tell us about your event</Link> and we’ll quote.</div>}
                </>
              )}

              {step === 1 && (
                <>
                  <div><h1>How long is your {event?.name.toLowerCase()}?</h1><p className="sub">Pick the hours you need us there. Everything is edited and delivered in {s.sla_hours} working hours.</p></div>
                  {f.use_plan && <div className="note"><I.Ticket size={16} /> Booking on your monthly plan — it covers a {plans[0]?.package?.name || 'standard'} shoot. Pick a bigger package and you only pay the difference.</div>}
                  <div className="pkgs" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))' }}>
                    {packages.map((p) => (
                      <button key={p.id} className={'pkg' + (Number(f.pkg) === p.id ? ' sel' : '')} onClick={() => set({ pkg: p.id })}>
                        {p.popular ? <span className="pill accent tag">Most booked</span> : null}
                        <div><div className="bold">{p.name}</div><div className="muted small">{p.hours} {p.hours === 1 ? 'hour' : 'hours'} on site</div></div>
                        <div className="price" style={{ fontSize: 32 }}>{inr(p.price)}</div>
                        <ul>{p.deliverables.map((d) => <li key={d}><I.Check size={15} strokeWidth={2.5} />{d}</li>)}</ul>
                        <span className={'btn sm block ' + (Number(f.pkg) === p.id ? '' : 'light')} style={{ marginTop: 'auto' }}>{Number(f.pkg) === p.id ? 'Selected' : 'Select'}</span>
                      </button>
                    ))}
                  </div>
                  <div>
                    <h3 style={{ fontSize: 20, margin: '10px 0 12px' }}>Make it better <span className="muted small" style={{ fontFamily: 'var(--body)', fontWeight: 500 }}>(optional)</span></h3>
                    <div className="col">
                      {addonList.map((a) => {
                        const q = f.addons[a.code] || 0;
                        const setQ = (n) => set({ addons: { ...f.addons, [a.code]: Math.max(0, Math.min(a.max_qty, n)) } });
                        return (
                          <div key={a.id} className={'addon' + (q ? ' on' : '')}>
                            <div className="grow"><b>{a.name}</b> <span className="muted">· {inr(a.price)}{a.max_qty > 1 ? ' each' : ''}</span><div className="small muted">{a.description}</div></div>
                            {a.max_qty > 1 ? (
                              <div className="qty"><button onClick={() => setQ(q - 1)} aria-label="Less">−</button><span>{q}</span><button onClick={() => setQ(q + 1)} aria-label="More">+</button></div>
                            ) : (
                              <button className={'btn sm ' + (q ? '' : 'light')} onClick={() => setQ(q ? 0 : 1)}>{q ? <><I.Check size={16} /> Added</> : 'Add'}</button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  <div className="card pad" style={{ background: 'var(--soft)', borderColor: 'transparent' }}>
                    <EditsStrip compact title="What your edits will look like" sub={null} prefer={{ 'Wedding & Rituals': 'Weddings', 'Corporate & Brand': event?.slug?.match(/corporate|office|launch|headshot/) ? 'Corporate' : 'Brands', 'Celebrations': 'Events', 'Community & Culture': 'Events' }[event?.category]} />
                  </div>
                </>
              )}

              {step === 2 && (
                <>
                  <div><h1>When &amp; where?</h1><p className="sub">{hours} hours of shoot time. We need at least {s.min_lead_hours} hours’ notice.</p></div>
                  <div className="grid2">
                    <Field label="City">
                      <select className="select" value={f.city} onChange={(e) => set({ city: Number(e.target.value), area: '' })}>
                        {live.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    </Field>
                    <Field label="Area / locality">
                      {city?.areas?.length ? (
                        <select className="select" value={f.area} onChange={(e) => set({ area: e.target.value })}>
                          <option value="">Select area</option>
                          {city.areas.map((a) => <option key={a}>{a}</option>)}
                          <option>Other (nearby)</option>
                        </select>
                      ) : <input className="input" value={f.area} onChange={(e) => set({ area: e.target.value })} placeholder="Locality" />}
                    </Field>
                  </div>
                  <div className="small muted">Not in these cities? <Link className="link" to="/#waitlist">Join the waitlist</Link></div>
                  <div>
                    <div className="field"><span>Date</span></div>
                    <div className="dates mt" style={{ marginTop: 8 }}>
                      {dates.map((d) => {
                        const dt = new Date(d + 'T12:00:00+05:30');
                        return (
                          <button key={d} className={'date' + (f.date === d ? ' on' : '')} onClick={() => set({ date: d })}>
                            <small>{dt.toLocaleDateString('en-IN', { weekday: 'short' })}</small><b>{dt.getDate()}</b>
                            <small>{dt.toLocaleDateString('en-IN', { month: 'short' })}</small>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <div className="field"><span>Start time</span></div>
                    <div style={{ marginTop: 8 }}>
                      {!slotData ? <div className="spin" /> : !slotData.open ? <div className="note">{slotData.reason}</div> : (
                        <>
                          <div className="slots">
                            {slotData.slots.map((x) => (
                              <button key={x.time} className={'slot' + (f.time === x.time ? ' on' : '')} disabled={!x.available} onClick={() => set({ time: x.time })}>{fmtTime(x.time)}</button>
                            ))}
                          </div>
                          {!slotData.slots.some((x) => x.available) && <div className="note mt">No slots left on this date — try another day.</div>}
                        </>
                      )}
                    </div>
                  </div>
                  <Field label="Venue address" hint="House / hall name, street, landmark">
                    <textarea className="textarea" rows={2} value={f.address} onChange={(e) => set({ address: e.target.value })} placeholder="e.g. Hotel Mountview banquet hall, Sector 10" />
                  </Field>
                  <div className="grid2">
                    <Field label="Pincode"><input className="input" inputMode="numeric" maxLength={6} value={f.pincode} onChange={(e) => set({ pincode: e.target.value.replace(/\D/g, '') })} /></Field>
                    <Field label="Google Maps link (optional)"><input className="input" value={f.map_link} onChange={(e) => set({ map_link: e.target.value })} placeholder="Paste location link" /></Field>
                  </div>
                </>
              )}

              {step === 3 && (
                <>
                  <div><h1>Tell us about it</h1><p className="sub">Helps your creator shoot exactly what you want. Only name and phone are required.</p></div>
                  <div className="grid2">
                    <Field label="Contact person at the venue *"><input className="input" value={f.contact_name} onChange={(e) => set({ contact_name: e.target.value })} autoComplete="name" /></Field>
                    <Field label="Their mobile *"><input className="input" inputMode="numeric" maxLength={10} value={f.contact_phone} onChange={(e) => set({ contact_phone: e.target.value.replace(/\D/g, '') })} autoComplete="tel-national" /></Field>
                    <Field label="Email (for invoice)"><input className="input" type="email" value={f.email} onChange={(e) => set({ email: e.target.value })} autoComplete="email" /></Field>
                    <Field label="Whose occasion? (optional)"><input className="input" value={f.occasion_for} onChange={(e) => set({ occasion_for: e.target.value })} placeholder="e.g. Aarav’s 5th birthday" /></Field>
                  </div>
                  <Field label="Edit style">
                    <div className="chips">{STYLES.map((x) => <button key={x} type="button" className={'chip' + (f.style === x ? ' on' : '')} onClick={() => set({ style: f.style === x ? '' : x })}>{x}</button>)}</div>
                  </Field>
                  <div className="grid2">
                    <Field label="Approx. guests"><input className="input" value={f.guests} onChange={(e) => set({ guests: e.target.value })} placeholder="e.g. 40" /></Field>
                    <Field label="Music for reels"><input className="input" value={f.music} onChange={(e) => set({ music: e.target.value })} placeholder="Song name or ‘you choose’" /></Field>
                  </div>
                  <Field label="Must-capture moments">
                    <textarea className="textarea" value={f.must_capture} onChange={(e) => set({ must_capture: e.target.value })} placeholder="e.g. cake cutting at 8 PM, grandparents’ entry, team photo" />
                  </Field>
                  <Field label="Reference reel / video link" hint="Instagram, YouTube or any link — we’ll match the vibe">
                    <input className="input" value={f.reference_link} onChange={(e) => set({ reference_link: e.target.value })} placeholder="https://" />
                  </Field>
                  <Field label="Anything else?"><textarea className="textarea" value={f.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Dress code, parking, theme…" /></Field>
                </>
              )}

              {step === 4 && (
                <>
                  <div><h1>Review &amp; pay</h1><p className="sub">Secure payment by Razorpay — UPI, cards, net banking, wallets.</p></div>
                  <div className="card pad">
                    <div className="row" style={{ alignItems: 'flex-start' }}>
                      <span className="ev on" style={{ padding: 0, border: 0, minHeight: 0, background: 'none' }}><span className="ic"><EvIcon name={event?.icon} /></span></span>
                      <div className="grow">
                        <b style={{ fontSize: 17 }}>{event?.name}</b>
                        <div className="muted small">{pkg?.name} · {hours} hrs · {fmtDate(f.date, { weekday: true })}, {fmtTime(f.time)} – {f.time && endTime(f.time, hours)}</div>
                        <div className="muted small">{f.area ? f.area + ', ' : ''}{city?.name} · {f.address}</div>
                      </div>
                      <button className="btn ghost xs" onClick={() => setStep(2)}>Edit</button>
                    </div>
                  </div>
                  {planSubs.length > 0 && (
                    <div className="col">
                      <button className={'optcard' + (f.use_plan ? ' on' : '')} onClick={() => set({ use_plan: true, payment_mode: 'full', coupon: '' })} disabled={Boolean(created)}>
                        <span className="radio" /><span className="grow"><b>Use 1 plan shoot</b><div className="small muted">{planSubs.map((x) => `${x.plan_name}: ${x.left} left, valid till ${fmtDate(x.ends_on)}`).join(' · ')}</div></span>
                      </button>
                      <button className={'optcard' + (!f.use_plan ? ' on' : '')} onClick={() => set({ use_plan: false })} disabled={Boolean(created)}>
                        <span className="radio" /><span className="grow"><b>Pay for this shoot</b><div className="small muted">Keep your plan shoots for later.</div></span>
                      </button>
                    </div>
                  )}
                  {f.use_plan && quote && !quote.plan && <div className="err">Your plan doesn’t cover {fmtDate(f.date, { weekday: true })} or has no shoots left. <button className="link" onClick={() => setStep(2)}>Change the date</button> or choose “Pay for this shoot”.</div>}
                  <div className="card pad">
                    <PriceLines quote={quote} />
                    {!f.use_plan && <div className="row mt" style={{ gap: 8 }}>
                      <input className="input sm" placeholder="Coupon code" value={couponInput} onChange={(e) => setCouponInput(e.target.value.toUpperCase())} disabled={Boolean(created)} />
                      {f.coupon ? <button className="btn light sm" onClick={() => { set({ coupon: '' }); setCouponInput(''); }} disabled={Boolean(created)}>Remove</button>
                        : <button className="btn light sm" onClick={() => set({ coupon: couponInput.trim() })} disabled={!couponInput.trim() || Boolean(created)}>Apply</button>}
                    </div>}
                    {quote?.couponError && f.coupon && <div className="err mt" style={{ marginTop: 8 }}>{quote.couponError}</div>}
                    {quote?.coupon && <div className="ok" style={{ marginTop: 8 }}>{quote.coupon} applied — you save {inr(quote.discount)}</div>}
                  </div>
                  {canAdvance && (
                    <div className="col">
                      <button className={'optcard' + (f.payment_mode === 'full' ? ' on' : '')} onClick={() => set({ payment_mode: 'full' })} disabled={Boolean(created)}>
                        <span className="radio" /><span className="grow"><b>Pay full {inr(total)}</b><div className="small muted">Nothing more to pay later.</div></span>
                      </button>
                      <button className={'optcard' + (f.payment_mode === 'advance' ? ' on' : '')} onClick={() => set({ payment_mode: 'advance' })} disabled={Boolean(created)}>
                        <span className="radio" /><span className="grow"><b>Pay {inr(s.advance_amount)} now to confirm</b><div className="small muted">Pay the remaining {inr(total - s.advance_amount)} after the shoot is complete.</div></span>
                      </button>
                    </div>
                  )}
                  {me === null && (
                    <div className="card pad">
                      <b>Verify your mobile number</b>
                      <p className="small muted" style={{ margin: '4px 0 14px' }}>Your bookings, start code and files live under this number.</p>
                      <OtpLogin onDone={(r) => setMe(r.customer)} name={f.contact_name} email={f.email} compact />
                    </div>
                  )}
                  <p className="tiny muted">By paying you agree to the <Link className="link" to="/terms" target="_blank">terms</Link> and <Link className="link" to="/refunds" target="_blank">cancellation policy</Link>.</p>
                </>
              )}
              {err && <div className="err">{err}</div>}
            </div>

            <aside className="summary-side">
              <div className="card pad">
                <div className="small bold muted" style={{ marginBottom: 10 }}>YOUR BOOKING</div>
                {event ? <div className="row" style={{ marginBottom: 10 }}><EvIcon name={event.icon} /><b>{event.name}</b></div> : <p className="muted small">Choose an occasion to start.</p>}
                {f.time && <p className="small muted" style={{ marginBottom: 10 }}>{fmtDate(f.date, { weekday: true })} · {fmtTime(f.time)} · {city?.name}</p>}
                <PriceLines quote={quote} />
                <hr className="sep" />
                <div className="small muted">Delivered within {(f.addons.express ? s.express_sla_hours : s.sla_hours)} working hours of the shoot.</div>
              </div>
            </aside>
          </div>
        </div>
      </div>

      <div className="sticky-cta">
        <div className="wrap">
          <div className="grow">
            <div className="amt">{inr(step === 4 ? payNow : total)}</div>
            <div className="tiny muted">{step === 4 && usingPlan ? (payNow ? 'extras · rest on your plan' : '1 plan shoot') : step === 4 && payNow < total ? `of ${inr(total)} · balance after the shoot` : pkg ? `${pkg.name} · ${hours} hrs` : 'All-inclusive'}</div>
          </div>
          {step < 4 ? (
            <button className="btn lg accent" onClick={next} style={{ minWidth: 170 }}>Continue <I.ArrowRight size={18} /></button>
          ) : (
            <button className="btn lg accent" onClick={checkout} disabled={busy || !me} style={{ minWidth: 170 }}>
              {busy ? 'Opening…' : usingPlan && !payNow ? <><I.Check size={17} /> Confirm with plan</> : <><I.Lock size={17} /> Pay {inr(payNow)}</>}
            </button>
          )}
        </div>
      </div>
      {demoEl}
    </SiteShell>
  );
}

function PriceLines({ quote }) {
  if (!quote) return null;
  return (
    <div className="lines">
      {quote.lines.map((l) => <div className="row" key={l.label}><span className="muted">{l.label}</span><span>{inr(l.amount)}</span></div>)}
      {quote.discount > 0 && <div className="row" style={{ color: 'var(--green)' }}><span>Coupon {quote.coupon}</span><span>−{inr(quote.discount)}</span></div>}
      {quote.credit > 0 && <div className="row" style={{ color: 'var(--green)' }}><span>{quote.plan?.name} plan shoot</span><span>−{inr(quote.credit)}</span></div>}
      <div className="row" style={{ borderTop: '1px dashed var(--line-2)', paddingTop: 10, marginTop: 4 }}><b>Total</b><span className="total-line">{inr(quote.total)}</span></div>
    </div>
  );
}
