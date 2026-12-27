// Domain rules: formats, statuses, deadlines, risk flags, workload.

export const APP_NAME = 'Duely'; // working name, change here

export const FORMATS = {
  single: { label: 'Single image', short: 'Single', icon: '▢' },
  carousel: { label: 'Carousel', short: 'Carousel', icon: '❐' },
  motion: { label: 'Motion graphic', short: 'Motion', icon: '▶' },
  other: { label: 'Other', short: 'Other', icon: '•' },
};

export const STATUSES = {
  todo: { label: 'To do', tone: 'neutral' },
  in_progress: { label: 'In progress', tone: 'blue' },
  sent: { label: 'Sent for approval', tone: 'purple' },
  revisions: { label: 'Revisions', tone: 'amber' },
  delivered: { label: 'Delivered', tone: 'green' },
};

export const PLATFORMS = ['Instagram', 'TikTok', 'LinkedIn', 'Facebook', 'X', 'YouTube', 'Pinterest', 'Other'];

export const CLIENT_COLORS = ['#3b82f6', '#8b5cf6', '#ec4899', '#f59e0b', '#10b981', '#06b6d4', '#ef4444', '#64748b'];

export const DEFAULT_SETTINGS = {
  dailyCapacityHours: 6,
  workDays: [1, 2, 3, 4, 5], // Mon-Fri (0 = Sunday)
  defaultLeadDays: 1,
  formatMinutes: { single: 80, carousel: 150, motion: 240, other: 60 },
  atRiskDays: 2,
  reminders: ['1d', 'morning'],   // default reminders for new and imported tasks
  dateOrder: 'DMY',               // how to read 03/04 in imported sheets
  skipWeekends: true,             // move weekend delivery deadlines back to Friday
};

export const withDefaults = (s = {}) => ({
  ...DEFAULT_SETTINGS,
  ...s,
  formatMinutes: { ...DEFAULT_SETTINGS.formatMinutes, ...(s.formatMinutes || {}) },
});

/* ---------- dates (all as local YYYY-MM-DD strings) ---------- */
export const pad = (n) => String(n).padStart(2, '0');
export const toKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const todayKey = () => toKey(new Date());
export const addDays = (k, n) => { const d = fromKey(k); d.setDate(d.getDate() + n); return toKey(d); };
export const diffDays = (a, b) => Math.round((fromKey(a) - fromKey(b)) / 86400000); // a - b
export const fmtDate = (k, opts = { weekday: 'short', day: 'numeric', month: 'short' }) =>
  k ? fromKey(k).toLocaleDateString(undefined, opts) : '';
export const startOfWeek = (k) => { const d = fromKey(k); const dow = (d.getDay() + 6) % 7; d.setDate(d.getDate() - dow); return toKey(d); };

export const fmtMinutes = (m) => {
  m = Math.round(m || 0);
  const h = Math.floor(m / 60), r = m % 60;
  if (!h) return `${r}m`;
  return r ? `${h}h${pad(r)}` : `${h}h`;
};

/* ---------- deadlines ---------- */
// Delivery deadline = explicit override, else post date minus client's lead days.
export function deliveryDate(task, client, settings) {
  if (task.deadline) return task.deadline;
  if (!task.postDate) return null;
  const lead = client?.leadDays ?? settings.defaultLeadDays ?? 1;
  let due = addDays(task.postDate, -Number(lead));
  if (settings.skipWeekends) {
    const dow = fromKey(due).getDay();
    if (dow === 6) due = addDays(due, -1);
    if (dow === 0) due = addDays(due, -2);
  }
  return due;
}

export function enrich(tasks, clientsById, settings) {
  const today = todayKey();
  return tasks.map((t) => {
    const client = clientsById[t.clientId];
    const due = deliveryDate(t, client, settings);
    const done = t.status === 'delivered';
    const days = due ? diffDays(due, today) : null;
    let flag = null;
    if (!done && due) {
      if (days < 0) flag = 'overdue';
      else if (days === 0) flag = 'today';
      else if (days <= settings.atRiskDays && (t.status === 'todo' || t.waitingOnAssets)) flag = 'risk';
    }
    const est = Number(t.estMinutes ?? settings.formatMinutes[t.format] ?? 80);
    // Time still to spend: nothing once it's with the client or delivered.
    const remaining = ['sent', 'delivered'].includes(t.status) ? 0 : est;
    const missing = [];
    if (!done && !t.copy && t.format !== 'other') missing.push('copy');
    return { ...t, client, due, days, flag, done, est, remaining, missing };
  });
}

// Overdue first, then by delivery date, then by status (untouched before started).
const statusOrder = { revisions: 0, todo: 1, in_progress: 2, sent: 3, delivered: 4 };
export function rank(a, b) {
  if (a.done !== b.done) return a.done ? 1 : -1;
  if (!a.due !== !b.due) return a.due ? -1 : 1;
  if (a.due !== b.due) return a.due < b.due ? -1 : 1;
  return (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9);
}

// Hours planned for a Mon-Sun week vs capacity.
export function weekLoad(enriched, weekStartKey, settings) {
  const end = addDays(weekStartKey, 6);
  const minutes = enriched
    .filter((t) => !t.done && t.due && t.due >= weekStartKey && t.due <= end)
    .reduce((s, t) => s + t.remaining, 0);
  const capacity = settings.workDays.length * settings.dailyCapacityHours * 60;
  return { minutes, capacity, pct: capacity ? minutes / capacity : 0 };
}

// How many deliverables are counted toward a client's quota in the current period.
export function quotaProgress(client, enriched) {
  if (!client.quotaCount || !client.quotaPeriod) return null;
  const today = todayKey();
  let start, end;
  if (client.quotaPeriod === 'week') { start = startOfWeek(today); end = addDays(start, 6); }
  else { const d = fromKey(today); start = toKey(new Date(d.getFullYear(), d.getMonth(), 1)); end = toKey(new Date(d.getFullYear(), d.getMonth() + 1, 0)); }
  const inPeriod = enriched.filter((t) => t.clientId === client.id && t.postDate && t.postDate >= start && t.postDate <= end);
  return { planned: inPeriod.length, delivered: inPeriod.filter((t) => t.done).length, target: Number(client.quotaCount) };
}

/* ---------- demo data (all made up) ---------- */
const svgUrl = (svg) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
const inspoSvg = (bg1, bg2, ink, title, sub, shape) => svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${bg1}"/><stop offset="1" stop-color="${bg2}"/></linearGradient></defs><rect width="800" height="1000" fill="url(#g)"/>${shape}<text x="60" y="760" font-family="Arial Black,Arial,sans-serif" font-size="78" font-weight="900" fill="${ink}">${title}</text><text x="60" y="830" font-family="Arial,sans-serif" font-size="34" fill="${ink}" opacity=".8">${sub}</text><text x="60" y="950" font-family="Arial,sans-serif" font-size="22" fill="${ink}" opacity=".55">SAMPLE INSPIRATION</text></svg>`);
export const SAMPLE_INSPO = [
  { key: 'i1', note: 'Love the oversized type and the product floating in the middle', source: 'Pinterest', link: 'https://www.pinterest.com/', client: 'bloom', task: 'Vitamin C serum launch post',
    image: inspoSvg('#fde2e4', '#fad2e1', '#3a0d1f', 'GLOW UP', 'Serum that actually works', '<circle cx="400" cy="380" r="210" fill="#fff" opacity=".55"/><rect x="340" y="200" width="120" height="330" rx="36" fill="#f28fad"/><rect x="365" y="160" width="70" height="60" rx="12" fill="#3a0d1f"/>') },
  { key: 'i2', note: 'Split layout for myth vs fact, very clear', source: 'Instagram', link: 'https://www.instagram.com/', client: 'bloom', task: '',
    image: inspoSvg('#111827', '#1f2937', '#f9fafb', 'MYTH / FACT', 'Swipe to find out', '<rect x="0" y="0" width="400" height="640" fill="#ef4444" opacity=".85"/><rect x="400" y="0" width="400" height="640" fill="#10b981" opacity=".85"/><text x="120" y="340" font-family="Arial Black,Arial" font-size="90" fill="#fff">✕</text><text x="530" y="340" font-family="Arial Black,Arial" font-size="90" fill="#fff">✓</text>') },
  { key: 'i3', note: 'Saucy close-up food shot with sticker-style price tag. Perfect for Mama Put', source: 'TikTok', link: 'https://www.tiktok.com/', client: 'mama', task: 'Weekend jollof special',
    image: inspoSvg('#ffb703', '#fb8500', '#2b1100', 'WEEKEND', 'Jollof wey sweet die', '<circle cx="400" cy="360" r="250" fill="#d62828"/><circle cx="400" cy="360" r="200" fill="#e85d04"/><circle cx="330" cy="300" r="30" fill="#ffba08"/><circle cx="470" cy="420" r="26" fill="#6a994e"/><g transform="rotate(-12 610 160)"><rect x="520" y="110" width="200" height="100" rx="18" fill="#fff"/><text x="545" y="178" font-family="Arial Black,Arial" font-size="48" fill="#d62828">₦3.5k</text></g>') },
  { key: 'i4', note: 'Kinetic type reel, each word pops on the beat', source: 'Instagram', link: 'https://www.instagram.com/', client: 'kora', task: 'How to get paid in USD explainer',
    image: inspoSvg('#064e3b', '#0f766e', '#ecfdf5', 'GET PAID', 'in dollars. today.', '<text x="60" y="260" font-family="Arial Black,Arial" font-size="140" fill="#a7f3d0" opacity=".9">$$$</text><rect x="60" y="330" width="520" height="22" rx="11" fill="#a7f3d0"/><rect x="60" y="380" width="380" height="22" rx="11" fill="#a7f3d0" opacity=".6"/><rect x="60" y="430" width="440" height="22" rx="11" fill="#a7f3d0" opacity=".35"/>') },
  { key: 'i5', note: 'Clean data card. Big number, tiny label. For the Swift stats posts', source: 'LinkedIn', link: 'https://www.linkedin.com/', client: 'swift', task: 'November delivery stats',
    image: inspoSvg('#0b3d91', '#1e40af', '#ffffff', '12,480', 'deliveries in November', '<rect x="60" y="120" width="680" height="440" rx="28" fill="#fff" opacity=".08"/><rect x="110" y="420" width="80" height="100" fill="#ffc107"/><rect x="230" y="360" width="80" height="160" fill="#ffc107"/><rect x="350" y="280" width="80" height="240" fill="#ffc107"/><rect x="470" y="200" width="80" height="320" fill="#ffc107"/>') },
  { key: 'i6', note: 'Countdown poster with glowing numbers, good for crossover night', source: 'Pinterest', link: '', client: 'grace', task: '',
    image: inspoSvg('#2e1065', '#4c1d95', '#fde68a', '3 DAYS', 'to crossover night', '<circle cx="400" cy="340" r="230" fill="none" stroke="#fde68a" stroke-width="14" opacity=".7"/><text x="300" y="420" font-family="Arial Black,Arial" font-size="240" fill="#fde68a">3</text>') },
];
export function sampleData() {
  const t = todayKey();
  const clients = [
    { key: 'bloom', name: 'Bloom Skincare', industry: 'Beauty & skincare', tone: 'Warm, gentle, science-backed, never preachy',
      brief: 'Lagos skincare brand for melanin-rich skin. Content is product education, routines and real customer results. Avoid harsh "flawless skin" language.',
      color: '#ec4899', leadDays: 1, quotaCount: 12, quotaPeriod: 'month', smm: 'Tolu Adeyemi', smmContact: 'WhatsApp +234 801 000 1111',
      brandColors: '#F9D5E5, #1F2937, #E8B4BC', brandFonts: 'Playfair Display (headings), Inter (body)',
      brandLinks: 'https://drive.google.com/bloom-brand-kit\nhttps://www.canva.com/bloom-approved-posts' },
    { key: 'swift', name: 'Swift Logistics', industry: 'Logistics (B2B)', tone: 'Confident, clear, no fluff, data-led',
      brief: 'Same-day delivery for SMEs in Abuja and Lagos. LinkedIn first. Monthly stats posts and explainers for business owners.',
      color: '#3b82f6', leadDays: 2, quotaCount: 3, quotaPeriod: 'week', smm: 'Ada Okafor', smmContact: 'ada@swiftlogistics.example',
      brandColors: '#0B3D91, #FFC107, #FFFFFF', brandFonts: 'Montserrat', brandLinks: 'https://www.figma.com/swift-templates' },
    { key: 'mama', name: 'Mama Put Kitchen', industry: 'Food & restaurant', tone: 'Playful, hungry, light Pidgin, meme-friendly',
      brief: 'Abuja restaurant. Menu promos, weekend specials, festive combos and food memes. Food must look hot and saucy.',
      color: '#f59e0b', leadDays: 1, quotaCount: null, quotaPeriod: '', smm: 'Chidi Nwosu', smmContact: 'WhatsApp +234 802 000 2222',
      brandColors: '#D62828, #FCBF49, #003049', brandFonts: 'Poppins Bold, Poppins', brandLinks: '' },
    { key: 'kora', name: 'Kora Pay', industry: 'Fintech', tone: 'Smart, reassuring, simple, a little witty',
      brief: 'Payments app for freelancers. Explainers, feature launches and trust content. Every motion piece needs a 9:16 and a 1:1 version.',
      color: '#10b981', leadDays: 3, quotaCount: 8, quotaPeriod: 'month', smm: 'Seun Bello', smmContact: 'seun@korapay.example',
      brandColors: '#0F766E, #A7F3D0, #111827', brandFonts: 'DM Sans', brandLinks: 'https://drive.google.com/kora-motion-assets' },
    { key: 'grace', name: 'Grace Chapel Youth', industry: 'Church / non-profit', tone: 'Uplifting, inclusive, Gen Z friendly',
      brief: 'Youth church. Weekly event flyers, sermon quote cards and countdowns for programmes.',
      color: '#8b5cf6', leadDays: 2, quotaCount: 4, quotaPeriod: 'week', smm: 'Pastor Femi', smmContact: 'WhatsApp +234 803 000 3333',
      brandColors: '#4C1D95, #FDE68A', brandFonts: 'Clash Display, Inter', brandLinks: '' },
  ];
  // post = days from today. deadline is left automatic unless given (dl).
  const tasks = [
    // overdue
    { c: 'swift', title: 'Holiday shipping cutoff notice', format: 'single', platform: 'LinkedIn', post: 0, status: 'revisions', revisions: 2, notes: 'Ada wants the cutoff date bigger and the yellow toned down.' },
    { c: 'mama', title: 'New menu price list', format: 'carousel', platform: 'Instagram', post: -1, status: 'todo', notes: '6 slides. Prices in the sheet Chidi sent on WhatsApp.', copy: 'Slide 1: New menu, who dey hungry? / 2: Rice dishes / 3: Soups & swallow / 4: Proteins / 5: Drinks / 6: Order on WhatsApp' },
    { c: 'grace', title: 'Sunday service flyer', format: 'single', platform: 'Instagram', post: 1, status: 'in_progress', estMinutes: 60 },
    // due today
    { c: 'bloom', title: 'Vitamin C serum launch post', format: 'single', platform: 'Instagram', post: 1, status: 'in_progress', deliveryLink: 'https://www.canva.com/design/sample-vitc', copy: 'Meet your glow-up: Bloom Vitamin C Serum. Now live.', designNotes: 'Product shot centre, pink gradient, launch badge top right.', checklist: [{ text: '1080x1350 feed', done: true }, { text: '1080x1920 story', done: false }] },
    { c: 'swift', title: 'November delivery stats', format: 'carousel', platform: 'LinkedIn', post: 2, status: 'todo', notes: 'Stats: 12,480 deliveries, 98.2% on time, 3 new cities.', copy: 'Slide 1: November in numbers / 2: 12,480 deliveries / 3: 98.2% on time / 4: 3 new cities / 5: Ship with Swift', designNotes: 'One big number per slide, yellow accents.' },
    // at risk
    { c: 'mama', title: 'Weekend jollof special', format: 'single', platform: 'Instagram', post: 2, status: 'todo', designNotes: 'Food must look hot. Price sticker. Chidi has not sent the copy yet.' },
    { c: 'bloom', title: '5-step night routine', format: 'carousel', platform: 'Instagram', post: 3, status: 'todo', waitingOnAssets: true, notes: 'Waiting for product photos from Tolu.' },
    { c: 'kora', title: 'How to get paid in USD explainer', format: 'motion', platform: 'TikTok', post: 4, status: 'todo', notes: '30s, 9:16 and 1:1. Script in the doc.', copy: 'Get paid in USD. No wahala. 1. Open Kora 2. Create a USD account 3. Share your details 4. Get paid', designNotes: 'Kinetic type, phone mockup, green palette.' },
    // sent / approval
    { c: 'mama', title: 'Christmas combo promo', format: 'single', platform: 'Facebook', post: 5, status: 'sent', deliveryLink: 'https://drive.google.com/sample-xmas-combo' },
    { c: 'grace', title: 'Carol night countdown', format: 'motion', platform: 'Instagram', post: 4, status: 'sent', estMinutes: 120 },
    // this week & next (next week deliberately overbooked)
    { c: 'bloom', title: 'Texture reveal loop', format: 'motion', platform: 'TikTok', post: 6, status: 'todo', waitingOnAssets: true },
    { c: 'swift', title: 'Fleet tracking explainer', format: 'motion', platform: 'LinkedIn', post: 8, status: 'todo' },
    { c: 'swift', title: 'Customer spotlight: Kemi Foods', format: 'single', platform: 'LinkedIn', post: 7, status: 'todo' },
    { c: 'grace', title: 'Sermon quote card', format: 'single', platform: 'Instagram', post: 5, status: 'todo', estMinutes: 40 },
    { c: 'grace', title: 'Youth hangout flyer', format: 'single', platform: 'Instagram', post: 8, status: 'todo', estMinutes: 60 },
    { c: 'kora', title: 'New virtual card feature launch', format: 'carousel', platform: 'Instagram', post: 9, status: 'todo' },
    { c: 'kora', title: 'App walkthrough (screen recording edit)', format: 'motion', platform: 'YouTube', post: 8, status: 'todo', estMinutes: 300, notes: 'Seun sends screen recordings Monday.' },
    { c: 'kora', title: 'Virtual card launch reel', format: 'motion', platform: 'Instagram', post: 10, status: 'todo', estMinutes: 300 },
    { c: 'kora', title: 'Freelancer tax tips', format: 'carousel', platform: 'LinkedIn', post: 11, status: 'todo' },
    { c: 'bloom', title: 'Customer before & after', format: 'carousel', platform: 'Instagram', post: 9, status: 'todo' },
    { c: 'bloom', title: 'Sunscreen myth buster', format: 'single', platform: 'Instagram', post: 10, status: 'todo' },
    { c: 'mama', title: 'Boxing Day "we dey open" post', format: 'single', platform: 'Instagram', post: 9, status: 'todo' },
    { c: 'mama', title: 'Pepper soup meme', format: 'single', platform: 'X', post: 11, status: 'todo', estMinutes: 30 },
    { c: 'swift', title: 'Year in review', format: 'motion', platform: 'LinkedIn', post: 12, status: 'todo' },
    { c: 'grace', title: 'Crossover night flyer', format: 'single', platform: 'Instagram', post: 12, status: 'todo' },
    { c: 'grace', title: 'Crossover night countdown', format: 'motion', platform: 'Instagram', post: 13, status: 'todo', estMinutes: 150 },
    // later
    { c: 'kora', title: 'New Year money goals', format: 'carousel', platform: 'Instagram', post: 16, status: 'todo' },
    { c: 'bloom', title: 'January reset routine', format: 'carousel', platform: 'Instagram', post: 18, status: 'todo' },
    { c: 'swift', title: 'Q1 rates announcement', format: 'single', platform: 'LinkedIn', post: 20, status: 'todo' },
    // no date / personal
    { c: '', title: 'Update my portfolio with Kora pieces', format: 'other', platform: 'Other', post: null, status: 'todo', estMinutes: 90 },
    // delivered
    { c: 'bloom', title: 'Customer review card', format: 'single', platform: 'Instagram', post: -3, status: 'delivered', revisions: 1 },
    { c: 'kora', title: 'Security tips carousel', format: 'carousel', platform: 'Instagram', post: -2, status: 'delivered' },
    { c: 'mama', title: 'Wednesday small chops promo', format: 'single', platform: 'Instagram', post: -4, status: 'delivered' },
    { c: 'swift', title: 'Driver of the month', format: 'single', platform: 'LinkedIn', post: -5, status: 'delivered' },
    { c: 'grace', title: 'Thanksgiving recap', format: 'carousel', platform: 'Instagram', post: -6, status: 'delivered', revisions: 3 },
    { c: 'bloom', title: 'Night cream teaser', format: 'single', platform: 'Instagram', post: -9, status: 'delivered' },
    { c: 'bloom', title: 'Skin type quiz', format: 'carousel', platform: 'Instagram', post: -12, status: 'delivered', revisions: 1 },
    { c: 'bloom', title: 'Founder story reel', format: 'motion', platform: 'Instagram', post: -16, status: 'delivered' },
    { c: 'kora', title: 'Fee calculator explainer', format: 'motion', platform: 'TikTok', post: -10, status: 'delivered' },
    { c: 'kora', title: 'Black Friday cashback', format: 'single', platform: 'Instagram', post: -20, status: 'delivered' },
    { c: 'swift', title: 'Same-day zones map', format: 'single', platform: 'LinkedIn', post: -13, status: 'delivered', revisions: 2 },
    { c: 'swift', title: 'Customer spotlight: Ade Bakes', format: 'carousel', platform: 'LinkedIn', post: -27, status: 'delivered' },
    { c: 'mama', title: 'Suya Friday', format: 'single', platform: 'Instagram', post: -11, status: 'delivered' },
    { c: 'mama', title: 'Kitchen behind the scenes', format: 'motion', platform: 'TikTok', post: -18, status: 'delivered' },
    { c: 'grace', title: 'Youth week recap', format: 'motion', platform: 'Instagram', post: -24, status: 'delivered' },
    { c: 'grace', title: 'Bible study flyer', format: 'single', platform: 'Instagram', post: -35, status: 'delivered' },
    { c: 'kora', title: 'Security week carousel', format: 'carousel', platform: 'LinkedIn', post: -40, status: 'delivered' },
  ].map((x) => ({ ...x, postDate: x.post === null ? '' : addDays(t, x.post) }));
  return { clients, tasks, inspo: SAMPLE_INSPO };
}
