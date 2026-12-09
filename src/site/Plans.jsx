import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useConfig, useMe, api, inr, I, fmtDate, paySubscription, useToast } from '../lib.jsx';
import { SiteShell, Footer, OtpLogin, Sheet, useDemoPay } from '../ui.jsx';

const STATE_PILL = { active: ['green', 'Active'], upcoming: ['amber', 'Starts later'], expired: ['', 'Expired'], cancelled: ['red', 'Cancelled'] };

/** Plan price cards; `onPick(plan)` runs when the customer chooses one. */
export function PlanCards({ plans, onPick, busy }) {
  return (
    <div className="pkgs">
      {plans.map((p) => (
        <div key={p.id} className={'pkg' + (p.popular ? ' pop' : '')}>
          {p.popular ? <span className="pill accent tag">Best value</span> : null}
          <div>
            <div className="bold" style={{ fontSize: 17 }}>{p.name}</div>
            <div className="muted small">{p.tagline}</div>
          </div>
          <div><span className="price">{inr(p.price)}</span><span className="muted small"> / month</span></div>
          <div className="small"><b>{p.shoots} shoots</b> <span className="muted">· {inr(Math.round(p.price / p.shoots))} per shoot{p.package ? ` (usually ${inr(p.package.price)})` : ''}</span></div>
          <ul>{(p.perks || []).map((d) => <li key={d}><I.Check size={16} strokeWidth={2.5} />{d}</li>)}</ul>
          <button className={'btn block ' + (p.popular ? 'accent' : 'light')} style={{ marginTop: 'auto' }} onClick={() => onPick(p)} disabled={busy}>Get {p.name}</button>
        </div>
      ))}
    </div>
  );
}

export function MyPlanCard({ subs }) {
  const live = subs.filter((x) => ['active', 'upcoming'].includes(x.state));
  if (!live.length) return null;
  return (
    <div className="col">
      {live.map((x) => (
        <div key={x.code} className="card pad" style={{ borderColor: 'var(--accent)' }}>
          <div className="row between" style={{ alignItems: 'flex-start' }}>
            <div>
              <div className="small bold muted">{x.plan_name.toUpperCase()} PLAN · {x.code}</div>
              <div style={{ fontSize: 22, fontWeight: 800, marginTop: 4 }}>{x.left} of {x.shoots} shoots left</div>
              <div className="small muted">{x.state === 'upcoming' ? 'Starts' : 'Valid'} {fmtDate(x.starts_on)} – {fmtDate(x.ends_on, { year: true })} · each covers a {x.package?.name} shoot ({x.package?.hours} hrs)</div>
            </div>
            <span className={'pill ' + STATE_PILL[x.state][0]}>{STATE_PILL[x.state][1]}</span>
          </div>
          {x.left > 0 && <Link to="/book?plan=1" className="btn accent sm mt">Book a plan shoot</Link>}
        </div>
      ))}
    </div>
  );
}

export default function Plans() {
  const { settings: s, plans } = useConfig();
  const { me, setMe } = useMe();
  const toast = useToast();
  const [askDemo, demoEl] = useDemoPay();
  const [subs, setSubs] = useState([]);
  const [pick, setPick] = useState(null); // plan waiting for login
  const [busy, setBusy] = useState(false);
  const load = () => api('/my/subscriptions').then((d) => setSubs(d.subscriptions)).catch(() => {});
  useEffect(() => { document.title = `Monthly plans · ${s.brand_name}`; }, [s]);
  useEffect(() => { if (me) load(); }, [me?.id]);

  const buy = async (plan, justLoggedIn) => {
    if (!me && !justLoggedIn) { setPick(plan); return; }
    setBusy(true);
    try {
      const { subscription } = await api('/my/subscriptions', { method: 'POST', body: { plan_id: plan.id } });
      const paid = await paySubscription(subscription.code, { onDemo: askDemo });
      toast(`${paid.plan_name} plan active — ${paid.shoots} shoots until ${fmtDate(paid.ends_on)}`);
      await load();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (x) { if (x.message !== 'Payment cancelled') toast(x.message, true); }
    finally { setBusy(false); }
  };
  const running = subs.some((x) => x.state === 'active');

  return (
    <SiteShell>
      <div className="wrap" style={{ padding: '28px 20px 40px' }}>
        <div className="section-head">
          <div><div className="eyebrow">Monthly plans</div><h1 style={{ fontSize: 34, fontWeight: 800 }}>Content every week, one monthly price.</h1>
            <p className="muted">For brands, cafés, gyms and creators who shoot often. Pay once a month, book shoots whenever you need them.</p></div>
        </div>
        {me && subs.length > 0 && <div className="mt"><MyPlanCard subs={subs} /></div>}
        {running && <p className="small muted mt">Buying another plan now? It starts the day after your current plan ends.</p>}
        <div className="mt-l"><PlanCards plans={plans} onPick={buy} busy={busy} /></div>
        <div className="card pad mt-l" style={{ background: 'var(--soft)', borderColor: 'transparent' }}>
          <b>How plans work</b>
          <ul className="small muted" style={{ margin: '8px 0 0', paddingLeft: 18, lineHeight: 1.7 }}>
            <li>Your plan runs for 30 days from payment. Book shoots on any date inside that month; unused shoots don’t carry over.</li>
            <li>Each plan shoot covers a {plans[0]?.package?.name || 'standard'} shoot ({plans[0]?.package?.hours} hrs). Want longer? Pick a bigger package and pay only the difference.</li>
            <li>Add-ons and extra time on the day are charged as usual.</li>
            <li>Cancel a plan shoot {s.cancel_full_refund_hours}+ hours before and it goes back to your plan.</li>
            <li>Plans renew manually — we’ll remind you before yours ends.</li>
          </ul>
        </div>
        <p className="small muted mt center">Need a one-off shoot instead? <Link className="link" to="/book">Book a single shoot</Link></p>
      </div>
      <Sheet open={Boolean(pick) && !me} onClose={() => setPick(null)} title={`Get ${pick?.name}`}>
        <p className="small muted" style={{ marginBottom: 14 }}>Verify your mobile number — your plan and bookings live under it.</p>
        <OtpLogin onDone={(r) => { setMe(r.customer); const p = pick; setPick(null); setTimeout(() => buy(p, true), 0); }} compact />
      </Sheet>
      {demoEl}
      <Footer />
    </SiteShell>
  );
}
