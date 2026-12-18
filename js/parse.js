// Parsing for dictation, receipts (OCR text), bank CSVs and the Apple Pay log.
// Pure functions, testable in Node. Amounts are integer cents; expenses are negative.

export function todayStr(d = new Date()) {
  return fmtDate(d);
}
export function fmtDate(d) {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
export function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return fmtDate(new Date(y, m - 1, d + n));
}
export function dayDiff(a, b) {
  const [y1, m1, d1] = a.split('-').map(Number), [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };

// Parse many date formats; Australian day-first by default.
export function parseDate(s, ref = new Date()) {
  if (!s) return null;
  const t = String(s).trim().toLowerCase();
  let m;
  if ((m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return mk(+m[1], +m[2], +m[3]);
  if ((m = t.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})/))) return mk(yr(m[3]), +m[2], +m[1]);
  if ((m = t.match(/^(\d{1,2})[\s\-]([a-z]{3,9})[\s\-,]*(\d{2,4})?/))) {
    const mo = MONTHS[m[2].slice(0, 4)] || MONTHS[m[2].slice(0, 3)];
    if (mo) return mk(m[3] ? yr(m[3]) : guessYear(mo, +m[1], ref), mo, +m[1]);
  }
  if ((m = t.match(/^([a-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?,?\s*(\d{4})?/))) {
    const mo = MONTHS[m[1].slice(0, 4)] || MONTHS[m[1].slice(0, 3)];
    if (mo) return mk(m[3] ? +m[3] : guessYear(mo, +m[2], ref), mo, +m[2]);
  }
  return null;
  function yr(y) { y = +y; return y < 100 ? 2000 + y : y; }
  function mk(y, mo, d) {
    if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
    return fmtDate(new Date(y, mo - 1, d));
  }
  function guessYear(mo, d, r) {
    const y = r.getFullYear();
    return new Date(y, mo - 1, d) > new Date(r.getTime() + 2 * 86400000) ? y - 1 : y;
  }
}

export function parseMoney(s) {
  if (s == null) return null;
  let t = String(s).trim();
  if (!t) return null;
  const neg = /^\(.*\)$/.test(t) || /^-/.test(t.replace(/[$\s]/g, '')) || /\bdr\b/i.test(t);
  t = t.replace(/[^0-9.,]/g, '');
  if (!t) return null;
  // "1.234,56" style is rare in AU; treat comma as thousands separator unless it's the only separator with 2 decimals.
  if (/,\d{2}$/.test(t) && !t.includes('.')) t = t.replace(',', '.');
  t = t.replace(/,/g, '');
  const v = parseFloat(t);
  if (isNaN(v)) return null;
  const c = Math.round(v * 100);
  return neg ? -c : c;
}

// ---------- Dictation / typed sentence ----------
const NUMBER_WORDS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, a: 1 };
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

function wordsToNumbers(t) {
  // "twenty five dollars" -> "25 dollars"; "a hundred" -> 100. Simple and good enough for speech.
  return t.replace(/\b((?:(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|a)[\s-]*)+)(?=\s*(dollars?|bucks))/g, (m) => {
    let total = 0, cur = 0;
    for (const w of m.trim().split(/[\s-]+/)) {
      const n = NUMBER_WORDS[w];
      if (n === undefined) continue;
      if (n === 100) cur = (cur || 1) * 100; else cur += n;
    }
    total += cur;
    return String(total) + ' ';
  });
}

export function parseSpoken(input, ref = new Date()) {
  let t = ' ' + (input || '').toLowerCase().replace(/[“”"]/g, '') + ' ';
  t = wordsToNumbers(t);
  t = t.replace(/(\d+)\s*dollars?\s*(?:and\s*)?(\d{1,2})\s*(?:cents?|c)\b/g, (m, d, c) => `$${d}.${c.padStart(2, '0')} `);
  t = t.replace(/(\d+)\s*(?:dollars?|bucks)\s+(\d{1,2})\b(?!\s*(?:dollars?|bucks|items?|x\b))/g, (m, d, c) => `$${d}.${c.padStart(2, '0')} `);
  t = t.replace(/(\d+)\s*(dollars?|bucks)\b/g, '$$$1 ');
  t = t.replace(/(\d+)\s*cents?\b/g, (m, c) => `$0.${c.padStart(2, '0')} `);

  // Date words
  let date = todayStr(ref);
  const rd = fmtDate(ref);
  let m;
  if (/\byesterday\b/.test(t)) date = addDays(rd, -1);
  else if (/\bday before yesterday\b/.test(t)) date = addDays(rd, -2);
  else if ((m = t.match(/\b(\d+)\s*days?\s*ago\b/))) date = addDays(rd, -Number(m[1]));
  else if ((m = t.match(/\b(?:last|on)\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/))) {
    const want = WEEKDAYS.indexOf(m[1]);
    let diff = (ref.getDay() - want + 7) % 7; if (diff === 0) diff = 7;
    date = addDays(rd, -diff);
  } else if ((m = t.match(/\bon\s+(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?(?:\s+of)?\s+([a-z]{3,9})\b/))) {
    date = parseDate(`${m[1]} ${m[2]}`, ref) || date;
  } else if ((m = t.match(/\b(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\b/))) {
    const p = m[1].split('/');
    date = parseDate(`${p[0]}/${p[1]}/${p[2] || ref.getFullYear()}`, ref) || date;
  }
  const dateWordsRe = /\b(yesterday|day before yesterday|today|this morning|tonight|last night|\d+\s*days?\s*ago|(?:last|on)\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|on\s+(?:the\s+)?\d{1,2}(?:st|nd|rd|th)?(?:\s+of)?\s+[a-z]{3,9}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\b/g;
  t = t.replace(dateWordsRe, ' ');

  // Income?
  const income = /\b(got paid|paid me|pay ?day|salary|wages?|income|earned|received|refund(?:ed)?|got back|deposit)\b/.test(t);

  // Amounts. Pattern "<item> <amount>" pairs give item prices; otherwise the biggest/first amount is the total.
  const amountRe = /\$\s?(\d+(?:[.,]\d{1,2})?)|\b(\d+[.,]\d{2})\b|\b(\d+)\b(?=\s*(?:aud|for|on|at|$))/g;
  const amts = [];
  while ((m = amountRe.exec(t))) {
    const raw = m[1] || m[2] || m[3];
    amts.push({ cents: Math.round(parseFloat(raw.replace(',', '.')) * 100), index: m.index, len: m[0].length });
  }

  // Merchant: after "at" / "from" (until a connector word or amount)
  let merchant = '';
  if ((m = t.match(/\b(?:at|from)\s+([a-z0-9'&.\- ]+?)(?=\s+(?:on|for|and|with|which|that|it|was|cost|costing|\$|\d)|\s*[,.]|\s*$)/))) merchant = m[1].trim();
  merchant = merchant.replace(/^(the)\s+/, '');

  // Items: "on X and Y", "for X, Y", or "X $3, Y $4"
  let items = [];
  const pairRe = /([a-z][a-z' \-]{1,40}?)\s*(?:for|was|is|costing|cost|at)?\s*\$\s?(\d+(?:[.,]\d{1,2})?)/g;
  const pairs = [];
  while ((m = pairRe.exec(t))) {
    let name = m[1].replace(/\b(i|spent|bought|paid|got|on|for|and|some|a|an|the|plus|then|also|total|of|at|it|cost|was)\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (merchant && name.endsWith(merchant)) name = name.slice(0, -merchant.length).trim();
    if (name && name.length > 1) pairs.push({ name, total: Math.round(parseFloat(m[2].replace(',', '.')) * 100) });
  }
  let total = null;
  if (pairs.length >= 2) {
    items = pairs.map((p) => ({ name: p.name, qty: 1, total: p.total }));
    total = items.reduce((s, i) => s + i.total, 0);
  } else {
    total = amts.length ? Math.max(...amts.map((a) => a.cents)) : null;
    const im = t.match(/\b(?:on|for)\s+(?:some\s+|a\s+|an\s+)?([a-z][a-z' ,\-]+?)(?=\s+(?:at|from|on|for|\$|\d)|\s*[.]|\s*$)/);
    if (im) {
      items = im[1].split(/,|\band\b|&/).map((s) => s.trim()).filter((s) => s && s.length > 1 && !/^(me|it|that|this|them)$/.test(s))
        .map((name) => ({ name, qty: 1, total: null }));
      if (items.length === 1) items[0].total = total;
    }
  }
  if (!merchant && !items.length) {
    // "coffee 5.50" or "petrol 60"
    const left = t.replace(/\$\s?\d+(?:[.,]\d{1,2})?|\b\d+(?:[.,]\d{2})?\b/g, ' ')
      .replace(/\b(i|spent|bought|paid|got|on|for|and|some|a|an|the|dollars?|bucks|aud|me|just|today)\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (left) {
      if (income) merchant = left; else items = [{ name: left, qty: 1, total }];
    }
  }
  if (total == null) return { ok: false, reason: 'No amount found. Try e.g. "$12 coffee at Gloria Jeans".' };
  return {
    ok: true,
    date,
    amount: income ? total : -total,
    merchant: titleCaseLocal(merchant),
    description: (input || '').trim(),
    items: items.map((i) => ({ ...i, name: titleCaseLocal(i.name) })),
  };
}

function titleCaseLocal(s) { return (s || '').replace(/\b([a-z])/g, (m) => m.toUpperCase()); }

// ---------- Receipt OCR text ----------
const SKIP_LINE = /\b(sub\s*-?total|total|gst|tax|eftpos|visa|mastercard|amex|change|cash|card|balance|rounding|savings|you saved|saving|points|rewards|abn|tel|phone|invoice|receipt|thank|approved|purchase|tendered|paid|account|auth|ref\b|terminal|merchant|aid|items?\s+sold|discount total|member|everyday rewards|flybuys|qty|tap)\b/i;

export function parseReceipt(text, ref = new Date()) {
  const lines = (text || '').split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  let merchant = '', date = null, total = null;
  const items = [];
  const priceRe = /(-?\$?\s?\d{1,4}[.,]\s?\d{2})\s*[A-Za-z#*^]{0,2}\s*$/;

  for (const l of lines.slice(0, 6)) {
    const letters = l.replace(/[^A-Za-z]/g, '');
    if (letters.length >= 3 && !/\b(tax invoice|abn|receipt|welcome|phone|tel)\b/i.test(l) && !priceRe.test(l)) { merchant = l.replace(/[^A-Za-z0-9&' .\-]/g, '').trim(); break; }
  }
  for (const l of lines) {
    const dm = l.match(/(\d{1,2}[/.\-]\d{1,2}[/.\-]\d{2,4})|(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{2,4})/);
    if (dm && !date) date = parseDate(dm[0], ref);
    if (/\btotal\b/i.test(l) && !/sub\s*-?total|total\s+(savings|saved|discount|gst|tax)|gst|items/i.test(l)) {
      const pm = l.match(/(\d{1,4}[.,]\s?\d{2})/g);
      if (pm) total = parseMoney(pm[pm.length - 1].replace(/\s/g, ''));
    }
  }
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (SKIP_LINE.test(l)) continue;
    const pm = l.match(priceRe);
    if (!pm) continue;
    let name = l.slice(0, pm.index).replace(/[^A-Za-z0-9%&'. \-/]/g, ' ').replace(/\s+/g, ' ').trim();
    let price = parseMoney(pm[1].replace(/\s/g, ''));
    if (price == null) continue;
    let qty = 1;
    const qm = name.match(/^(\d+)\s*[@x]\s*\$?\d+[.,]\d{2}\s*/i) || name.match(/(\d+)\s*@\s*\$?\d+[.,]\d{2}/i);
    if (qm) { qty = +qm[1]; name = name.replace(qm[0], '').trim(); }
    // Qty line on its own ("2 @ $1.50") belongs to previous line's name.
    if (!/[A-Za-z]{2,}/.test(name)) {
      const prev = items.length && i > 0 && !priceRe.test(lines[i - 1]) ? lines[i - 1] : null;
      if (prev && /[A-Za-z]{2,}/.test(prev)) name = prev.replace(/[^A-Za-z0-9%&'. \-/]/g, ' ').trim(); else if (i > 0 && /[A-Za-z]{2,}/.test(lines[i - 1]) && !priceRe.test(lines[i - 1])) name = lines[i - 1].trim(); else continue;
    }
    if (/^(price|discount|promo|special)\b/i.test(name) && price < 0 && items.length) { items[items.length - 1].total += price; continue; }
    if (price < 0 && items.length) { items[items.length - 1].total += price; continue; }
    if (name.length < 2) continue;
    items.push({ name: name.replace(/\b([A-Z])([A-Z]+)\b/g, (m, a, b) => a + b.toLowerCase()), qty, total: price });
  }
  const sum = items.reduce((s, it) => s + it.total, 0);
  if (total == null && items.length) total = sum;
  return { merchant, date: date || todayStr(ref), total, items, itemSum: sum };
}

// ---------- CSV ----------
export function parseCSV(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x.trim() !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== '')) rows.push(row);
  return rows.map((r) => r.map((c) => c.trim()));
}

// Works out the columns of any Australian bank export by looking at the data itself.
export function parseBankCSV(text, ref = new Date()) {
  const rows = parseCSV(text.replace(/^﻿/, ''));
  if (!rows.length) return { ok: false, reason: 'The file is empty.' };
  let header = null, data = rows;
  const first = rows[0].map((c) => c.toLowerCase());
  if (first.some((c) => /^(date|transaction date|amount|description|narrative|details|debit|credit|balance|transaction details|debit amount|credit amount)$/.test(c))) {
    header = first; data = rows.slice(1);
  }
  const ncol = Math.max(...data.map((r) => r.length));
  const sample = data.slice(0, 40);
  const score = (col, fn) => sample.filter((r) => r[col] != null && r[col] !== '' && fn(r[col])).length;
  const isDate = (v) => !!parseDate(v, ref);
  const isMoney = (v) => /^[-+(]?\$?\s?-?[\d,]+\.\d{2}\)?(\s?(cr|dr))?$/i.test(v.trim()) || /^[-+]?\d+$/.test(v.trim());

  const h = (re) => (header ? header.findIndex((c) => re.test(c)) : -1);
  let dateCol = h(/^(date|transaction date|posted date|effective date)$/);
  if (dateCol < 0) { let best = -1, bs = 0; for (let c = 0; c < ncol; c++) { const s = score(c, isDate); if (s > bs) { bs = s; best = c; } } dateCol = best; }
  let debitCol = h(/debit/), creditCol = h(/credit/);
  let amountCol = h(/^amount/);
  const balCol = h(/balance/);
  let descCol = h(/^(description|narrative|transaction details|details|merchant name|payee|memo)$/);
  const merchantNameCol = h(/^merchant name$/);
  if (descCol < 0 || (header && header[descCol] === 'merchant name')) { const d2 = h(/^(transaction details|narrative|description|details)$/); if (d2 >= 0) descCol = d2; }

  if (amountCol < 0 && (debitCol < 0 || creditCol < 0)) {
    // No header: amount = first money column after the date that isn't monotonic like balance; description = longest text column.
    const moneyCols = [];
    for (let c = 0; c < ncol; c++) if (c !== dateCol && score(c, isMoney) >= sample.length * 0.7) moneyCols.push(c);
    amountCol = moneyCols.find((c) => sample.some((r) => /^-|^\(/.test(r[c] || ''))) ?? moneyCols[0];
    debitCol = creditCol = -1;
  }
  if (descCol < 0) {
    let best = -1, bl = 0;
    for (let c = 0; c < ncol; c++) {
      if (c === dateCol || c === amountCol || c === balCol) continue;
      const avg = sample.reduce((s, r) => s + ((r[c] || '').replace(/[\d\s.,$-]/g, '').length), 0) / sample.length;
      if (avg > bl) { bl = avg; best = c; }
    }
    descCol = best;
  }
  if (dateCol < 0 || (amountCol == null || amountCol < 0) && (debitCol < 0 || creditCol < 0)) return { ok: false, reason: "Couldn't find the date and amount columns in this file." };

  const out = [];
  for (const r of data) {
    const date = parseDate(r[dateCol], ref);
    if (!date) continue;
    let amount;
    if (amountCol != null && amountCol >= 0) {
      amount = parseMoney(r[amountCol]);
      if (amount != null && /\bdr\b/i.test(r[amountCol])) amount = -Math.abs(amount);
    } else {
      const d = parseMoney(r[debitCol]), c = parseMoney(r[creditCol]);
      amount = (c ? Math.abs(c) : 0) - (d ? Math.abs(d) : 0);
    }
    if (!amount) continue;
    const desc = (r[descCol] || '').trim();
    const mname = merchantNameCol >= 0 ? (r[merchantNameCol] || '').trim() : '';
    out.push({ date, amount, description: desc, merchant: mname || desc, rawText: r.join(',') });
  }
  return { ok: true, rows: out };
}

// ---------- Apple Pay log (written by the iOS Shortcut) ----------
// One line per tap: 2026-12-16T09:41:00+11:00|$12.50|Gloria Jeans|Everyday Card
export function parseApplePayLog(text, ref = new Date()) {
  const out = [];
  for (const raw of (text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || !line.includes('|')) continue;
    const [when, amt, merchant, card] = line.split('|').map((s) => (s || '').trim());
    let date = parseDate(when, ref);
    if (!date) {
      const d = new Date(when);
      if (!isNaN(d)) date = fmtDate(d);
    }
    const cents = parseMoney(amt);
    if (!date || !cents) continue;
    // The Transaction trigger reports purchases as positive amounts; treat them as spending.
    const isRefund = /refund|-/.test(amt);
    out.push({ date, amount: isRefund ? Math.abs(cents) : -Math.abs(cents), merchant, card, stamp: when, rawText: line });
  }
  return out;
}

export function looksLikeApplePayLog(text) {
  const lines = (text || '').split(/\r?\n/).filter((l) => l.trim());
  return lines.length > 0 && lines.filter((l) => l.split('|').length >= 3).length >= lines.length * 0.6;
}
