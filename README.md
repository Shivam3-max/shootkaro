# ShootKaro — by RelyTask

Book a photographer, videographer and reel creator for any event. Everything is edited and delivered in 12 working hours.
Planned address: **https://shootkaro.relytask.com**

Stack: React (Vite) + Express + SQLite (`node:sqlite`, Node 22.5+). One Node process serves the site, the three dashboards and the API.

```bash
npm install
npm run dev          # site http://localhost:3890 · API :3891
npm run build && npm start   # production: one process on PORT (default 3891)
```

Local logins: customers and partners log in with phone OTP (in dev the code is shown on screen). Admin is at `/admin`; the
email/password come from `.env` (`ADMIN_EMAIL` / `ADMIN_PASSWORD`, created on first start). Deploying: see `DEPLOY.md`.

## Pricing (edit any time in Admin → Events & pricing)

| Package | Hours | Customer pays | Partner earns | Deliverables |
|---|---|---|---|---|
| Quick Reel | 1 | ₹1,999 | ₹800 | 1 reel, 15 photos, raw files |
| Essential (most booked) | 2 | ₹2,999 | ₹1,200 | 1 reel, 40+ photos, 1–2 min highlight, raw files |
| Half Day | 4 | ₹4,499 | ₹1,800 | 2 reels, 80+ photos, 2–3 min film, raw files |
| Full Day | 8 | ₹5,999 | ₹2,800 | 3 reels, 150+ photos, 3–5 min film, raw files |

Add-ons: extra hour ₹999 (partner +₹400) · second creator ₹1,999 (+₹1,000) · extra reel ₹699 · same-night teaser ₹499 ·
express 6-hour delivery ₹799 · cinema kit + lights ₹1,499 (+₹600) · drone ₹2,499 (+₹1,200). Launch coupon `FIRST300` (₹300 off first booking).

## What is built

**Customer site (app-style, mobile-first)**
- Homepage: hero with an instant booking bar (occasion, city, date), popular events, 4 price cards, edit-style reels, how it works, FAQ, city waitlist, partner CTA. No filler.
- 40 event types in 5 groups (celebrations, wedding & rituals, corporate & brand, portraits, community). Multi-day weddings go to a custom-quote form.
- 5-step booking: occasion → package + add-ons → city/area, date strip, live time slots, address → brief (contact, style, music, must-capture moments, reference reel) → review, coupon, pay full or ₹999 advance.
- Live slots: capacity per city = approved partners free that day (or the city minimum), 1-hour travel buffer, minimum notice, unpaid carts hold the slot for 20 minutes.
- Phone OTP login, Razorpay checkout, webhook backup confirmation.
- My bookings: live status tracker, 4-digit start code, creator's name, call and WhatsApp, delivery ETA, pay balance (files unlock after), download links, 1 free revision, star rating, edit brief, reschedule once, cancel with automatic refund calculation, add to calendar, printable invoice/receipt.
- Pages Razorpay needs: Terms, Privacy, Cancellation & refunds, Contact. Plus All events, Custom quote, Join as creator.

**Creator partner app (`/partner`)**
- Application form: city, areas, skills, camera/phone/lenses/extras, portfolio, languages, vehicle, partner terms.
- Status screen while pending; after approval: job offers (accept/decline), open job board (first come, first served, no clashes), today/upcoming.
- Job screen: payout, address and client contact unlock only after accepting, directions, brief, shot list per event type, pre-shoot checklist.
- Shoot day: Start trip → enter the customer's start code → shoot timer → End shoot (log extra hours, billed to the customer, added to payout) → paste WeTransfer / Drive link(s) for the raw files.
- Earnings (due, this month, paid, payout history), availability calendar (block dates), profile with UPI.

**Admin (`/admin`)**
- Overview: shoots today, unassigned, overdue (12-hour timer), raw files missing, revenue (30-day chart), balance to collect, payouts due, refunds pending, applications, unpaid carts, rating.
- Bookings: filters (active, needs partner, overdue, editing, refunds, unpaid carts), search, date/city filters, CSV export.
- Booking detail: offer or assign a partner (shows who is free, blocked or clashing), raw footage links from the partner, deliver final links to the customer, delivery countdown, edit everything, internal notes, timeline, ready WhatsApp messages (confirmed, creator assigned, balance reminder, delivered), record cash/UPI payments, Razorpay refunds, cancel.
- Calendar month view, manual bookings for phone/walk-in/corporate, partners (approve/reject/pause, notes, jobs), customers, leads and waitlist, reviews (you choose which real ones show on the homepage), payments, partner payouts (mark paid with UTR), events/packages/add-ons/cities/coupons/edit-samples editor, settings (delivery promise, working hours, advance, refund windows…), team members, CSV exports.

## Phase 2 ideas (not built yet)
- Automatic WhatsApp/SMS updates (Interakt / MSG91 templates) instead of click-to-send.
- Editor dashboard: in-house editors take jobs from the edit queue with their own 12-hour timers.
- Partner KYC uploads (Aadhaar/PAN), training videos, quality score, auto-assign by rating and distance.
- Meta Pixel + Conversions API `Purchase` events and Google Ads conversion tracking.
- SEO landing pages per city × event ("birthday photographer in Mohali").
- Referral credits, corporate accounts with monthly invoicing, gift cards, subscription plans for cafés/brands.
- Razorpay Route to pay partners automatically; GST e-invoicing once registered.
- PWA install prompt / native app wrapper.

## Adding your sample reels ("Our edits" section, shown on every page)
1. Put the original video files in `reels-inbox/weddings`, `reels-inbox/events`, `reels-inbox/corporate` or `reels-inbox/brands`.
   The file name becomes the title (e.g. `Haldi at Mohali farmhouse.mp4`).
2. Run `npm run reels`. Each video is compressed to 720p (about 1–3 MB per 30 sec, max 60 sec) with a poster image, saved in `public/reels/`, and added to the site. The animated placeholders hide automatically.
3. Edit titles/descriptions in Admin → Events & pricing → Edit samples.

Videos only download when scrolled into view and pause when off screen; tapping one opens it with sound.

## Brand
Logo mark: viewfinder frame + orange record dot (`public/brand/shootkaro-mark.svg`, light version `shootkaro-mark-light.svg`, brand sheet `public/brand/logo.html`). Wordmark: “shoot**karo**”, Bricolage Grotesque ExtraBold. Colours: ink #111113, record orange #FF4F1F, soft #F6F5F2, white.
