import crypto from 'node:crypto';
import { db, insert, getSettings, setSettings, now } from './db.js';
import { hashPassword } from './auth.js';

// ---------------------------------------------------------------- catalogue
// Prices are all-inclusive, in rupees. payout = what the shoot partner earns.
export const PACKAGES = [
  { code: 'reel', name: 'Quick Reel', hours: 1, price: 1999, payout: 800, tagline: 'Cafés, brands, small moments',
    deliverables: ['1 edited reel (30–45 sec)', '15 edited photos', 'All raw photos & clips', 'Delivered in 12 working hours'] },
  { code: 'essential', name: 'Essential', hours: 2, price: 2999, payout: 1200, popular: 1, tagline: 'Birthdays, parties, small events',
    deliverables: ['1 edited reel (45–60 sec)', '40+ edited photos', '1–2 min highlight video', 'All raw photos & clips', 'Delivered in 12 working hours'] },
  { code: 'classic', name: 'Half Day', hours: 4, price: 4499, payout: 1800, tagline: 'Ceremonies, launches, corporate events',
    deliverables: ['2 edited reels', '80+ edited photos', '2–3 min highlight film', 'All raw photos & clips', 'Delivered in 12 working hours'] },
  { code: 'fullday', name: 'Full Day', hours: 8, price: 5999, payout: 2800, tagline: 'Conferences, weddings, full-day coverage',
    deliverables: ['3 edited reels', '150+ edited photos', '3–5 min cinematic film', 'All raw photos & clips', 'Delivered in 12 working hours'] },
];

// Monthly plans: each shoot credit covers one `package` booking (customers can upgrade and pay the difference).
export const PLANS = [
  { code: 'basic', name: 'Basic', price: 5000, shoots: 3, tagline: 'For creators and small brands posting every week',
    perks: ['3 Essential shoots a month', '2 hrs on site per shoot', 'Reel + 40+ edited photos each', 'Priority creator assignment'] },
  { code: 'pro', name: 'Pro', price: 10000, shoots: 7, popular: 1, tagline: 'For cafés, gyms and growing brands',
    perks: ['7 Essential shoots a month', '2 hrs on site per shoot', 'Reel + 40+ edited photos each', 'Priority creator assignment'] },
  { code: 'max', name: 'Max', price: 15000, shoots: 12, tagline: 'For agencies and multi-outlet businesses',
    perks: ['12 Essential shoots a month', '2 hrs on site per shoot', 'Reel + 40+ edited photos each', 'Same creator where possible'] },
];

export const ADDONS = [
  { code: 'extra_hour', name: 'Extra hour', description: 'Extend the shoot by an hour', price: 999, payout: 400, max_qty: 6 },
  { code: 'second_shooter', name: 'Second creator', description: 'One on photos, one on video — nothing missed', price: 1999, payout: 1000, max_qty: 1 },
  { code: 'extra_reel', name: 'Extra reel', description: 'One more edited reel from your footage', price: 699, payout: 0, max_qty: 5 },
  { code: 'teaser', name: 'Same-night teaser', description: '15-sec teaser reel within 3 hours of the shoot', price: 499, payout: 0, max_qty: 1 },
  { code: 'express', name: 'Express delivery', description: 'Everything in 6 working hours instead of 12', price: 799, payout: 0, max_qty: 1 },
  { code: 'cinema_kit', name: 'Cinema kit + lights', description: 'Full-frame camera, prime lenses and LED lights', price: 1499, payout: 600, max_qty: 1 },
  { code: 'drone', name: 'Drone shots', description: 'Aerial footage where flying is legally permitted', price: 2499, payout: 1200, max_qty: 1 },
];

const SHOT = {
  celebration: ['Venue & décor wide shots before guests arrive', 'Guest of honour entry', 'Cake cutting — wide + close-up', 'Family group photo', 'Candid laughter & dance floor', 'Gifts & small details', 'Slow-motion clips for the reel'],
  ritual: ['Décor & setup', 'Key ritual moments, close-ups of hands & faces', 'Elders’ blessings', 'Family portraits', 'Candid emotions', 'Food & details', 'B-roll for highlight film'],
  corporate: ['Venue branding & stage', 'Speaker / host on stage — wide + tight', 'Audience reactions', 'Networking candids', 'Team group photo', 'Logos, standees, product tables', 'Short sound bites (if requested)'],
  brand: ['Product hero shots on clean background', 'Lifestyle / in-use clips', 'Space & ambience B-roll', 'Founder / staff moments', 'Vertical 9:16 clips for reels', 'Detail macros & textures'],
  portrait: ['Location scouting & light check', 'Posed portraits — 3 setups', 'Candid in-between moments', 'Close-up details', 'Short vertical clips for reels'],
  community: ['Venue wide shots', 'Performers / speakers', 'Crowd energy', 'Organisers & volunteers', 'Highlight B-roll'],
};

export const EVENTS = [
  // Celebrations
  ['birthday', 'Birthday party', 'Celebrations', 'cake', 'Cake, candles, chaos — all of it on camera.', 'celebration', 1],
  ['kids-birthday', 'Kids birthday', 'Celebrations', 'party-popper', 'Games, magic shows and messy cake faces.', 'celebration', 1],
  ['first-birthday', '1st birthday', 'Celebrations', 'baby', 'The milestone they’ll watch forever.', 'celebration', 0],
  ['anniversary', 'Anniversary', 'Celebrations', 'heart', 'Years together, one beautiful evening.', 'celebration', 1],
  ['surprise-proposal', 'Surprise / proposal', 'Celebrations', 'sparkles', 'We hide, you ask, we catch the yes.', 'celebration', 0],
  ['house-party', 'House party / get-together', 'Celebrations', 'music', 'Friends, food and the best candids.', 'celebration', 0],
  ['kitty-party', 'Kitty party', 'Celebrations', 'coffee', 'Themes, games and group photos.', 'celebration', 0],
  ['farewell-reunion', 'Farewell / reunion', 'Celebrations', 'users', 'Goodbyes and reunions, captured right.', 'celebration', 0],
  ['retirement', 'Retirement party', 'Celebrations', 'award', 'Honour a career with a proper film.', 'celebration', 0],
  ['festival-party', 'Festival party', 'Celebrations', 'flame', 'Diwali, Lohri, Holi, Christmas, Eid.', 'celebration', 0],
  // Wedding & rituals
  ['pre-wedding', 'Pre-wedding / couple shoot', 'Wedding & Rituals', 'camera', 'Cinematic couple reels at your spot.', 'portrait', 1],
  ['engagement', 'Engagement / Roka / Sagan', 'Wedding & Rituals', 'gem', 'Ring moments and family blessings.', 'ritual', 1],
  ['haldi-mehendi', 'Haldi / Mehendi', 'Wedding & Rituals', 'flower', 'Colour, music and candid joy.', 'ritual', 1],
  ['sangeet', 'Sangeet / Cocktail', 'Wedding & Rituals', 'mic', 'Performances and dance-floor energy.', 'ritual', 0],
  ['intimate-wedding', 'Intimate / court wedding', 'Wedding & Rituals', 'heart-handshake', 'Small wedding, full coverage.', 'ritual', 0],
  ['full-wedding', 'Full wedding (multi-day)', 'Wedding & Rituals', 'crown', 'Multi-day team — we send a custom quote.', 'ritual', 0, 1],
  ['baby-shower', 'Baby shower / Godh bharai', 'Wedding & Rituals', 'gift', 'Rituals, games and glowing parents.', 'ritual', 0],
  ['naming-mundan', 'Naming ceremony / Mundan', 'Wedding & Rituals', 'sun', 'Traditions for the little one.', 'ritual', 0],
  ['housewarming', 'Housewarming / Griha pravesh', 'Wedding & Rituals', 'home', 'Puja, family and the new home.', 'ritual', 0],
  ['puja-jagran', 'Puja / Jagran / Path', 'Wedding & Rituals', 'flame-kindling', 'Respectful, quiet coverage.', 'ritual', 0],
  // Corporate & brand
  ['corporate-event', 'Corporate event / conference', 'Corporate & Brand', 'presentation', 'Stage, speakers, networking — recap ready.', 'corporate', 1],
  ['office-party', 'Office party / offsite', 'Corporate & Brand', 'building-2', 'Team culture content for LinkedIn.', 'corporate', 0],
  ['launch-event', 'Store / product launch', 'Corporate & Brand', 'rocket', 'Ribbon cut to first customer.', 'corporate', 0],
  ['headshots', 'Team headshots', 'Corporate & Brand', 'contact', 'Clean, consistent headshots for the team.', 'portrait', 0],
  ['brand-reels', 'Brand reels / Instagram content', 'Corporate & Brand', 'clapperboard', 'A batch of scroll-stopping reels.', 'brand', 1],
  ['product-shoot', 'Product shoot', 'Corporate & Brand', 'package', 'Catalogue and lifestyle shots.', 'brand', 0],
  ['restaurant-cafe', 'Restaurant / café shoot', 'Corporate & Brand', 'utensils', 'Food, ambience and menu content.', 'brand', 1],
  ['real-estate', 'Property / real-estate walkthrough', 'Corporate & Brand', 'key-round', 'Smooth walkthrough videos and stills.', 'brand', 0],
  ['clinic-gym', 'Clinic / gym / salon', 'Corporate & Brand', 'dumbbell', 'Trust-building content for your space.', 'brand', 0],
  ['podcast-youtube', 'Podcast / YouTube shoot', 'Corporate & Brand', 'video', 'Multi-angle talking-head setups.', 'brand', 0],
  // Portraits & personal
  ['maternity', 'Maternity shoot', 'Portraits & Personal', 'flower-2', 'Soft, timeless portraits.', 'portrait', 0],
  ['newborn-family', 'Newborn / family portraits', 'Portraits & Personal', 'baby', 'Home-style family sessions.', 'portrait', 0],
  ['portfolio', 'Model / actor portfolio', 'Portraits & Personal', 'aperture', 'Looks, lighting, a portfolio that sells.', 'portrait', 0],
  ['graduation', 'Graduation / convocation', 'Portraits & Personal', 'graduation-cap', 'Caps, gowns and proud parents.', 'portrait', 0],
  ['personal-branding', 'Personal branding', 'Portraits & Personal', 'user-round', 'Founder and creator content days.', 'brand', 0],
  // Community & culture
  ['school-college', 'School / college fest', 'Community & Culture', 'school', 'Annual days, fests and farewells.', 'community', 0],
  ['concert-gig', 'Concert / live gig', 'Community & Culture', 'guitar', 'Low-light, high-energy coverage.', 'community', 0],
  ['sports-event', 'Sports event / marathon', 'Community & Culture', 'trophy', 'Action, finish lines and podiums.', 'community', 0],
  ['religious-event', 'Satsang / kirtan / community event', 'Community & Culture', 'landmark', 'Gatherings, seva and stage.', 'community', 0],
  ['ngo-event', 'NGO / social cause event', 'Community & Culture', 'hand-heart', 'Impact stories for your donors.', 'community', 0],
];

const CITIES = [
  ['Chandigarh', 'Chandigarh', 'live', ['Sector 17', 'Sector 22', 'Sector 35', 'Sector 43', 'Manimajra', 'Industrial Area']],
  ['Mohali', 'Punjab', 'live', ['Phase 3B2', 'Phase 7', 'Sector 70', 'Aerocity', 'Kharar', 'New Chandigarh']],
  ['Panchkula', 'Haryana', 'live', ['Sector 5', 'Sector 11', 'Sector 20', 'Pinjore', 'Morni Road']],
  ['Zirakpur', 'Punjab', 'live', ['VIP Road', 'Patiala Road', 'Dhakoli', 'Peer Muchalla']],
  ['Ludhiana', 'Punjab', 'soon', []], ['Amritsar', 'Punjab', 'soon', []], ['Jalandhar', 'Punjab', 'soon', []],
  ['Delhi NCR', 'Delhi', 'soon', []], ['Jaipur', 'Rajasthan', 'soon', []], ['Dehradun', 'Uttarakhand', 'soon', []],
  ['Shimla', 'Himachal Pradesh', 'soon', []], ['Mumbai', 'Maharashtra', 'soon', []], ['Bengaluru', 'Karnataka', 'soon', []],
];

const SHOWCASE = [
  ['Beat-sync party reel', 'Fast cuts on the beat, speed ramps, flash transitions', 'Birthday party', '0:30', 'sunset', 'Events'],
  ['Cinematic highlight film', 'Slow motion, natural sound, warm film grade', 'Engagement', '2:40', 'gold', 'Weddings'],
  ['Corporate event recap', 'Clean titles, speaker sound bites, logo end card', 'Conference', '1:30', 'ocean', 'Corporate'],
  ['Product & café reel', 'Macro details, whip pans, on-screen text hooks', 'Café shoot', '0:20', 'mint', 'Brands'],
  ['Candid photo story', 'Natural colour, true-to-moment candids', 'Haldi', '40 photos', 'rose', 'Weddings'],
  ['Trending audio reel', 'Text-on-screen story with trending audio', 'Kids birthday', '0:25', 'violet', 'Events'],
];

export const DEFAULT_SETTINGS = {
  brand_name: 'ShootKaro',
  brand_tagline: 'Photos, videos & reels for any event — edited and delivered in 12 hours.',
  parent: 'RelyTask',
  support_phone: '',
  whatsapp: '',
  support_email: '',
  business_address: '',
  gstin: '',
  legal_name: 'RelyTask',
  sla_hours: 12,
  express_sla_hours: 6,
  work_start: '10:00',
  work_end: '22:00',
  advance_amount: 999,
  allow_advance: true,
  min_lead_hours: 12,
  booking_window_days: 60,
  slot_start: '06:00',
  slot_end: '22:00',
  raw_upload_hours: 2,
  revision_days: 3,
  free_revisions: 1,
  reschedule_cutoff_hours: 24,
  cancel_full_refund_hours: 48,
  cancel_half_refund_hours: 24,
  job_board: true,
  offer_reveal_hours: 24,
};

export function seed({ reset = false } = {}) {
  if (reset) {
    for (const t of ['booking_events', 'payments', 'reviews', 'bookings', 'subscriptions', 'plans', 'payouts', 'shooter_blocks', 'shooters', 'customers', 'otps', 'leads', 'coupons', 'showcase', 'addons', 'packages', 'event_types', 'cities', 'settings', 'admins']) {
      db.exec(`DELETE FROM ${t}`);
    }
  }
  const s = getSettings();
  const missing = Object.fromEntries(Object.entries(DEFAULT_SETTINGS).filter(([k]) => !(k in s)));
  if (Object.keys(missing).length) setSettings(missing);

  if (!db.prepare('SELECT COUNT(*) n FROM packages').get().n) {
    PACKAGES.forEach((p, i) => insert('packages', { ...p, popular: p.popular || 0, sort: i }));
  }
  if (!db.prepare('SELECT COUNT(*) n FROM plans').get().n) {
    const pkg = db.prepare(`SELECT id FROM packages WHERE code = 'essential'`).get() || db.prepare('SELECT id FROM packages ORDER BY sort LIMIT 1').get();
    PLANS.forEach((p, i) => insert('plans', { ...p, popular: p.popular || 0, package_id: pkg?.id, validity_days: 30, sort: i }));
  }
  if (!db.prepare('SELECT COUNT(*) n FROM addons').get().n) {
    ADDONS.forEach((a, i) => insert('addons', { ...a, sort: i }));
  }
  if (!db.prepare('SELECT COUNT(*) n FROM event_types').get().n) {
    EVENTS.forEach(([slug, name, category, icon, blurb, shot, popular, quote], i) =>
      insert('event_types', { slug, name, category, icon, blurb, shotlist: SHOT[shot], popular, quote_only: quote || 0, sort: i }));
  }
  if (!db.prepare('SELECT COUNT(*) n FROM cities').get().n) {
    CITIES.forEach(([name, state, status, areas], i) => insert('cities', { name, state, status, areas, min_slots: 2, sort: i }));
  }
  if (!db.prepare('SELECT COUNT(*) n FROM showcase').get().n) {
    SHOWCASE.forEach(([title, style, event, duration, palette, category], i) => insert('showcase', { title, style, event, duration, palette, category, sort: i }));
  }
  if (!db.prepare('SELECT COUNT(*) n FROM coupons').get().n) {
    insert('coupons', { code: 'FIRST300', kind: 'flat', value: 300, min_amount: 2999, first_only: 1, note: 'Launch offer — first booking only' });
  }
  if (!db.prepare('SELECT COUNT(*) n FROM admins').get().n) {
    const email = (process.env.ADMIN_EMAIL || 'admin@shootkaro.local').toLowerCase();
    let pass = process.env.ADMIN_PASSWORD;
    if (!pass) {
      pass = crypto.randomBytes(9).toString('base64url');
      console.log(`\n[seed] No ADMIN_PASSWORD set. Created admin ${email} with a one-time password: ${pass}\n       Set ADMIN_EMAIL / ADMIN_PASSWORD in .env before going live.\n`);
    }
    insert('admins', { name: 'Owner', email, pass_hash: hashPassword(pass), role: 'owner', created_at: now() });
  }
}

if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  seed({ reset: process.argv.includes('--reset') });
  console.log('Seeded.');
}
