// Ledger logic: building transactions, duplicate detection and matching across sources.
// Pure functions over arrays so they can be tested without a browser.
import { categorize, classifyItem, cleanMerchant, learnMerchant, parseSize, norm } from './categorize.js';
import { dayDiff } from './parse.js';

let counter = 0;
export function newId() {
  counter = (counter + 1) % 1e6;
  return Date.now().toString(36) + '-' + counter.toString(36) + '-' + Math.random().toString(36).slice(2, 7);
}

// Build a full transaction record from raw input.
// raw: {date, amount, merchant, description, items, source, importKey}
export function buildTx(raw, learned) {
  const items = (raw.items || []).filter((i) => i && i.name).map((i) => enrichItem(i, learned));
  const base = { ...raw, items };
  const cat = categorize(base, learned);
  return {
    id: newId(),
    date: raw.date,
    amount: raw.amount,
    merchant: (raw.source === 'csv' && raw.merchant === raw.description ? cat.merchantName : raw.merchant) || cat.merchantName || '',
    merchantKey: cat.merchantKey,
    description: raw.description || '',
    category: cat.category,
    subcategory: cat.subcategory,
    how: cat.how,
    items,
    sources: [raw.source || 'manual'],
    importKeys: raw.importKey ? [raw.importKey] : [],
    createdAt: Date.now(),
    ...(raw.sample ? { sample: true } : {}),
    ...(raw.rawText ? { rawText: raw.rawText } : {}),
    ...(raw.time ? { time: raw.time } : {}),
  };
}

export function enrichItem(i, learned) {
  const c = classifyItem(i.name, learned);
  const size = i.weightKg ? { qty: i.weightKg, unit: 'kg' } : parseSize(i.name);
  const qty = i.qty || 1;
  const total = i.total == null ? null : i.total;
  const out = { name: i.name, qty, total, category: c.category, subcategory: c.subcategory, product: c.product };
  if (i.weightKg) out.weightKg = i.weightKg;
  if (i.discount) out.discount = i.discount;
  if (i.addedByHand) out.addedByHand = true;
  if (total != null) {
    out.unitPrice = Math.round(total / qty);
    if (size) { out.size = size; out.perUnit = Math.round(total / qty / size.qty); out.perUnitLabel = '/' + size.unit; }
  }
  return out;
}

const SOURCE_FAMILY = { csv: 'bank', applepay: 'pay', receipt: 'receipt', dictation: 'manual', manual: 'manual' };

function sharesWord(a, b) {
  const wa = new Set(norm(a).split(' ').filter((w) => w.length > 2));
  return norm(b).split(' ').some((w) => w.length > 2 && wa.has(w));
}

// Find an existing transaction that is the same real-world purchase from another source.
export function findMatch(existing, tx) {
  const fam = SOURCE_FAMILY[tx.sources[0]];
  let best = null, bestScore = -1;
  for (const e of existing) {
    if (e.amount !== tx.amount) continue;
    const fams = new Set(e.sources.map((s) => SOURCE_FAMILY[s]));
    if (fams.has(fam)) continue; // never merge two entries of the same kind (e.g. two $5 coffees dictated)
    const dd = Math.abs(dayDiff(e.date, tx.date));
    const win = fam === 'bank' || fams.has('bank') ? 4 : 2;
    if (dd > win) continue;
    // If both sides know the time of day and it's more than 90 minutes apart on the same day, they're different purchases.
    if (e.time && tx.time && dd === 0) {
      const mins = (s) => +s.slice(0, 2) * 60 + +s.slice(3, 5);
      if (Math.abs(mins(e.time) - mins(tx.time)) > 90) continue;
    }
    const similar = sharesWord(e.merchant + ' ' + e.description, tx.merchant + ' ' + tx.description);
    // A manual entry only merges with an entry that has no items yet (bank/Apple Pay).
    if ((fam === 'manual' || fam === 'receipt') && e.items.length && tx.items.length && !similar) continue;
    if (!similar && dd > 1 && fam !== 'receipt' && !fams.has('receipt')) continue;
    const score = (similar ? 10 : 0) - dd;
    if (score > bestScore) { bestScore = score; best = e; }
  }
  return best;
}

// Merge tx into e (mutates e). Bank data is trusted for date; receipts/dictation add items & better names.
export function mergeInto(e, tx, learned) {
  for (const s of tx.sources) if (!e.sources.includes(s)) e.sources.push(s);
  for (const k of tx.importKeys) if (!e.importKeys.includes(k)) e.importKeys.push(k);
  if (tx.items.length && !e.items.length) e.items = tx.items;
  if (tx.time && !e.time) e.time = tx.time;
  const nicer = (src) => src === 'receipt' || src === 'dictation' || src === 'manual' || src === 'applepay';
  if (tx.merchant && (nicer(tx.sources[0]) && (e.sources.length === 2 && e.sources[0] === 'csv'))) e.merchant = tx.merchant;
  if (!e.description && tx.description) e.description = tx.description;
  else if (tx.description && !e.description.includes(tx.description)) e.extraDescription = tx.description;
  if (tx.sources[0] === 'csv') e.bankDate = tx.date;
  // Re-categorise with the extra information, unless the user fixed it by hand.
  if (!e.userCategory) {
    const c = categorize({ amount: e.amount, merchant: e.merchant, description: e.description + ' ' + (e.extraDescription || ''), items: e.items }, learned);
    if (!(c.how === 'invented' && e.how !== 'invented')) {
      e.category = c.category; e.subcategory = c.subcategory; e.how = c.how;
    }
  }
  e.matched = true;
  return e;
}

// Import a batch (csv rows, Apple Pay lines, or one entry). Returns what to save plus counts.
export function importBatch(existing, raws, learned) {
  const known = new Set(existing.flatMap((e) => e.importKeys || []));
  const working = existing.slice();
  const changed = new Map();
  let added = 0, merged = 0, dupes = 0;
  const seenInBatch = {};
  for (const raw of raws) {
    if (raw.importKeyBase) {
      // Same row repeated in one file (two $5 coffees) gets #2, #3...
      const n = (seenInBatch[raw.importKeyBase] = (seenInBatch[raw.importKeyBase] || 0) + 1);
      raw.importKey = raw.importKeyBase + '#' + n;
    }
    if (raw.importKey && known.has(raw.importKey)) { dupes++; continue; }
    const tx = buildTx(raw, learned);
    const m = findMatch(working, tx);
    if (m) {
      mergeInto(m, tx, learned);
      changed.set(m.id, m);
      merged++;
    } else {
      working.push(tx);
      changed.set(tx.id, tx);
      added++;
      if (tx.how === 'items' && tx.merchantKey) learnMerchant(learned, tx.merchantKey, tx.category, tx.subcategory);
    }
    if (raw.importKey) known.add(raw.importKey);
  }
  return { toSave: [...changed.values()], added, merged, dupes };
}

export function csvKey(r) { return 'csv|' + r.date + '|' + r.amount + '|' + cleanMerchant(r.description).key; }
export function applePayKey(r) { return 'ap|' + (r.stamp || r.date) + '|' + r.amount + '|' + norm(r.merchant); }

export const NOT_SPENDING = new Set(['Transfers', 'Income']);
export function isSpending(t) { return t.amount < 0 && !NOT_SPENDING.has(t.category); }
export function isEarning(t) { return t.amount > 0 && t.category === 'Income'; }
