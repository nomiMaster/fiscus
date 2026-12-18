import * as db from './db.js';
import { parseSpoken, parseReceipt, parseItemLine, parseBankCSV, parseApplePayLog, looksLikeApplePayLog, todayStr, addDays, fmtDate, dayDiff } from './parse.js';
import { categorize, learnMerchant, season, MERCHANT_RULES } from './categorize.js';
import { importBatch, csvKey, applePayKey, isSpending, isEarning, enrichItem } from './ledger.js';
import { forecast } from './forecast.js';
import { sampleRaws, samplePlan } from './sample.js';

export const APP_NAME = 'Fiscus';
const APP_VERSION = '2.5.0';
const $ = (s, el = document) => el.querySelector(s);
const view = $('#view');
const money = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' });
const money0 = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 });
const fmt = (c) => money.format((c || 0) / 100);
const fmt0 = (c) => money0.format(Math.round((c || 0) / 100));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const toDate = (d) => { const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd); };
const niceDate = (d) => toDate(d).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' });
const dayLabel = (d) => { const t = todayStr(); if (d === t) return 'Today'; if (d === addDays(t, -1)) return 'Yesterday'; if (d === addDays(t, 1)) return 'Tomorrow'; return toDate(d).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' }); };

const state = { tab: 'home', month: todayStr().slice(0, 7), txs: [], learned: {}, plan: null, range: null, filter: { q: '', cat: '' }, insight: 'spending' };

// ---------- look ----------
const CAT_STYLE = {
  Groceries: ['#2f9e6e', 'M5 7h14l-1.5 9a2 2 0 0 1-2 1.7H8.5a2 2 0 0 1-2-1.7zM9 7a3 3 0 0 1 6 0'],
  Transport: ['#3d6fb6', 'M5 16V9l2-4h10l2 4v7M5 16h14M7.5 16v2M16.5 16v2M5 11h14'],
  'Eating out': ['#e07a3f', 'M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M16 3c-2 0-3 3-3 6s1 3 3 3v9'],
  Bills: ['#b88a1b', 'M7 3h10v18l-2.5-1.5L12 21l-2.5-1.5L7 21zM10 8h4M10 12h4'],
  Housing: ['#8a5bb5', 'M4 11l8-7 8 7v9H4zM10 20v-5h4v5'],
  Shopping: ['#d1497a', 'M6 8h12l-1 12H7zM9 8V6a3 3 0 0 1 6 0v2'],
  Subscriptions: ['#5b5bb0', 'M4 6h16v10H4zM9 20h6M12 16v4'],
  Entertainment: ['#c0622f', 'M4 8h16v10H4zM8 4l4 4 4-4'],
  Health: ['#d0453a', 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z'],
  Insurance: ['#2f8a99', 'M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z'],
  Income: ['#0f8a6a', 'M12 19V5M6 11l6-6 6 6'],
  Alcohol: ['#9b4f96', 'M8 3h8l-1 7a3 3 0 0 1-6 0zM12 13v7M9 20h6'],
  Fitness: ['#4a8c3a', 'M4 10v4M7 8v8M17 8v8M20 10v4M7 12h10'],
  Transfers: ['#7a8580', 'M4 8h14l-3-3M20 16H6l3 3'],
  Cash: ['#7a6a55', 'M3 7h18v10H3zM12 12m-2 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0'],
  'Fees & interest': ['#a35d5d', 'M6 18L18 6M8 8m-1.5 0a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0M16 16m-1.5 0a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0'],
  Home: ['#8a7d2a', 'M4 11l8-7 8 7v9H4z'],
};
const PALETTE = ['#2f9e6e', '#e07a3f', '#3d6fb6', '#b88a1b', '#8a5bb5', '#d1497a', '#2f8a99', '#5b5bb0', '#4a8c3a', '#c0622f', '#9b4f96', '#7a6a55'];
function colorFor(name) { if (CAT_STYLE[name]) return CAT_STYLE[name][0]; let h = 0; for (const ch of name || '') h = (h * 31 + ch.charCodeAt(0)) >>> 0; return PALETTE[h % PALETTE.length]; }
function icon(cat, size = 40) {
  const st = CAT_STYLE[cat];
  const inner = st ? `<svg viewBox="0 0 24 24"><path d="${st[1]}"/></svg>` : esc((cat || '?')[0]);
  return `<span class="ico" style="background:${colorFor(cat)};width:${size}px;height:${size}px">${inner}</span>`;
}
const SVG = {
  gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  mic: '<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
  camera: '<svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  file: '<svg viewBox="0 0 24 24"><path d="M6 3h8l4 4v14H6zM14 3v4h4M9 13h6M9 17h6"/></svg>',
  phone: '<svg viewBox="0 0 24 24"><rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/></svg>',
  feedback: '<svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4z"/><path d="M9 9h6M9 12h4"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/></svg>',
};

// ---------- boot ----------
async function boot() {
  state.txs = await db.allTx();
  state.learned = await db.getKV('learned', {});
  state.plan = await db.getKV('plan', defaultPlan());
  state.flags = await db.getKV('flags', {});
  state.feedback = await db.getKV('feedback', []);
  await reinterpretIfUpdated();
  document.querySelectorAll('.tabs [data-tab]').forEach((b) => b.addEventListener('click', () => go(b.dataset.tab)));
  $('#fab').addEventListener('click', addSheet);
  $('.sheet-close').addEventListener('click', closeSheet);
  $('#sheet').addEventListener('click', (e) => { if (e.target.id === 'sheet') closeSheet(); });
  $('#photo-input').addEventListener('change', onPhoto);
  $('#file-input').addEventListener('change', onFiles);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  window.addEventListener('hashchange', () => { const t = location.hash.slice(1); if (t && t !== state.tab) go(t); });
  go(location.hash.slice(1) || 'home');
}

// When a new version brings better rules, re-label everything you didn't set by hand.
// The original text of each entry is kept, so nothing is lost and old data benefits from new insight.
async function reinterpretIfUpdated() {
  const seen = await db.getKV('appVersion', null);
  if (seen === APP_VERSION) return;
  if (seen && state.txs.length) {
    const changed = [];
    for (const t of state.txs) {
      t.items = t.items.map((i) => enrichItem(i, state.learned));
      if (t.userCategory) continue;
      const c = categorize({ amount: t.amount, merchant: t.merchant, description: t.description + ' ' + (t.extraDescription || ''), items: t.items }, state.learned);
      t.category = c.category; t.subcategory = c.subcategory; t.how = c.how;
      changed.push(t);
    }
    await db.putManyTx(state.txs);
  }
  await db.setKV('appVersion', APP_VERSION);
}

function go(tab) {
  if (!['home', 'activity', 'insights', 'plan'].includes(tab)) tab = 'home';
  state.tab = tab;
  document.querySelectorAll('.tabs [data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  if (location.hash.slice(1) !== tab) history.replaceState(null, '', '#' + tab);
  render();
  window.scrollTo(0, 0);
}
function render() { ({ home: renderHome, activity: renderActivity, insights: renderInsights, plan: renderPlan })[state.tab](); }
function rerenderBehind() { const y = window.scrollY; render(); window.scrollTo(0, y); }
function rerender() { const y = window.scrollY; render(); window.scrollTo(0, y); }

let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 3200); }
function openSheet(html, onMount) { $('#sheet-body').innerHTML = html; $('#sheet').hidden = false; document.body.style.overflow = 'hidden'; $('.sheet-card').scrollTop = 0; onMount && onMount($('#sheet-body')); }
function closeSheet() { $('#sheet').hidden = true; document.body.style.overflow = ''; }
async function saveLearned() { await db.setKV('learned', state.learned); }
async function setFlag(k, v) { state.flags[k] = v; await db.setKV('flags', state.flags); }

async function ingest(raws) {
  const res = importBatch(state.txs, raws, state.learned);
  await db.putManyTx(res.toSave);
  const map = new Map(state.txs.map((t) => [t.id, t]));
  for (const t of res.toSave) map.set(t.id, t);
  state.txs = [...map.values()];
  await saveLearned();
  return res;
}

// ---------- shared numbers ----------
const monthTx = (m) => state.txs.filter((t) => t.date.startsWith(m));
const spendOf = (txs) => txs.filter(isSpending).reduce((s, t) => s - t.amount, 0);
const earnOf = (txs) => txs.filter(isEarning).reduce((s, t) => s + t.amount, 0);
const prevMonthOf = (m) => { const [y, mo] = m.split('-').map(Number); return fmtDate(new Date(y, mo - 2, 1)).slice(0, 7); };
const planReady = () => state.plan.rate > 0 && state.plan.hoursPerWeek > 0 && state.plan.nextPayDay;

// Safe to spend until the day before next pay: balance − bills & one-offs due before then − cushion.
function safeToSpend() {
  const p = state.plan, today = todayStr();
  if (!planReady()) return null;
  const probe = forecast(p, today, addDays(today, 70), today);
  const nextPay = probe.events.find((e) => e.kind === 'pay' && e.date >= today);
  if (!nextPay) return null;
  const end = addDays(nextPay.date, -1);
  const f = forecast({ ...p, variable: [] }, today, end < today ? today : end, today);
  const committed = f.bills + f.planned;
  const safe = (p.balance || 0) - committed - (p.buffer || 0);
  const days = Math.max(1, dayDiff(today, nextPay.date));
  const everyday = (p.variable || []).reduce((t, v) => t + (v.perWeek || 0), 0) / 7 * days;
  return { safe, perDay: safe / days, days, nextPay, committed, everyday, bills: f.events.filter((e) => e.kind !== 'pay') };
}

function insights() {
  const out = [];
  const m = todayStr().slice(0, 7), pm = prevMonthOf(m), day = new Date().getDate();
  const cur = {}, prev = {};
  for (const t of monthTx(m).filter(isSpending)) cur[t.category] = (cur[t.category] || 0) - t.amount;
  for (const t of monthTx(pm).filter((x) => isSpending(x) && +x.date.slice(8) <= day)) prev[t.category] = (prev[t.category] || 0) - t.amount;
  const changes = Object.keys(cur).filter((c) => prev[c] > 2000).map((c) => ({ c, d: (cur[c] - prev[c]) / prev[c], abs: cur[c] - prev[c] })).sort((a, b) => Math.abs(b.abs) - Math.abs(a.abs));
  const sts = safeToSpend();
  if (sts && sts.safe < 0) out.push({ k: 'Heads up', cls: 'bad', text: `Bills due before payday are ${fmt0(-sts.safe)} more than you have spare.`, tab: 'plan' });
  if (planReady()) {
    const f = forecast(state.plan, todayStr(), addDays(todayStr(), 60), todayStr());
    if (f.shortfall) out.push({ k: 'Shortfall ahead', cls: 'bad', text: `Your balance could drop to ${fmt0(f.shortfall.balance)} on ${niceDate(f.shortfall.date)}.`, tab: 'plan' });
  }
  for (const ch of changes.slice(0, 2)) {
    out.push({ k: ch.d > 0 ? 'Spending up' : 'Nice saving', cls: ch.d > 0 ? 'warn' : '', text: `${ch.c} is ${Math.abs(ch.d * 100).toFixed(0)}% ${ch.d > 0 ? 'higher' : 'lower'} than this point last month (${fmt0(Math.abs(ch.abs))}).`, tab: 'insights' });
  }
  for (const p of productIndex().filter((p) => p.buys.length >= 3)) {
    const k = (b) => b.perUnit || b.unitPrice;
    const first = p.buys.find(k), last = [...p.buys].reverse().find(k);
    if (!first || !last || first === last) continue;
    const d = (k(last) - k(first)) / k(first);
    if (Math.abs(d) >= 0.04) { out.push({ k: 'Price watch', cls: d > 0 ? 'warn' : '', text: `${p.product} is ${Math.abs(d * 100).toFixed(0)}% ${d > 0 ? 'dearer' : 'cheaper'} than when you first bought it.`, product: p.product }); break; }
  }
  const subs = state.txs.filter((t) => t.category === 'Subscriptions' && t.date >= addDays(todayStr(), -35));
  if (subs.length) out.push({ k: 'Subscriptions', cls: '', text: `${subs.length} subscription${subs.length > 1 ? 's' : ''} cost you ${fmt0(-subs.reduce((s, t) => s + t.amount, 0))} in the last month.`, tab: 'insights' });
  const spent = spendOf(monthTx(m)), earned = earnOf(monthTx(m));
  if (earned > 0) out.push({ k: 'Savings rate', cls: '', text: `You've kept ${Math.max(0, Math.round((1 - spent / earned) * 100))}% of what you earned this month.`, tab: 'insights' });
  return out;
}

// ---------- Home ----------
function renderHome() {
  const sts = safeToSpend();
  const m = todayStr().slice(0, 7);
  const txs = monthTx(m);
  const spent = spendOf(txs), earned = earnOf(txs);
  const hasData = state.txs.length > 0;
  const hasSample = state.txs.some((t) => t.sample);
  const ins = insights();
  const recent = [...state.txs].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt).slice(0, 5);
  const upcoming = planReady() ? forecast(state.plan, todayStr(), addDays(todayStr(), 30), todayStr()).events.slice(0, 4) : [];
  const setupSteps = [
    { done: planReady(), t: 'Add your pay and bills', s: 'Unlocks safe-to-spend and the forecast', act: () => go('plan') },
    { done: state.txs.some((t) => !t.sample && (t.sources.includes('dictation') || t.sources.includes('receipt'))), t: 'Add a purchase', s: 'Say it, or snap the receipt', act: addSheet },
    { done: state.txs.some((t) => !t.sample && t.sources.includes('csv')), t: 'Import a bank statement', s: 'CSV from CommBank, NAB, ANZ, Westpac, ING…', act: () => $('#file-input').click() },
    { done: !!state.flags.applePaySeen || state.txs.some((t) => !t.sample && t.sources.includes('applepay')), t: 'Turn on Apple Pay capture', s: 'Every tap noted automatically', act: applePayGuide },
  ];
  const setupLeft = setupSteps.filter((s) => !s.done).length;

  const hero = sts ? `
      <div class="kicker">Safe to spend until payday</div>
      <div class="big">${fmt0(sts.safe)}</div>
      <div class="sub">${sts.safe > 0 ? `About ${fmt0(sts.perDay)} a day for ${sts.days} day${sts.days > 1 ? 's' : ''}` : 'Your bills before payday are more than your balance'}</div>
      <div class="meter"><i style="width:${Math.max(0, Math.min(100, sts.everyday > 0 && sts.safe > 0 ? (sts.everyday / sts.safe) * 100 : 0))}%"></i></div>
      <div class="meta"><span>Bills before payday ${fmt0(sts.committed)}</span><span>Pay ${niceDate(sts.nextPay.date)}</span></div>`
    : `
      <div class="kicker">${MONTHS[+m.slice(5) - 1]} so far</div>
      <div class="big">${fmt0(spent)}</div>
      <div class="sub">spent${earned ? ` · ${fmt0(earned)} earned` : ''}</div>
      <button class="cta" id="hero-cta">See how much is safe to spend →</button>`;

  view.innerHTML = `
    <section class="hero">
      <div class="top"><div class="brand"><i></i>${APP_NAME}</div><div class="row" style="gap:8px"><button class="icon-btn" id="fb" aria-label="Report a bug or idea">${SVG.feedback}</button><button class="icon-btn" id="settings" aria-label="Settings">${SVG.gear}</button></div></div>
      ${hero}
    </section>
    <div class="quick">
      <button data-q="say">${SVG.mic}Say it</button>
      <button data-q="scan">${SVG.camera}Receipt</button>
      <button data-q="import">${SVG.file}Statement</button>
      <button data-q="applepay">${SVG.phone}Apple Pay</button>
    </div>
    ${hasSample ? `<div class="notice"><span>You're looking at sample data.</span><button id="clear-sample">Remove it</button></div>` : ''}

    ${!hasData ? `<div class="sec"><div class="card" style="text-align:center;padding:22px 18px">
        <div style="font-size:19px;font-weight:700">See what ${APP_NAME} can do</div>
        <p class="muted small" style="margin:6px 0 14px">Load three months of made-up purchases, pay and bills to explore every screen. Remove it with one tap when you're ready to start.</p>
        <button class="btn" id="load-sample">Explore with sample data</button></div></div>` : ''}

    ${setupLeft ? `<div class="sec"><div class="sec-head"><h2>Get set up</h2><span class="muted small">${4 - setupLeft} of 4 done</span></div>
      <div class="card setup">${setupSteps.map((s, i) => `<button class="step" data-step="${i}"><span class="check ${s.done ? 'done' : ''}"></span><span class="grow"><b style="display:block">${s.t}</b><span class="small muted">${s.s}</span></span><span class="muted">›</span></button>`).join('')}</div></div>` : ''}

    ${ins.length ? `<div class="sec"><div class="sec-head"><h2>Insights</h2></div><div class="carousel">${ins.map((x, i) => `<button class="insight" data-ins="${i}"><div class="k ${x.cls}">${esc(x.k)}</div><p>${esc(x.text)}</p></button>`).join('')}</div></div>` : ''}

    ${hasData ? `<div class="sec"><div class="sec-head"><h2>This month</h2><button class="link" data-go="insights">Details</button></div>${monthCard(m)}</div>` : ''}

    ${upcoming.length ? `<div class="sec"><div class="sec-head"><h2>Coming up</h2><button class="link" data-go="plan">Plan</button></div>
      <div class="card" style="padding:6px 16px">${upcoming.map((e) => { const d = toDate(e.date); return `<div class="upc"><span class="date-chip"><b>${d.getDate()}</b><span>${d.toLocaleDateString('en-AU', { month: 'short' })}</span></span><span class="grow"><b>${esc(e.name)}</b><span class="small muted" style="display:block">${dayLabel(e.date)}</span></span><span class="num" style="font-weight:650;${e.amount > 0 ? 'color:var(--good)' : ''}">${e.amount > 0 ? '+' : ''}${fmt0(Math.abs(e.amount))}</span></div>`; }).join('')}</div></div>` : ''}

    ${recent.length ? `<div class="sec"><div class="sec-head"><h2>Recent</h2><button class="link" data-go="activity">See all</button></div>${txList(recent)}</div>` : ''}
    <div style="height:10px"></div>
  `;
  $('#settings').onclick = settingsSheet;
  $('#fb').onclick = feedbackSheet;
  const cta = $('#hero-cta'); if (cta) cta.onclick = () => go('plan');
  view.querySelectorAll('[data-q]').forEach((b) => (b.onclick = () => ({ say: saySheet, scan: () => $('#photo-input').click(), import: () => $('#file-input').click(), applepay: applePayGuide })[b.dataset.q]()));
  view.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => go(b.dataset.go)));
  view.querySelectorAll('[data-step]').forEach((b) => (b.onclick = () => setupSteps[+b.dataset.step].act()));
  view.querySelectorAll('[data-ins]').forEach((b) => (b.onclick = () => { const x = ins[+b.dataset.ins]; if (x.product) showProduct(productIndex().find((p) => p.product === x.product)); else if (x.tab) go(x.tab); }));
  view.querySelectorAll('[data-cat]').forEach((b) => (b.onclick = () => showCategory(b.dataset.cat, m)));
  const ls = $('#load-sample'); if (ls) ls.onclick = loadSample;
  const cs = $('#clear-sample'); if (cs) cs.onclick = clearSample;
  bindTxList(view);
}

function monthCard(m) {
  const txs = monthTx(m), pm = prevMonthOf(m);
  const spent = spendOf(txs);
  const isNow = m === todayStr().slice(0, 7);
  const day = isNow ? new Date().getDate() : 31;
  const prevSame = spendOf(monthTx(pm).filter((t) => +t.date.slice(8) <= day));
  const diff = spent - prevSame;
  const byCat = {};
  for (const t of txs.filter(isSpending)) byCat[t.category] = (byCat[t.category] || 0) - t.amount;
  const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const top = cats.slice(0, 5);
  if (cats.length > 5) top.push(['Everything else', cats.slice(5).reduce((s, c) => s + c[1], 0)]);
  return `<div class="card">
    <div class="row between"><div><div class="small muted">Spent</div><div class="stat-big">${fmt0(spent)}</div></div>
    ${prevSame ? `<span class="delta ${diff > 0 ? 'up' : 'down'}">${diff > 0 ? '▲' : '▼'} ${fmt0(Math.abs(diff))} vs last month</span>` : ''}</div>
    ${paceChart(m)}
    ${cats.length ? `<div class="donut-wrap" style="margin-top:14px">${donut(top, spent)}<div class="legend">${top.map(([c, v]) => `<button class="lg" ${c !== 'Everything else' ? `data-cat="${esc(c)}"` : ''}><b style="background:${c === 'Everything else' ? 'var(--line)' : colorFor(c)}"></b><span class="nm">${esc(c)}</span><span class="n">${fmt(v)}</span></button>`).join('')}</div></div>` : ''}
  </div>`;
}

// Cumulative spending this month vs last month (like Copilot's pace line).
function paceChart(m) {
  const pm = prevMonthOf(m);
  const [y, mo] = m.split('-').map(Number);
  const days = new Date(y, mo, 0).getDate();
  const isNow = m === todayStr().slice(0, 7);
  const upTo = isNow ? new Date().getDate() : days;
  const cum = (mm, n) => { const arr = new Array(n + 1).fill(0); for (const t of monthTx(mm).filter(isSpending)) { const d = +t.date.slice(8); if (d <= n) arr[d] -= t.amount; } for (let i = 1; i <= n; i++) arr[i] += arr[i - 1]; return arr; };
  const a = cum(m, days), b = cum(pm, days);
  const max = Math.max(a[upTo], b[days], 1);
  const W = 340, H = 110;
  const X = (d) => ((d - 1) / (days - 1)) * W, Y = (v) => H - 6 - (v / max) * (H - 16);
  const path = (arr, n) => Array.from({ length: n }, (_, i) => `${i ? 'L' : 'M'}${X(i + 1).toFixed(1)},${Y(arr[i + 1]).toFixed(1)}`).join('');
  if (!a[upTo] && !b[days]) return '';
  return `<svg class="chart" viewBox="0 0 ${W} ${H + 14}" style="margin-top:12px" role="img" aria-label="Spending this month compared with last month">
    <path d="${path(b, days)}" fill="none" stroke="var(--line)" stroke-width="2.5" stroke-dasharray="4 4"/>
    <path d="${path(a, upTo)}L${X(upTo)},${H - 6}L0,${H - 6}Z" fill="var(--accent)" opacity=".1"/>
    <path d="${path(a, upTo)}" fill="none" stroke="var(--accent)" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${X(upTo)}" cy="${Y(a[upTo])}" r="4.5" fill="var(--accent)" stroke="var(--card)" stroke-width="2"/>
    <text x="0" y="${H + 12}">1 ${MONTHS[mo - 1].slice(0, 3)}</text><text x="${W}" y="${H + 12}" text-anchor="end">${days} ${MONTHS[mo - 1].slice(0, 3)}</text>
    <text x="${W / 2}" y="${H + 12}" text-anchor="middle">— this month  ┅ last month</text>
  </svg>`;
}

function donut(parts, total) {
  const r = 50, C = 2 * Math.PI * r;
  let off = 0;
  const segs = parts.map(([c, v]) => {
    const len = (v / Math.max(1, total)) * C;
    const s = `<circle r="${r}" cx="64" cy="64" fill="none" stroke="${c === 'Everything else' ? 'var(--line)' : colorFor(c)}" stroke-width="18" stroke-dasharray="${Math.max(0, len - 2)} ${C}" stroke-dashoffset="${-off}" transform="rotate(-90 64 64)"/>`;
    off += len; return s;
  }).join('');
  return `<svg viewBox="0 0 128 128" width="128" height="128" role="img" aria-label="Spending by category">${segs}
    <text x="64" y="60" text-anchor="middle" style="font-size:11px;fill:var(--muted)">${parts.length} groups</text>
    <text x="64" y="78" text-anchor="middle" style="font-size:16px;font-weight:700;fill:var(--ink)">${fmt0(total)}</text></svg>`;
}

function txRow(t) {
  return `<button class="li" data-tx="${t.id}">${icon(t.category)}
    <span class="grow"><span class="t">${esc(t.merchant || t.subcategory || t.category)}</span>
    <span class="s">${esc(t.subcategory && t.subcategory !== t.merchant ? t.subcategory : t.category)}${t.items.length ? ` · ${t.items.length} item${t.items.length > 1 ? 's' : ''}` : ''}${t.sources.length > 1 ? ' · matched' : ''}</span></span>
    <span class="amt ${t.amount > 0 ? 'pos' : ''}">${t.amount > 0 ? '+' : ''}${fmt(Math.abs(t.amount))}</span></button>`;
}
function txList(txs) { return `<div class="list">${txs.map(txRow).join('')}</div>`; }
function bindTxList(el) { el.querySelectorAll('[data-tx]').forEach((b) => (b.onclick = () => showTx(b.dataset.tx))); }

// ---------- Activity ----------
function renderActivity() {
  const f = state.filter;
  const cats = [...new Set(state.txs.map((t) => t.category))].sort();
  view.innerHTML = `
    <div class="page-head"><h1>Activity</h1><button class="icon-btn" id="settings" aria-label="Settings">${SVG.gear}</button></div>
    <div style="padding:0 16px 10px"><input type="search" id="q" placeholder="Search shops, items, categories" value="${esc(f.q)}"></div>
    <div class="chips"><button class="chip ${!f.cat ? 'on' : ''}" data-c="">All</button>${cats.map((c) => `<button class="chip ${f.cat === c ? 'on' : ''}" data-c="${esc(c)}">${esc(c)}</button>`).join('')}</div>
    <div id="alist"></div>`;
  $('#settings').onclick = settingsSheet;
  const draw = () => {
    const q = f.q.toLowerCase();
    const list = state.txs.filter((t) => (!f.cat || t.category === f.cat) && (!q || [t.merchant, t.description, t.category, t.subcategory, ...t.items.map((i) => i.name)].join(' ').toLowerCase().includes(q)))
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt).slice(0, 300);
    if (!list.length) { $('#alist').innerHTML = `<div class="empty">${state.txs.length ? 'Nothing matches.' : 'Nothing here yet. Tap + to add your first purchase.'}</div>`; return; }
    const byDay = {};
    for (const t of list) (byDay[t.date] = byDay[t.date] || []).push(t);
    $('#alist').innerHTML = Object.entries(byDay).map(([d, ts]) => {
      const net = ts.filter(isSpending).reduce((s, t) => s - t.amount, 0);
      return `<div class="day-head"><span>${dayLabel(d)}</span><span>${net ? fmt(net) : ''}</span></div><div style="padding:0 16px">${txList(ts)}</div>`;
    }).join('');
    bindTxList($('#alist'));
  };
  $('#q').addEventListener('input', (e) => { f.q = e.target.value; draw(); });
  view.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => { f.cat = b.dataset.c; renderActivity(); }));
  draw();
}

function showCategory(cat, month) {
  const txs = monthTx(month).filter((t) => t.category === cat && isSpending(t)).sort((a, b) => b.date.localeCompare(a.date));
  const bySub = {}, byItemCat = {};
  for (const t of txs) bySub[t.subcategory] = (bySub[t.subcategory] || 0) - t.amount;
  for (const t of txs) for (const it of t.items) if (it.total) byItemCat[it.category] = (byItemCat[it.category] || 0) + it.total;
  const total = txs.reduce((s, t) => s - t.amount, 0);
  const subs = Object.entries(bySub).sort((a, b) => b[1] - a[1]);
  const ic = Object.entries(byItemCat).sort((a, b) => b[1] - a[1]);
  // 6-month history
  const months = []; for (let i = 5; i >= 0; i--) { const d = new Date(+month.slice(0, 4), +month.slice(5) - 1 - i, 1); months.push(fmtDate(d).slice(0, 7)); }
  const hist = months.map((mm) => ({ label: MONTHS[+mm.slice(5) - 1].slice(0, 3), v: spendOf(monthTx(mm).filter((t) => t.category === cat)), color: mm === month ? colorFor(cat) : 'var(--line)' }));
  hist.forEach((h) => (h.top = h.v ? fmt0(h.v) : ''));
  openSheet(`<div class="row" style="margin:6px 44px 14px 4px">${icon(cat, 44)}<div><h3 style="margin:0">${esc(cat)}</h3><div class="muted small">${fmt(total)} in ${MONTHS[+month.slice(5) - 1]}</div></div></div>
    <div class="card">${barChart(hist)}</div>
    <h4>Breakdown</h4><div class="list">${subs.map(([s, v]) => `<div class="li"><span class="grow"><span class="t">${esc(s)}</span><span class="bar"><i style="width:${(v / subs[0][1]) * 100}%;background:${colorFor(cat)}"></i></span></span><span class="amt">${fmt(v)}</span></div>`).join('')}</div>
    ${ic.length ? `<h4>From your receipts, by item type</h4><div class="list">${ic.map(([s, v]) => `<div class="li"><span class="grow t">${esc(s)}</span><span class="amt">${fmt(v)}</span></div>`).join('')}</div>` : ''}
    <h4>Transactions</h4>${txList(txs)}`, (el) => bindTxList(el));
}

function sourceLabel(s) { return { csv: 'Bank statement', applepay: 'Apple Pay', receipt: 'Receipt', dictation: 'Spoken', manual: 'Typed' }[s] || s; }

function showTx(id) {
  const t = state.txs.find((x) => x.id === id);
  if (!t) return;
  const allCats = [...new Set([...MERCHANT_RULES.map((r) => r[0]), ...state.txs.map((x) => x.category)])].sort();
  openSheet(`<div style="text-align:center;margin:8px 0 16px">${icon(t.category, 56).replace('class="ico"', 'class="ico" style="margin:0 auto 10px;border-radius:18px"')}
      <div style="font-size:20px;font-weight:700">${esc(t.merchant || t.category)}</div>
      <div style="font-size:38px;font-weight:750;letter-spacing:-.03em" class="num ${t.amount > 0 ? 'pos' : ''}">${t.amount > 0 ? '+' : '−'}${fmt(Math.abs(t.amount))}</div>
      <div class="muted small">${dayLabel(t.date)}${t.time ? ', ' + t.time : ''}</div></div>
    <div class="card"><div class="row between"><span class="muted">Category</span><span style="font-weight:600">${esc(t.category)} › ${esc(t.subcategory)}</span></div>
      <div class="row between" style="margin-top:10px;align-items:flex-start"><span class="muted">From</span><span style="text-align:right">${t.sources.map((s) => `<span class="tag">${sourceLabel(s)}</span>`).join('')}</span></div>
      ${t.sources.length > 1 ? `<p class="small muted" style="margin:6px 0 0">Found in ${t.sources.length} places and joined together, so it's only counted once.</p>` : ''}
      ${t.how === 'invented' ? `<p class="small muted" style="margin:6px 0 0">New place, so ${APP_NAME} made a group for it automatically.</p>` : ''}
      ${t.description && t.description !== t.merchant ? `<p class="small muted" style="margin:8px 0 0">${esc(t.description)}</p>` : ''}</div>
    <h4>Items${t.items.length ? ` · ${t.items.length}` : ''}</h4><div class="list">${t.items.map((i, n) => `<div class="li"><span class="grow"><span class="t">${i.qty > 1 ? i.qty + ' × ' : ''}${esc(i.name)}</span><span class="s">${esc(i.category)} › ${esc(i.product)}${i.perUnit ? ` · ${fmt(i.perUnit)}${i.perUnitLabel}` : ''}${i.discount ? ` · saved ${fmt(i.discount)}` : ''}</span></span><span class="amt">${i.total != null ? fmt(i.total) : ''}</span><button class="x" data-rmi="${n}" aria-label="Remove item">✕</button></div>`).join('')}
      <div style="padding:0 16px">${itemAdder()}</div></div>
    ${t.items.length ? (() => { const sum = t.items.reduce((s2, i) => s2 + (i.total || 0), 0); return sum && Math.abs(sum - Math.abs(t.amount)) > 5 ? `<p class="small muted" style="margin:6px 4px">Items add up to ${fmt(sum)} of ${fmt(Math.abs(t.amount))}.</p>` : ''; })() : ''}
    <details style="margin:16px 4px"><summary>Wrong category? (optional)</summary>
      <p class="small muted">Pick the right one and ${APP_NAME} will remember it for ${esc(t.merchant || 'this place')} from now on.</p>
      <label class="f">Category</label><input type="text" id="ecat" list="catlist" value="${esc(t.category)}"><datalist id="catlist">${allCats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
      <label class="f">Sub-category</label><input type="text" id="esub" value="${esc(t.subcategory)}">
      <button class="btn secondary" id="savecat" style="margin-top:10px">Save and remember</button>
    </details>
    <button class="btn danger" id="deltx">Delete</button>`, (el) => {
    $('#savecat', el).onclick = async () => {
      const c = $('#ecat', el).value.trim(), s = $('#esub', el).value.trim() || c;
      if (!c) return;
      learnMerchant(state.learned, t.merchantKey, c, s);
      const changed = [];
      for (const x of state.txs) if (x.id === t.id || (t.merchantKey && x.merchantKey === t.merchantKey && !x.userCategory)) { x.category = c; x.subcategory = s; x.how = 'learned'; if (x.id === t.id) x.userCategory = true; changed.push(x); }
      await db.putManyTx(changed); await saveLearned();
      closeSheet(); rerender(); toast(`Updated ${changed.length} ${changed.length === 1 ? 'entry' : 'entries'}`);
    };
    const saveItems = async () => {
      t.items = t.items.map((i) => enrichItem(i, state.learned));
      if (!t.userCategory) { const c = categorize({ amount: t.amount, merchant: t.merchant, description: t.description, items: t.items }, state.learned); if (c.how !== 'invented' || t.how === 'invented') { t.category = c.category; t.subcategory = c.subcategory; t.how = c.how; } }
      await db.putTx(t); showTx(t.id); rerenderBehind();
    };
    bindItemAdder(el, (it) => { if (it.total == null && !t.items.length) it.total = Math.abs(t.amount); t.items.push({ ...it, addedByHand: true }); saveItems(); });
    el.querySelectorAll('[data-rmi]').forEach((b) => (b.onclick = () => { t.items.splice(+b.dataset.rmi, 1); saveItems(); }));
    $('#deltx', el).onclick = async () => { await db.delTx(t.id); state.txs = state.txs.filter((x) => x.id !== t.id); closeSheet(); rerender(); toast('Deleted'); };
  });
}

// ---------- Add ----------
function addSheet() {
  openSheet(`<h3>Add</h3>
    <button class="action" data-a="say"><span class="ico">${SVG.mic}</span><span class="grow"><b>Say or type it</b><span class="s">“$4.50 coffee at Gloria Jeans”</span></span></button>
    <button class="action" data-a="scan"><span class="ico">${SVG.camera}</span><span class="grow"><b>Scan a receipt</b><span class="s">Reads every item, on your phone</span></span></button>
    <button class="action" data-a="import"><span class="ico">${SVG.file}</span><span class="grow"><b>Import a bank statement</b><span class="s">CSV from any Australian bank, or your Apple Pay log</span></span></button>
    <button class="action" data-a="applepay"><span class="ico">${SVG.phone}</span><span class="grow"><b>Set up Apple Pay capture</b><span class="s">Notes every tap automatically</span></span></button>`, (el) => {
    el.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => ({ say: saySheet, scan: () => { closeSheet(); $('#photo-input').click(); }, import: () => { closeSheet(); $('#file-input').click(); }, applepay: applePayGuide })[b.dataset.a]()));
  });
}

function saySheet() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  openSheet(`<h3>Say or type it</h3>
    <div class="say-wrap"><textarea id="say" placeholder="Spent $45 at Woolworths on milk and bread"></textarea>
    <button class="mic" id="mic" aria-label="Dictate">${SVG.mic}</button></div>
    <div id="mic-hint" class="okbox small" style="margin-top:8px" hidden>Tap the <b>microphone key</b> at the bottom right of your keyboard (next to the space bar) and speak. Tap it again when you're done.</div>
    <p class="small muted" style="margin:8px 4px">Say it in any order, e.g. “chicken kebab $18.50 from Kebabs on High”, “milk $3.10 and bread $4.50 at Coles yesterday”, “got paid $1,200”. One per line for several.</p>
    <div id="say-preview"></div>
    <button class="btn" id="say-save" style="margin-top:12px" disabled>Save</button>`, (el) => {
    const ta = $('#say', el), pv = $('#say-preview', el), sv = $('#say-save', el), mic = $('#mic', el);
    let parsed = null;
    const update = () => {
      const lines = ta.value.split(/\n+/).map((l) => l.trim()).filter(Boolean);
      parsed = lines.map((l) => parseSpoken(l));
      pv.innerHTML = parsed.map((r) => {
        if (!r.ok) return `<div class="preview bad">${esc(r.reason)}</div>`;
        const c = categorize({ amount: r.amount, merchant: r.merchant, description: r.description, items: r.items.map((i) => enrichItem(i, state.learned)) }, state.learned);
        return `<div class="preview row">${icon(c.category, 34)}<span class="grow"><b style="display:block">${esc(r.merchant || r.items.map((i) => i.name).join(', ') || c.category)}</b><span class="small muted">${dayLabel(r.date)}${r.time ? ' ' + r.time : ''} · ${esc(c.category)} › ${esc(c.subcategory)}${r.items.length ? ' · ' + r.items.map((i) => esc(i.name)).join(', ') : ''}</span></span><b class="num ${r.amount > 0 ? 'pos' : ''}">${r.amount > 0 ? '+' : '−'}${fmt(Math.abs(r.amount))}</b></div>`;
      }).join('');
      sv.disabled = !parsed.some((r) => r.ok);
    };
    ta.addEventListener('input', update);
    // iPhone Home Screen apps don't allow the web speech service, so use the keyboard's own dictation there.
    const iosApp = /iPhone|iPad|iPod/.test(navigator.userAgent) && (navigator.standalone || matchMedia('(display-mode: standalone)').matches);
    const hint = () => { ta.focus(); $('#mic-hint', el).hidden = false; };
    mic.onclick = () => {
      if (!SR || iosApp) { hint(); return; }
      const rec = new SR(); rec.lang = 'en-AU'; rec.interimResults = true;
      const base = ta.value ? ta.value.trimEnd() + '\n' : '';
      mic.classList.add('live');
      rec.onresult = (e) => { ta.value = base + [...e.results].map((r) => r[0].transcript).join(''); update(); };
      rec.onerror = () => { mic.classList.remove('live'); hint(); };
      rec.onend = () => mic.classList.remove('live');
      try { rec.start(); } catch { mic.classList.remove('live'); }
    };
    sv.onclick = async () => {
      const raws = parsed.filter((r) => r.ok).map((r) => ({ date: r.date, amount: r.amount, merchant: r.merchant, description: r.description, items: r.items, source: 'dictation', rawText: r.description, time: r.time }));
      const res = await ingest(raws);
      closeSheet(); rerender();
      toast(res.merged ? 'Saved and matched to an entry you already had, so it counts once' : `Saved ${res.added} ${res.added === 1 ? 'entry' : 'entries'}`);
    };
    ta.focus(); // inside the tap, so iOS opens the keyboard (with its mic key) straight away
  });
}

async function onPhoto(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  openSheet(`<h3>Reading your receipt</h3><p class="small muted" id="ocr-status">Getting ready. The first time takes a little longer while the reader loads; after that it works offline.</p><div class="progress"><i id="ocr-bar"></i></div>`);
  try {
    const { readReceipt } = await import('./ocr.js');
    const text = await readReceipt(file, (m) => {
      const s = $('#ocr-status'), b = $('#ocr-bar');
      if (!s || !b) return;
      s.textContent = ({ 'loading tesseract core': 'Loading the receipt reader', 'loading language traineddata': 'Loading the receipt reader', 'initializing api': 'Starting up', 'recognizing text': 'Reading the text', 'preparing photo': 'Preparing the photo' }[m.status] || m.status) + '…';
      b.style.width = Math.round((m.progress || 0) * 100) + '%';
    });
    showReceiptReview(parseReceipt(text), text);
  } catch (err) {
    openSheet(`<h3>Couldn't read that receipt</h3><p>${esc(err.message || err)}</p><p class="small muted">Try a flatter, brighter photo, or just say the total instead.</p>`);
  }
}

// Type an item yourself: "Chicken kebab 18.50", "2 x milk 3.10". Price is optional.
function itemAdder() {
  return `<div class="row" style="gap:8px;padding:10px 0 6px"><input type="text" id="item-new" placeholder="Add item, e.g. Chicken kebab 18.50" autocomplete="off"><button class="btn secondary" id="item-add" style="width:auto;padding:12px 16px">Add</button></div>`;
}
function bindItemAdder(el, onAdd) {
  const inp = $('#item-new', el), btn = $('#item-add', el);
  const go = () => { const it = parseItemLine(inp.value); if (!it) return inp.focus(); onAdd(it); setTimeout(() => { const n = $('#item-new'); if (n) n.focus(); }, 0); };
  btn.onclick = go;
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
}

function showReceiptReview(r, rawText) {
  const items = r.items.map((i) => ({ ...i }));
  const draw = () => {
    const sum = items.reduce((s, i) => s + (i.total || 0), 0);
    openSheet(`<h3>Check the receipt</h3>
      <div class="card"><label class="f" style="margin-top:0">Shop</label><input type="text" id="r-m" value="${esc(r.merchant)}">
        <div class="grid2"><div><label class="f">Date</label><input type="date" id="r-d" value="${r.date}"></div>
        <div><label class="f">Total paid ($)</label><input type="number" inputmode="decimal" step="0.01" id="r-t" value="${r.total != null ? (r.total / 100).toFixed(2) : ''}"></div></div></div>
      <h4>${items.length} items found${items.length ? ` · ${fmt(sum)}` : ''}</h4>
      ${r.total != null && items.length && Math.abs(sum - r.total) > 5 ? `<p class="small" style="margin:0 4px 8px;color:var(--warn)">Items add up to ${fmt(sum)}, not ${fmt(r.total)}. Some lines may have been misread; the total is what gets counted.</p>` : ''}
      <div class="card" style="padding:6px 16px">${items.map((i, n) => `<div class="item-edit"><span class="grow">${i.qty > 1 ? i.qty + ' × ' : ''}${esc(i.name)}</span><span class="num">${i.total != null ? fmt(i.total) : ''}</span><button class="x" data-rm="${n}" aria-label="Remove">✕</button></div>`).join('') || '<p class="muted small">No item lines on this one. Add what you bought below if you like; the total is saved either way.</p>'}
        ${itemAdder()}</div>
      <button class="btn" id="r-save" style="margin-top:12px">Save receipt</button>
      <details style="margin:12px 4px"><summary>Show what was read</summary><pre class="small muted" style="white-space:pre-wrap">${esc(rawText)}</pre></details>`, (el) => {
      const keep = () => { r.merchant = $('#r-m').value; r.date = $('#r-d').value; const tv = parseFloat($('#r-t').value); r.total = isNaN(tv) ? r.total : Math.round(tv * 100); };
      el.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => { keep(); items.splice(+b.dataset.rm, 1); draw(); }));
      bindItemAdder(el, (it) => { keep(); if (it.total == null && !items.length && r.total) it.total = r.total; items.push({ ...it, addedByHand: true }); draw(); });
      $('#r-save', el).onclick = async () => {
        const total = Math.round(parseFloat($('#r-t').value) * 100) || sum;
        if (!total) return toast('Need a total to save');
        const res = await ingest([{ date: $('#r-d').value || todayStr(), amount: -Math.abs(total), merchant: $('#r-m').value.trim(), items, source: 'receipt', description: '', rawText, time: r.time }]);
        closeSheet(); rerender();
        toast(res.merged ? 'Saved and matched to an entry you already had, so it counts once' : 'Receipt saved');
      };
    });
  };
  draw();
}

async function onFiles(e) {
  const files = [...e.target.files];
  e.target.value = '';
  let added = 0, merged = 0, dupes = 0;
  const failed = [];
  for (const f of files) {
    const text = await f.text();
    if (/\.json$/i.test(f.name) || text.trim().startsWith('{')) { await restoreBackup(text); return; }
    let raws;
    if (looksLikeApplePayLog(text)) raws = parseApplePayLog(text).map((r) => ({ ...r, source: 'applepay', importKey: applePayKey(r) }));
    else {
      const p = parseBankCSV(text);
      if (!p.ok) { failed.push(`${f.name}: ${p.reason}`); continue; }
      raws = p.rows.map((r) => ({ ...r, source: 'csv', importKeyBase: csvKey(r) }));
    }
    const res = await ingest(raws);
    added += res.added; merged += res.merged; dupes += res.dupes;
  }
  rerender();
  openSheet(`<h3>Import finished</h3>
    <div class="three"><div class="mini"><div class="l">New</div><div class="v">${added}</div></div><div class="mini"><div class="l">Matched</div><div class="v">${merged}</div></div><div class="mini"><div class="l">Skipped</div><div class="v">${dupes}</div></div></div>
    <p class="small muted" style="margin:10px 4px">Matched means it was already in from a receipt or Apple Pay, so it's counted once. Skipped were already imported.</p>
    ${failed.map((x) => `<div class="warnbox" style="margin-top:8px">${esc(x)}</div>`).join('')}`);
}

// ---------- Insights ----------
function productIndex() {
  const idx = {};
  for (const t of state.txs) for (const i of t.items) {
    if (!i.product || i.total == null) continue;
    const p = (idx[i.product] = idx[i.product] || { product: i.product, category: i.category, buys: [], spend: 0, qty: 0 });
    p.buys.push({ date: t.date, total: i.total, qty: i.qty || 1, unitPrice: i.unitPrice, perUnit: i.perUnit, perUnitLabel: i.perUnitLabel, name: i.name, shop: t.merchant });
    p.spend += i.total; p.qty += i.qty || 1;
  }
  return Object.values(idx).map((p) => { p.buys.sort((a, b) => a.date.localeCompare(b.date)); return p; });
}

function renderInsights() {
  const tabs = [['spending', 'Spending'], ['items', 'Items'], ['cashflow', 'Cash flow']];
  view.innerHTML = `<div class="page-head"><h1>Insights</h1><button class="icon-btn" id="settings" aria-label="Settings">${SVG.gear}</button></div>
    <div class="seg">${tabs.map(([k, l]) => `<button data-seg="${k}" class="${state.insight === k ? 'on' : ''}">${l}</button>`).join('')}</div><div id="ibody"></div>`;
  $('#settings').onclick = settingsSheet;
  view.querySelectorAll('[data-seg]').forEach((b) => (b.onclick = () => { state.insight = b.dataset.seg; renderInsights(); }));
  ({ spending: insSpending, items: insItems, cashflow: insCash })[state.insight]($('#ibody'));
}

function insSpending(el) {
  const m = state.month;
  const [y, mo] = m.split('-').map(Number);
  const txs = monthTx(m), pm = prevMonthOf(m);
  const byCat = {}, prevCat = {};
  for (const t of txs.filter(isSpending)) byCat[t.category] = (byCat[t.category] || 0) - t.amount;
  for (const t of monthTx(pm).filter(isSpending)) prevCat[t.category] = (prevCat[t.category] || 0) - t.amount;
  const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  el.innerHTML = `<div class="row between" style="margin:0 16px 10px"><button class="icon-btn" id="pm" aria-label="Previous month">‹</button><b style="font-size:17px">${MONTHS[mo - 1]} ${y}</b><button class="icon-btn" id="nm" aria-label="Next month">›</button></div>
    <div style="margin:0 16px">${monthCard(m)}</div>
    ${cats.length ? `<div class="sec"><div class="sec-head"><h2>By category</h2></div><div class="list">${cats.map(([c, v]) => {
      const p = prevCat[c] || 0, d = p ? (v - p) / p : 0;
      return `<button class="li" data-cat="${esc(c)}">${icon(c)}<span class="grow"><span class="row between"><span class="t">${esc(c)}</span><span class="amt">${fmt(v)}</span></span><span class="row between"><span class="bar grow"><i style="width:${(v / cats[0][1]) * 100}%;background:${colorFor(c)}"></i></span>${p ? `<span class="small ${d > 0 ? 'bad' : 'pos'}" style="width:52px;text-align:right">${d > 0 ? '▲' : '▼'}${Math.abs(d * 100).toFixed(0)}%</span>` : '<span style="width:52px"></span>'}</span></span></button>`;
    }).join('')}</div></div>` : `<div class="empty">No spending recorded in ${MONTHS[mo - 1]}.</div>`}`;
  $('#pm', el).onclick = () => { state.month = prevMonthOf(m); renderInsights(); };
  $('#nm', el).onclick = () => { state.month = fmtDate(new Date(y, mo, 1)).slice(0, 7); renderInsights(); };
  el.querySelectorAll('[data-cat]').forEach((b) => (b.onclick = () => showCategory(b.dataset.cat, m)));
}

function insItems(el) {
  const list = productIndex().sort((a, b) => b.spend - a.spend);
  if (!list.length) { el.innerHTML = `<div class="empty">Items appear here once you save receipts or say things like “milk $3.10 and bread $4.50”. Then you can follow prices and how much you buy, month by month and season by season.</div>`; return; }
  el.innerHTML = `<div style="padding:0 16px 10px"><input type="search" id="isearch" placeholder="Search items, e.g. milk"></div><div id="ilist" style="padding:0 16px"></div>`;
  const draw = (q) => {
    const f = list.filter((p) => !q || p.product.toLowerCase().includes(q) || p.category.toLowerCase().includes(q));
    $('#ilist').innerHTML = `<div class="list">${f.map((p) => {
      const key = (b) => b.perUnit || b.unitPrice;
      const last = p.buys[p.buys.length - 1], first = p.buys.find(key);
      const lk = [...p.buys].reverse().find(key);
      const change = first && lk && first !== lk ? (key(lk) - key(first)) / key(first) : 0;
      return `<button class="li" data-p="${esc(p.product)}">${icon(p.category).replace(/>[^<]*<\/span>$/, `>${esc(p.product[0])}</span>`)}
      <span class="grow"><span class="t">${esc(p.product)}</span><span class="s">${esc(p.category)} · bought ${p.buys.length}×${last.unitPrice ? ` · last ${fmt(last.unitPrice)}` : ''}</span></span>
      <span style="text-align:right"><span class="amt" style="display:block">${p.spend < 10000 ? fmt(p.spend) : fmt0(p.spend)}</span>${change ? `<span class="small ${change > 0 ? 'bad' : 'pos'}">${change > 0 ? '▲' : '▼'}${Math.abs(change * 100).toFixed(0)}%</span>` : ''}</span></button>`;
    }).join('')}</div>`;
    $('#ilist').querySelectorAll('[data-p]').forEach((b) => (b.onclick = () => showProduct(list.find((p) => p.product === b.dataset.p))));
  };
  $('#isearch').addEventListener('input', (e) => draw(e.target.value.trim().toLowerCase()));
  draw('');
}

function insCash(el) {
  const months = []; const now = new Date();
  for (let i = 5; i >= 0; i--) months.push(fmtDate(new Date(now.getFullYear(), now.getMonth() - i, 1)).slice(0, 7));
  const rows = months.map((m) => ({ m, inc: earnOf(monthTx(m)), out: spendOf(monthTx(m)) }));
  const max = Math.max(1, ...rows.map((r) => Math.max(r.inc, r.out)));
  const W = 340, H = 150, bw = W / rows.length;
  const tot = rows.reduce((a, r) => ({ inc: a.inc + r.inc, out: a.out + r.out }), { inc: 0, out: 0 });
  el.innerHTML = `<div style="margin:0 16px"><div class="three"><div class="mini"><div class="l">In (6 mo)</div><div class="v pos">${fmt0(tot.inc)}</div></div><div class="mini"><div class="l">Out</div><div class="v">${fmt0(tot.out)}</div></div><div class="mini"><div class="l">Kept</div><div class="v ${tot.inc - tot.out < 0 ? 'bad' : ''}">${fmt0(tot.inc - tot.out)}</div></div></div>
    <div class="card" style="margin-top:10px"><svg class="chart" viewBox="0 0 ${W} ${H + 16}" role="img" aria-label="Money in and out per month">
    ${rows.map((r, i) => { const x = i * bw + bw * 0.18, w = bw * 0.3, hi = (r.inc / max) * (H - 10), ho = (r.out / max) * (H - 10); return `<rect x="${x}" y="${H - hi}" width="${w}" height="${hi}" rx="4" fill="var(--accent)"/><rect x="${x + w + 3}" y="${H - ho}" width="${w}" height="${ho}" rx="4" fill="var(--line)"/><text x="${i * bw + bw / 2}" y="${H + 13}" text-anchor="middle">${MONTHS[+r.m.slice(5) - 1].slice(0, 3)}</text>`; }).join('')}
    </svg><div class="row small muted" style="gap:14px;margin-top:6px"><span><b style="display:inline-block;width:10px;height:10px;border-radius:3px;background:var(--accent)"></b> Money in</span><span><b style="display:inline-block;width:10px;height:10px;border-radius:3px;background:var(--line)"></b> Spending</span></div></div>
    <div class="list" style="margin-top:10px">${rows.slice().reverse().map((r) => `<div class="li"><span class="grow t">${MONTHS[+r.m.slice(5) - 1]}</span><span class="small muted">${fmt0(r.inc)} in · ${fmt0(r.out)} out</span><span class="amt ${r.inc - r.out < 0 ? 'bad' : 'pos'}" style="width:76px;text-align:right">${r.inc - r.out >= 0 ? '+' : '−'}${fmt0(Math.abs(r.inc - r.out))}</span></div>`).join('')}</div></div>`;
}

function lineChart(points, { h = 150, fmtY = fmt } = {}) {
  if (points.length < 2) return '';
  const W = 340, H = h, pad = { l: 48, r: 8, t: 10, b: 20 };
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys, 0), y1 = Math.max(...ys) * 1.1 || 1;
  const X = (x) => pad.l + ((x - x0) / Math.max(1, x1 - x0)) * (W - pad.l - pad.r);
  const Y = (y) => pad.t + (1 - (y - y0) / Math.max(1, y1 - y0)) * (H - pad.t - pad.b);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join('');
  const ticks = [y0, (y0 + y1) / 2, y1];
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">
    ${ticks.map((t) => `<line x1="${pad.l}" x2="${W - pad.r}" y1="${Y(t)}" y2="${Y(t)}" stroke="var(--line)"/><text x="${pad.l - 5}" y="${Y(t) + 3}" text-anchor="end">${fmtY(t)}</text>`).join('')}
    ${y0 < 0 ? `<line x1="${pad.l}" x2="${W - pad.r}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--bad)" stroke-dasharray="3 3"/>` : ''}
    <path d="${path}L${X(points[points.length - 1].x)},${Y(y0)}L${X(points[0].x)},${Y(y0)}Z" fill="var(--accent)" opacity=".08"/>
    <path d="${path}" fill="none" stroke="var(--accent)" stroke-width="2.4" stroke-linejoin="round"/>
    ${points.length < 40 ? points.map((p) => `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="3" fill="var(--accent)"/>`).join('') : ''}
    <text x="${pad.l}" y="${H - 4}">${points[0].label || ''}</text><text x="${W - pad.r}" y="${H - 4}" text-anchor="end">${points[points.length - 1].label || ''}</text></svg>`;
}

function barChart(bars, { h = 130 } = {}) {
  const W = 340, H = h, pad = { l: 4, r: 4, t: 16, b: 18 };
  const max = Math.max(...bars.map((b) => b.v), 1);
  const bw = (W - pad.l - pad.r) / bars.length;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">${bars.map((b, i) => {
    const bh = (b.v / max) * (H - pad.t - pad.b), x = pad.l + i * bw + 3;
    return `<rect x="${x}" y="${H - pad.b - bh}" width="${Math.max(2, bw - 6)}" height="${bh}" rx="4" fill="${b.color || 'var(--accent)'}"/>
      <text x="${x + (bw - 6) / 2}" y="${H - 5}" text-anchor="middle">${esc(b.label)}</text>
      ${b.v ? `<text x="${x + (bw - 6) / 2}" y="${H - pad.b - bh - 4}" text-anchor="middle">${esc(b.top || '')}</text>` : ''}`;
  }).join('')}</svg>`;
}

function showProduct(p) {
  if (!p) return;
  const usePer = p.buys.filter((b) => b.perUnit).length >= p.buys.length * 0.6;
  const unitLabel = usePer ? (p.buys.find((b) => b.perUnitLabel) || {}).perUnitLabel : ' each';
  const pts = p.buys.filter((b) => (usePer ? b.perUnit : b.unitPrice)).map((b) => ({ x: Date.parse(b.date) / 864e5, y: usePer ? b.perUnit : b.unitPrice, label: b.date.slice(2, 7).split('-').reverse().join('/') }));
  const now = new Date(), months = [];
  for (let i = 11; i >= 0; i--) months.push(fmtDate(new Date(now.getFullYear(), now.getMonth() - i, 1)).slice(0, 7));
  const mBars = months.map((m) => { const v = p.buys.filter((b) => b.date.startsWith(m)).reduce((s, b) => s + b.total, 0); return { label: MONTHS[+m.slice(5) - 1][0], v, top: v ? fmt0(v).replace('$', '') : '' }; });
  const seasons = { Summer: [], Autumn: [], Winter: [], Spring: [] };
  for (const b of p.buys) seasons[season(b.date)].push(b);
  const monthsSeen = new Set(p.buys.map((b) => b.date.slice(0, 7)));
  const sBars = Object.entries(seasons).map(([s, bs]) => {
    const ms = [...monthsSeen].filter((m) => season(m + '-01') === s).length || 1;
    const q = bs.reduce((t, b) => t + b.qty, 0) / ms;
    return { label: s, v: q, top: bs.length ? q.toFixed(1) : '', color: { Summer: '#e07a3f', Autumn: '#b88a1b', Winter: '#3d6fb6', Spring: '#2f9e6e' }[s] };
  });
  const avg = pts.length ? pts.reduce((s, x) => s + x.y, 0) / pts.length : 0;
  const last = pts.length ? pts[pts.length - 1].y : 0;
  openSheet(`<h3>${esc(p.product)}</h3>
    <div class="three"><div class="mini"><div class="l">Last price</div><div class="v">${fmt(last)}<span class="small muted">${esc(unitLabel || '')}</span></div></div>
    <div class="mini"><div class="l">Average</div><div class="v">${fmt(avg)}</div></div>
    <div class="mini"><div class="l">Total spent</div><div class="v">${p.spend < 10000 ? fmt(p.spend) : fmt0(p.spend)}</div></div></div>
    ${pts.length > 1 ? `<h4>Price over time (${esc((unitLabel || '').replace('/', 'per ').trim())})</h4><div class="card">${lineChart(pts)}</div>` : ''}
    <h4>Spend per month</h4><div class="card">${barChart(mBars)}</div>
    <h4>How many per month, by season</h4><div class="card">${barChart(sBars)}<p class="small muted" style="margin:6px 0 0">Summer Dec–Feb · Autumn Mar–May · Winter Jun–Aug · Spring Sep–Nov</p></div>
    <h4>Purchases</h4><div class="list">${p.buys.slice().reverse().map((b) => `<div class="li"><span class="grow"><span class="t">${esc(b.name)}</span><span class="s">${niceDate(b.date)}${b.shop ? ' · ' + esc(b.shop) : ''}${b.qty > 1 ? ` · ${b.qty} ×` : ''}</span></span><span class="amt">${fmt(b.total)}</span></div>`).join('')}</div>`);
}

// ---------- Plan ----------
function defaultPlan() {
  return { balance: 0, buffer: 0, rate: 0, hoursPerWeek: 0, payEvery: 'fortnightly', nextPayDay: '', bills: [{ name: 'Rent', amount: 0, every: 'weekly', next: '' }, { name: 'Phone', amount: 0, every: 'monthly', next: '' }], variable: [{ name: 'Petrol', perWeek: 0 }, { name: 'Groceries', perWeek: 0 }], planned: [] };
}
async function savePlan() { await db.setKV('plan', state.plan); }
function avgWeekly(match) {
  const since = addDays(todayStr(), -84);
  return Math.round(state.txs.filter((t) => t.date >= since && isSpending(t) && match(t)).reduce((s, t) => s - t.amount, 0) / 12);
}
function guessVariable(name) {
  const n = (name || '').toLowerCase();
  if (!n) return 0;
  if (/petrol|fuel/.test(n)) return avgWeekly((t) => t.subcategory === 'Fuel');
  if (/grocer|food shop/.test(n)) return avgWeekly((t) => t.category === 'Groceries');
  if (/eat|take ?away|cafe|coffee/.test(n)) return avgWeekly((t) => t.category === 'Eating out');
  const c = [...new Set(state.txs.map((t) => t.category))].find((x) => x.toLowerCase().includes(n) || n.includes(x.toLowerCase()));
  return c ? avgWeekly((t) => t.category === c) : 0;
}

function renderPlan() {
  const p = state.plan, today = todayStr();
  if (!state.range) state.range = { from: today, to: fmtDate(new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0)) };
  const r = state.range;
  const ready = planReady();
  const f = forecast(p, r.from, r.to, today);
  const step = Math.max(1, Math.floor(f.days.length / 60));
  const chartPts = f.days.filter((d, i) => i % step === 0 || d.date === r.to).map((d) => ({ x: Date.parse(d.date) / 864e5, y: d.balance, label: d.date.slice(5).split('-').reverse().join('/') }));
  const dollars = (c) => (c ? (c / 100).toString() : '');
  const freqSel = (v, attrs) => `<select ${attrs}>${['weekly', 'fortnightly', 'monthly', 'quarterly', 'yearly'].map((o) => `<option ${o === v ? 'selected' : ''}>${o}</option>`).join('')}</select>`;

  view.innerHTML = `
    <div class="page-head"><h1>Plan ahead</h1><button class="icon-btn" id="settings" aria-label="Settings">${SVG.gear}</button></div>
    <div class="chips" style="margin-bottom:10px">
      <button class="chip" data-q="next">Until next pay</button><button class="chip" data-q="eom">End of month</button><button class="chip" data-q="30">30 days</button><button class="chip" data-q="90">3 months</button><button class="chip" data-q="365">1 year</button>
    </div>
    <div style="margin:0 16px"><div class="grid2"><div><label class="f" style="margin-top:0">From</label><input type="date" id="rf" value="${r.from}"></div><div><label class="f" style="margin-top:0">To</label><input type="date" id="rt" value="${r.to}"></div></div></div>
    <div class="sec" style="margin-top:14px">
      ${!ready ? `<div class="card"><b>Fill in your pay below to see the forecast</b><p class="small muted" style="margin:4px 0 0">Take-home hourly rate, planned hours and next pay day, plus your bills. Then pick any dates above.</p></div>`
        : f.shortfall ? `<div class="warnbox">Money runs short on ${niceDate(f.shortfall.date)}: your balance drops to ${fmt0(f.shortfall.balance)}${p.buffer ? `, below your ${fmt0(p.buffer)} cushion` : ''}.${f.low && f.low.date !== f.shortfall.date ? ` Lowest point ${fmt0(f.low.balance)} on ${niceDate(f.low.date)}.` : ''}</div>`
        : `<div class="okbox">No shortfall in this period. Lowest balance ${fmt0(f.low ? f.low.balance : p.balance)}${f.low ? ` on ${niceDate(f.low.date)}` : ''}.</div>`}
      <div class="three" style="margin-top:10px">
        <div class="mini"><div class="l">Earnings</div><div class="v pos">${fmt0(f.earnings)}</div></div>
        <div class="mini"><div class="l">Expenses</div><div class="v">${fmt0(f.expenses)}</div></div>
        <div class="mini"><div class="l">Savings</div><div class="v ${f.savings < 0 ? 'bad' : ''}">${fmt0(f.savings)}</div></div>
      </div>
      ${chartPts.length > 1 ? `<div class="card" style="margin-top:10px"><div class="row between small muted" style="margin-bottom:6px"><span>Balance ${fmt0(f.startBalance)}</span><span>→ ${fmt0(f.endBalance)}</span></div>${lineChart(chartPts, { fmtY: fmt0 })}
        <p class="small muted" style="margin:8px 0 0">Bills ${fmt0(f.bills)} · everyday costs ${fmt0(f.variable)}${f.planned ? ` · one-offs ${fmt0(f.planned)}` : ''}</p></div>` : ''}
      ${f.events.length ? `<details class="card" style="margin-top:10px"><summary>${f.events.length} pay days and bills in this period</summary><div style="margin-top:8px">${f.events.map((e) => `<div class="row between small" style="padding:5px 0"><span>${niceDate(e.date)} · ${esc(e.name)}</span><span class="num ${e.amount > 0 ? 'pos' : ''}">${e.amount > 0 ? '+' : '−'}${fmt(Math.abs(e.amount))}</span></div>`).join('')}</div></details>` : ''}
    </div>

    <div class="sec"><div class="sec-head"><h2>Money now</h2></div><div class="card"><div class="grid2">
      <div><label class="f" style="margin-top:0">Balance today ($)</label><input type="number" inputmode="decimal" data-k="balance" value="${dollars(p.balance)}" placeholder="0"></div>
      <div><label class="f" style="margin-top:0">Warn me below ($)</label><input type="number" inputmode="decimal" data-k="buffer" value="${dollars(p.buffer)}" placeholder="0"></div>
    </div></div></div>

    <div class="sec"><div class="sec-head"><h2>Work and pay</h2></div><div class="card"><div class="grid2">
      <div><label class="f" style="margin-top:0">Take-home per hour ($)</label><input type="number" inputmode="decimal" data-k="rate" value="${dollars(p.rate)}" placeholder="after tax"></div>
      <div><label class="f" style="margin-top:0">Hours per week</label><input type="number" inputmode="decimal" data-k="hoursPerWeek" value="${p.hoursPerWeek || ''}" placeholder="0"></div>
      <div><label class="f">Paid every</label><select data-k="payEvery">${['weekly', 'fortnightly', 'monthly'].map((o) => `<option ${o === p.payEvery ? 'selected' : ''}>${o}</option>`).join('')}</select></div>
      <div><label class="f">Next pay day</label><input type="date" data-k="nextPayDay" value="${p.nextPayDay}"></div>
    </div>${f.payAmount ? `<p class="small muted" style="margin:10px 0 0">About ${fmt0(f.payAmount)} each pay day.</p>` : ''}</div></div>

    <div class="sec"><div class="sec-head"><h2>Fixed bills</h2></div><div class="card">${p.bills.map((b, i) => `<div style="padding:8px 0;border-bottom:1px solid var(--line)">
      <div class="row"><input type="text" data-b="${i}" data-k="name" value="${esc(b.name)}" placeholder="Bill name"><button class="x" data-delb="${i}" aria-label="Remove">✕</button></div>
      <div class="grid2" style="margin-top:8px"><input type="number" inputmode="decimal" data-b="${i}" data-k="amount" value="${dollars(b.amount)}" placeholder="$ amount">${freqSel(b.every, `data-b="${i}" data-k="every"`)}</div>
      <label class="f">Next due</label><input type="date" data-b="${i}" data-k="next" value="${b.next}"></div>`).join('')}
      <button class="btn secondary" id="addbill" style="margin-top:12px">Add a bill</button></div></div>

    <div class="sec"><div class="sec-head"><h2>Everyday costs</h2><span class="small muted">per week</span></div><div class="card">${p.variable.map((v, i) => { const g = guessVariable(v.name); return `<div class="row" style="padding:5px 0"><input type="text" data-v="${i}" data-k="name" value="${esc(v.name)}" placeholder="e.g. Petrol"><input type="number" inputmode="decimal" style="max-width:110px" data-v="${i}" data-k="perWeek" value="${dollars(v.perWeek)}" placeholder="$/week"><button class="x" data-delv="${i}" aria-label="Remove">✕</button></div>
      ${g && g !== v.perWeek ? `<button class="chip" data-usev="${i}" style="margin:0 0 6px;background:var(--accent-soft);color:var(--accent)">Use my average: ${fmt0(g)}/week</button>` : ''}`; }).join('')}
      <button class="btn secondary" id="addvar" style="margin-top:12px">Add a cost</button></div></div>

    <div class="sec"><div class="sec-head"><h2>One-off expenses</h2></div><div class="card">${p.planned.map((x, i) => `<div class="row" style="padding:5px 0"><input type="text" data-pl="${i}" data-k="name" value="${esc(x.name)}" placeholder="e.g. Car rego"><input type="number" inputmode="decimal" style="max-width:100px" data-pl="${i}" data-k="amount" value="${dollars(x.amount)}" placeholder="$"><button class="x" data-delp="${i}" aria-label="Remove">✕</button></div>
      <input type="date" data-pl="${i}" data-k="date" value="${x.date}" style="margin-bottom:8px">`).join('') || '<p class="small muted" style="margin:0">Things like a car service, a holiday or a birthday.</p>'}
      <button class="btn secondary" id="addplan" style="margin-top:12px">Add a one-off</button></div></div>
    <div style="height:10px"></div>`;

  $('#settings').onclick = settingsSheet;
  const cents = (v) => Math.round((parseFloat(v) || 0) * 100);
  view.querySelectorAll('[data-k]').forEach((inp) => inp.addEventListener('change', async () => {
    const k = inp.dataset.k, v = inp.value;
    const val = ['balance', 'buffer', 'rate', 'amount', 'perWeek'].includes(k) ? cents(v) : k === 'hoursPerWeek' ? parseFloat(v) || 0 : v;
    if (inp.dataset.b != null) p.bills[+inp.dataset.b][k] = val;
    else if (inp.dataset.v != null) p.variable[+inp.dataset.v][k] = val;
    else if (inp.dataset.pl != null) p.planned[+inp.dataset.pl][k] = val;
    else p[k] = val;
    await savePlan(); rerender();
  }));
  $('#rf').onchange = (e) => { r.from = e.target.value || today; if (r.to < r.from) r.to = r.from; rerender(); };
  $('#rt').onchange = (e) => { r.to = e.target.value || today; if (r.to < r.from) r.from = r.to; rerender(); };
  view.querySelectorAll('[data-q]').forEach((b) => (b.onclick = () => {
    const q = b.dataset.q, now = new Date();
    r.from = today;
    if (q === 'eom') r.to = fmtDate(new Date(now.getFullYear(), now.getMonth() + 1, 0));
    else if (q === 'next') { const nx = forecast(p, today, addDays(today, 62), today).events.find((e) => e.kind === 'pay' && e.date > today); r.to = nx ? addDays(nx.date, -1) : addDays(today, 14); }
    else r.to = addDays(today, +q);
    rerender();
  }));
  $('#addbill').onclick = async () => { p.bills.push({ name: '', amount: 0, every: 'monthly', next: '' }); await savePlan(); rerender(); };
  $('#addvar').onclick = async () => { p.variable.push({ name: '', perWeek: 0 }); await savePlan(); rerender(); };
  $('#addplan').onclick = async () => { p.planned.push({ name: '', amount: 0, date: '' }); await savePlan(); rerender(); };
  view.querySelectorAll('[data-delb]').forEach((b) => (b.onclick = async () => { p.bills.splice(+b.dataset.delb, 1); await savePlan(); rerender(); }));
  view.querySelectorAll('[data-delv]').forEach((b) => (b.onclick = async () => { p.variable.splice(+b.dataset.delv, 1); await savePlan(); rerender(); }));
  view.querySelectorAll('[data-delp]').forEach((b) => (b.onclick = async () => { p.planned.splice(+b.dataset.delp, 1); await savePlan(); rerender(); }));
  view.querySelectorAll('[data-usev]').forEach((b) => (b.onclick = async () => { const v = p.variable[+b.dataset.usev]; v.perWeek = guessVariable(v.name); await savePlan(); rerender(); }));
}

// ---------- Settings, backup, sample ----------
async function loadSample() {
  await ingest(sampleRaws());
  if (!planReady()) { state.plan = samplePlan(); await savePlan(); }
  rerender(); toast('Sample data loaded. Have a look around!');
}
async function clearSample() {
  const ids = state.txs.filter((t) => t.sample).map((t) => t.id);
  for (const id of ids) await db.delTx(id);
  state.txs = state.txs.filter((t) => !t.sample);
  state.learned = {}; await saveLearned();
  if (state.plan.sample) { state.plan = defaultPlan(); await savePlan(); }
  rerender(); toast('Sample data removed. Ready for your own.');
}

function settingsSheet() {
  const cats = new Set(state.txs.map((t) => t.category + '›' + t.subcategory));
  openSheet(`<h3>Settings</h3>
    <h4>Your data</h4>
    <div class="card"><p class="small muted" style="margin-top:0">Everything lives only on this phone. Save a backup now and then (to iCloud Drive or Files) so nothing is lost if the phone is.</p>
      <button class="btn" id="backup">Save a backup</button>
      <button class="btn secondary" id="restore">Restore a backup</button>
      <button class="btn secondary" id="csvout">Export as spreadsheets (CSV)</button>
      <p class="small muted" style="margin:10px 0 0">The backup is a complete, documented file (format ${SCHEMA_VERSION}): every entry with its labels, items, where it came from and the original text, plus your plan and notes. Any future app can import it.</p></div>
    <h4>Help make ${APP_NAME} better</h4>
    <button class="action" id="fbopen"><span class="ico">${SVG.feedback}</span><span class="grow"><b>Report a bug or idea</b><span class="s">Private notes you can share with Claude · ${(state.feedback || []).length} saved</span></span><span class="muted">›</span></button>
    <h4>Apple Pay capture</h4>
    <button class="action" id="apguide"><span class="ico">${SVG.phone}</span><span class="grow"><b>Setup steps</b><span class="s">An iPhone Shortcut notes every tap</span></span><span class="muted">›</span></button>
    <h4>About</h4>
    <div class="card small">
      <div class="row between"><span>Entries</span><b>${state.txs.length}</b></div>
      <div class="row between" style="margin-top:6px"><span>Categories in use</span><b>${cats.size}</b></div>
      <div class="row between" style="margin-top:6px"><span>Places learned</span><b>${Object.keys(state.learned.merchants || {}).length}</b></div>
      <div class="row between" style="margin-top:6px"><span>Version</span><b>${APP_VERSION}</b></div>
      <p class="muted" style="margin-bottom:0">No accounts, no tracking, no fees. Receipt reading runs on the phone, and nothing needs the internet after the first load.</p></div>
    ${state.txs.some((t) => t.sample) ? '<button class="btn secondary" id="rmsample" style="margin-top:12px">Remove sample data</button>' : (!state.txs.length ? '<button class="btn secondary" id="ldsample" style="margin-top:12px">Explore with sample data</button>' : '')}
    <button class="btn danger" id="wipe" style="margin-top:12px">Erase everything on this phone</button>`, (el) => {
    $('#backup', el).onclick = backup;
    $('#restore', el).onclick = () => $('#file-input').click();
    $('#csvout', el).onclick = exportCSV;
    $('#apguide', el).onclick = applePayGuide;
    $('#fbopen', el).onclick = feedbackSheet;
    const rs = $('#rmsample', el); if (rs) rs.onclick = () => { closeSheet(); clearSample(); };
    const ls = $('#ldsample', el); if (ls) ls.onclick = () => { closeSheet(); loadSample(); };
    $('#wipe', el).onclick = () => openSheet(`<h3>Erase everything?</h3><p>This deletes all entries, learned categories and your plan from this phone. Save a backup first if you might want it back.</p><button class="btn danger" id="wipe2">Yes, erase it all</button>`, (e2) => {
      $('#wipe2', e2).onclick = async () => { await db.clearAll(); state.txs = []; state.learned = {}; state.plan = defaultPlan(); state.flags = {}; closeSheet(); go('home'); toast('Erased'); };
    });
  });
}

async function shareOrDownload(name, text, type) {
  const blob = new Blob([text], { type });
  const file = new File([blob], name, { type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

const SCHEMA_VERSION = 1;
const SCHEMA_DOC = {
  about: 'Fiscus data export. Amounts are whole cents in AUD: negative = money out, positive = money in. Dates are YYYY-MM-DD (local). Full description: https://github.com/nomiMaster/fiscus/blob/main/DATA-FORMAT.md',
  transaction: {
    id: 'unique id', date: 'date of the purchase', amount: 'cents, negative = spending', merchant: 'tidied shop/payer name', merchantKey: 'normalised key used for learning',
    description: 'description as given (bank text or what you said)', extraDescription: 'extra text from a matched second source', rawText: 'original source text: bank CSV row, Apple Pay log line, receipt OCR text or dictation',
    category: 'top-level category', subcategory: 'sub-category', how: 'rule | learned | items | invented (how the category was chosen)', userCategory: 'true if you set it by hand',
    sources: 'every source this entry was seen in: csv, applepay, receipt, dictation', importKeys: 'keys used to skip duplicates', matched: 'true if several sources were joined', bankDate: 'date on the bank statement if different',
    items: 'line items: name, qty, total (cents), unitPrice, category, subcategory, product, size {qty, unit}, perUnit (cents per L or kg)', sample: 'true for sample data', createdAt: 'ms timestamp when saved',
  },
  learned: 'merchants: merchantKey -> {category, subcategory}; items: product key -> {category, subcategory, product}',
  plan: 'forecast settings; money in cents',
  feedback: 'your bug reports and ideas',
};

async function backup() {
  const data = { app: 'fiscus', schemaVersion: SCHEMA_VERSION, appVersion: APP_VERSION, exportedAt: new Date().toISOString(), schema: SCHEMA_DOC, txs: state.txs, learned: state.learned, plan: state.plan, feedback: state.feedback || [] };
  await shareOrDownload(`${APP_NAME.toLowerCase()}-backup-${todayStr()}.json`, JSON.stringify(data), 'application/json');
}

async function restoreBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { return toast('That file isn\'t a backup'); }
  if (!['fiscus', 'kept', 'tally'].includes(data.app) || !Array.isArray(data.txs)) return toast('That file isn\'t a backup');
  openSheet(`<h3>Restore backup?</h3><p>From ${esc((data.exportedAt || '').slice(0, 10))}, with ${data.txs.length} entries. Entries already on this phone are kept; matching ones are replaced by the backup's copy.</p><button class="btn" id="rs">Restore</button>`, (el) => {
    $('#rs', el).onclick = async () => {
      await db.putManyTx(data.txs);
      state.learned = { merchants: { ...(state.learned.merchants || {}), ...((data.learned || {}).merchants || {}) }, items: { ...(state.learned.items || {}), ...((data.learned || {}).items || {}) } };
      await saveLearned();
      if (data.plan) { state.plan = data.plan; await savePlan(); }
      if (Array.isArray(data.feedback)) { const have = new Set((state.feedback || []).map((f) => f.id)); state.feedback = [...(state.feedback || []), ...data.feedback.filter((f) => !have.has(f.id))]; await db.setKV('feedback', state.feedback); }
      state.txs = await db.allTx();
      closeSheet(); rerender(); toast(`Restored ${data.txs.length} entries`);
    };
  });
}

async function exportCSV() {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = (rows) => rows.map((r) => r.map(q).join(',')).join('\n');
  const sorted = state.txs.slice().sort((a, b) => a.date.localeCompare(b.date));
  const tx = [['id', 'date', 'amount', 'merchant', 'category', 'subcategory', 'sources', 'item_count', 'description', 'raw_text']];
  for (const t of sorted) tx.push([t.id, t.date, (t.amount / 100).toFixed(2), t.merchant, t.category, t.subcategory, t.sources.join('+'), t.items.length, t.description, t.rawText || '']);
  const it = [['transaction_id', 'date', 'merchant', 'item', 'qty', 'total', 'unit_price', 'price_per_unit', 'per', 'category', 'subcategory', 'product', 'season']];
  for (const t of sorted) for (const i of t.items) it.push([t.id, t.date, t.merchant, i.name, i.qty, i.total != null ? (i.total / 100).toFixed(2) : '', i.unitPrice != null ? (i.unitPrice / 100).toFixed(2) : '', i.perUnit ? (i.perUnit / 100).toFixed(2) : '', i.perUnitLabel ? i.perUnitLabel.slice(1) : '', i.category, i.subcategory, i.product, season(t.date)]);
  const d = todayStr(), n = APP_NAME.toLowerCase();
  const files = [new File([csv(tx)], `${n}-transactions-${d}.csv`, { type: 'text/csv' }), new File([csv(it)], `${n}-items-${d}.csv`, { type: 'text/csv' })];
  if (navigator.canShare && navigator.canShare({ files })) { try { await navigator.share({ files }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  for (const f of files) await shareOrDownload(f.name, await f.text(), 'text/csv');
}

// ---------- Feedback (bugs, ideas, changes) ----------
// Notes stay on the phone. Sharing goes through the iOS share sheet (or clipboard) so you choose where they go;
// nothing is posted anywhere public.
function noteText(f) {
  return `[${f.kind}] ${f.text}\n(${APP_NAME} v${f.appVersion} · ${f.screen} screen · ${f.date}${f.device ? ' · ' + f.device : ''})`;
}
async function shareText(text) {
  if (navigator.share) {
    try { await navigator.share({ text }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  try { await navigator.clipboard.writeText(text); toast('Copied. Paste it into your Claude chat'); return true; } catch { toast("Couldn't share or copy on this device"); return false; }
}
function feedbackSheet() {
  const list = state.feedback || [];
  const unsent = list.filter((f) => !f.sent);
  openSheet(`<h3>Report a bug or idea</h3>
    <div class="seg" style="margin:0 0 10px">${['Bug', 'Idea', 'Change'].map((k, i) => `<button data-kind="${k}" class="${i === 0 ? 'on' : ''}">${k}</button>`).join('')}</div>
    <textarea id="fbtext" placeholder="What happened, or what would you like? e.g. “The receipt from Aldi missed two items” or “Show fuel price per litre”"></textarea>
    <p class="small muted" style="margin:8px 4px">Notes stay private on your phone. When you're ready, tap <b>Share</b> and send them to your Claude project chat (or copy and paste). Nothing is posted publicly.</p>
    <button class="btn" id="fbsave">Save note</button>
    ${unsent.length > 1 ? `<button class="btn secondary" id="fball">Share all ${unsent.length} new notes</button>` : ''}
    ${list.length ? `<h4>Your notes</h4><div class="list">${list.slice().reverse().map((f) => `<div class="li" style="align-items:flex-start"><span class="grow"><span class="tag ${f.kind === 'Bug' ? 'warn' : ''}">${esc(f.kind)}</span>${f.sent ? '<span class="tag">Shared</span>' : ''}<span style="display:block;white-space:pre-wrap">${esc(f.text)}</span><span class="s">${esc(f.date)} · ${esc(f.screen)} · v${esc(f.appVersion)}</span></span>
      <span style="display:flex;flex-direction:column;gap:8px;align-items:flex-end"><button class="link small" data-share="${f.id}">Share</button><button class="link small" style="color:var(--muted)" data-del="${f.id}">Delete</button></span></div>`).join('')}</div>` : ''}`, (el) => {
    let kind = 'Bug';
    el.querySelectorAll('[data-kind]').forEach((b) => (b.onclick = () => { kind = b.dataset.kind; el.querySelectorAll('[data-kind]').forEach((x) => x.classList.toggle('on', x === b)); }));
    const mark = async (ids) => { for (const f of state.feedback) if (ids.includes(f.id)) f.sent = true; await db.setKV('feedback', state.feedback); feedbackSheet(); };
    $('#fbsave', el).onclick = async () => {
      const text = $('#fbtext', el).value.trim();
      if (!text) return toast('Type a few words first');
      state.feedback = [...list, { id: Date.now().toString(36), kind, text, date: todayStr(), screen: state.tab, appVersion: APP_VERSION, device: navigator.userAgent.replace(/^.*?\(([^)]*)\).*$/, '$1') }];
      await db.setKV('feedback', state.feedback);
      toast('Saved. Share it when you’re ready'); feedbackSheet();
    };
    const all = $('#fball', el);
    if (all) all.onclick = async () => { if (await shareText(`${APP_NAME} feedback (${unsent.length} notes)\n\n` + unsent.map(noteText).join('\n\n'))) mark(unsent.map((f) => f.id)); };
    el.querySelectorAll('[data-share]').forEach((b) => (b.onclick = async () => { const f = state.feedback.find((x) => x.id === b.dataset.share); if (f && await shareText(noteText(f))) mark([f.id]); }));
    el.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => { state.feedback = state.feedback.filter((x) => x.id !== b.dataset.del); await db.setKV('feedback', state.feedback); feedbackSheet(); }));
  });
}

function applePayGuide() {
  setFlag('applePaySeen', true);
  openSheet(`<h3>Apple Pay capture</h3>
    <p class="small muted" style="margin:0 4px 10px">Needs iOS 17 or later. About 3 minutes, once.</p>
    <div class="card"><ol class="steps">
      <li>Open the <b>Shortcuts</b> app, tap <b>Automation</b>, then <b>+</b>.</li>
      <li>Choose <b>Transaction</b>. Pick your cards, choose <b>Run Immediately</b>, tap <b>Next</b>.</li>
      <li>Tap <b>New Blank Automation</b> → <b>Add Action</b>, search <b>Text</b> and add it.</li>
      <li>In the text box, build this line with the blue variable buttons, a <code>|</code> between each:<br><code>Current Date|Amount|Merchant|Card or Pass</code><br><span class="small muted">Tap <b>Current Date</b> once it's in and set its format to <b>ISO 8601</b>. Amount, Merchant and Card or Pass come from <b>Shortcut Input</b>.</span></li>
      <li>Add the action <b>Append to Text File</b>. File path: <code>${APP_NAME}/applepay.txt</code>, with <b>Make New Line</b> on.</li>
      <li>Tap <b>Done</b>. Each Apple Pay tap now adds a line to iCloud Drive › Shortcuts › ${APP_NAME}.</li>
    </ol></div>
    <p style="margin:12px 4px"><b>To bring them in:</b> tap <b>+</b> → <b>Import a bank statement</b> and pick <b>applepay.txt</b>. Do it as often as you like; taps already in are skipped and receipts are matched to them.</p>
    <p class="small muted" style="margin:0 4px">Why a file? iPhone keeps Home Screen apps separate from Safari, so a Shortcut can't drop data straight into ${APP_NAME}. The file stays in your own iCloud.</p>`);
}

boot().catch((e) => { view.innerHTML = `<div class="warnbox" style="margin:20px">${APP_NAME} couldn't start: ${esc(e.message || e)}</div>`; });
