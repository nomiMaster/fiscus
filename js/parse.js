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

const FILLER = /\b(i|i've|ive|just|spent|spend|bought|buy|paid|pay for|purchased|got|grabbed|had|some|a|an|the|for|on|of|it|was|cost|costing|total|plus|then|also|me|today)\b/g;
const ITEM_HINT = /\b(milk|bread|eggs?|coffee|tea|lunch|dinner|breakfast|petrol|fuel|groceries|kebab|pizza|burger|beer|wine|chips|snacks?|fruit|veg|meat|chicken|beef|rice|pasta|water|juice|cheese|butter|yoghurt|bananas?|apples?)\b/;

function cleanPhrase(x) {
  return (x || '').replace(/[,.;:!?]+$/g, '').replace(/^\s*(and|&|,)\s*/, '').replace(/\s+/g, ' ').trim();
}
function splitItems(x) {
  return x.split(/,|\band\b|&|\bplus\b/).map((p) => cleanPhrase(p.replace(/^\s*(some|a|an|the|for|on)\s+/, ''))).filter((p) => p.length > 1 && !/^(me|it|that|this|them)$/.test(p));
}

// Free speech in, structured entry out. Works with any word order, e.g.
// "chicken kebab for $18.5 from Kebabs on High", "$18.50 kebab at Kebabs on High yesterday",
// "spent $45 at Woolworths on milk and bread", "milk $3.10 and bread $4.50 at Coles", "got paid $1,200".
export function parseSpoken(input, ref = new Date()) {
  let t = ' ' + (input || '').toLowerCase().replace(/[“”"]/g, '').replace(/[’]/g, "'") + ' ';
  t = wordsToNumbers(t);
  t = t.replace(/(\d+)\s*dollars?\s*(?:and\s*)?(\d{1,2})\s*(?:cents?|c)\b/g, (m, d, c) => ` $${d}.${c.padStart(2, '0')} `);
  t = t.replace(/(\d+)\s*(?:dollars?|bucks)\s+(\d{1,2})\b(?!\s*(?:dollars?|bucks|items?|x\b))/g, (m, d, c) => ` $${d}.${c.padStart(2, '0')} `);
  t = t.replace(/(\d+(?:[.,]\d{1,2})?)\s*(dollars?|bucks|aud)\b/g, ' $$$1 ');
  t = t.replace(/(\d+)\s*cents?\b/g, (m, c) => ` $0.${c.padStart(2, '0')} `);

  // ---- date ----
  let date = todayStr(ref);
  const rd = fmtDate(ref);
  let m;
  if (/\bday before yesterday\b/.test(t)) date = addDays(rd, -2);
  else if (/\byesterday\b|\blast night\b/.test(t)) date = addDays(rd, -1);
  else if ((m = t.match(/\b(\d+)\s*days?\s*ago\b/))) date = addDays(rd, -Number(m[1]));
  else if ((m = t.match(/\b(?:last|on)\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/))) {
    const want = WEEKDAYS.indexOf(m[1]);
    let diff = (ref.getDay() - want + 7) % 7; if (diff === 0) diff = 7;
    date = addDays(rd, -diff);
  } else if ((m = t.match(/\bon\s+(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?(?:\s+of)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/))) {
    date = parseDate(`${m[1]} ${m[2]}`, ref) || date;
  } else if ((m = t.match(/\b(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\b/))) {
    const q = m[1].split('/');
    date = parseDate(`${q[0]}/${q[1]}/${q[2] || ref.getFullYear()}`, ref) || date;
  }
  t = t.replace(/\b(day before yesterday|yesterday|today|this morning|this arvo|this afternoon|tonight|last night|\d+\s*days?\s*ago|(?:last|on)\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|on\s+(?:the\s+)?\d{1,2}(?:st|nd|rd|th)?(?:\s+of)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\b/g, ' ');

  // Optional time of day: "at 2pm", "around 9:30 am", "14:05".
  let time = null;
  if ((m = t.match(/\b(?:at|around|about|@)?\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)(?=\s|$)/))) {
    let h = +m[1] % 12; if (m[3][0] === 'p') h += 12;
    time = `${String(h).padStart(2, '0')}:${m[2] || '00'}`;
    t = t.replace(m[0], ' ');
  } else if ((m = t.match(/\b(?:at|around|about|@)?\s*([01]?\d|2[0-3]):([0-5]\d)\b(?!\s*(?:dollars?|bucks))/))) {
    time = `${m[1].padStart(2, '0')}:${m[2]}`;
    t = t.replace(m[0], ' ');
  }

  const income = /\b(got paid|paid me|pay ?day|salary|wages?|income|earned|received|refund(?:ed)?|got back|deposit)\b/.test(t);

  // ---- amounts: "$18.5", "$18.50", "18.50", or a bare number before for/at/from/end ----
  const amtRe = /\$\s?(\d[\d,]*(?:\.\d{1,2})?)|(?<![\w.$])(\d+\.\d{1,2})(?![\w.])|(?<![\w.$\/])(\d+)(?=\s+(?:for|at|from|on)\b|\s*$)/g;
  const amts = [];
  while ((m = amtRe.exec(t))) {
    const raw = (m[1] || m[2] || m[3]).replace(/,/g, '');
    amts.push({ cents: Math.round(parseFloat(raw) * 100), start: m.index, end: m.index + m[0].length });
  }
  if (!amts.length) return { ok: false, reason: 'No amount found. Try e.g. "$12.50 lunch at Guzman y Gomez".' };

  // Several amounts each right after a word = itemised ("milk $3.10 and bread $4.50 at Coles").
  let items = [];
  let total;
  let rest = t;
  if (amts.length >= 2) {
    let prevEnd = 0;
    for (const a of amts) {
      const name = cleanPhrase(t.slice(prevEnd, a.start).replace(/\b(at|from)\b.*$/, '').replace(FILLER, ' ').replace(/\band\b/g, ' '));
      if (name) items.push({ name, qty: 1, total: a.cents });
      prevEnd = a.end;
    }
    total = items.reduce((s, i) => s + i.total, 0) || Math.max(...amts.map((a) => a.cents));
    rest = amts.reduceRight((acc, a) => acc.slice(0, a.start) + ' ⟨$⟩ ' + acc.slice(a.end), t);
  } else {
    total = amts[0].cents;
    rest = t.slice(0, amts[0].start) + ' ⟨$⟩ ' + t.slice(amts[0].end);
  }

  // ---- merchant: everything after the last "at"/"from" (keeps names like "Kebabs on High") ----
  let merchant = '';
  let before = rest;
  const mm = [...rest.matchAll(/\b(at|from)\s+(?!⟨\$⟩)/g)].pop();
  if (mm) {
    merchant = rest.slice(mm.index + mm[0].length);
    before = rest.slice(0, mm.index);
    // "... at Woolworths on milk and bread" or "... from Coles for $12": the part after on/for is items/price if it looks like it.
    merchant = merchant.replace(/\s*(?:for\s+)?⟨\$⟩\s*/g, ' ');
    const tail = merchant.match(/\s(on|for)\s+(.+)$/);
    if (tail && ITEM_HINT.test(tail[2])) { before += ' ' + tail[2]; merchant = merchant.slice(0, tail.index); }
    merchant = cleanPhrase(merchant.replace(/⟨\$⟩/g, ' ').replace(/\s+(for|on)\s*$/, ''));
  }

  if (!items.length) {
    const left = cleanPhrase(before.replace(/⟨\$⟩/g, ' ').replace(FILLER, ' '));
    if (left) {
      if (income && !merchant) merchant = left;
      else if (!income) items = splitItems(left).map((name) => ({ name, qty: 1, total: null }));
    }
    if (items.length === 1) items[0].total = total;
  }
  if (income) items = [];
  return {
    ok: true,
    date,
    time,
    amount: income ? total : -total,
    merchant: nameCase(merchant),
    description: (input || '').trim(),
    items: items.map((i) => ({ ...i, name: capFirst(i.name) })),
  };
}
function nameCase(s) {
  return titleCaseLocal(s).replace(/(?!^)\b(On|The|Of|And|In|At|By|Y)\b/g, (w) => w.toLowerCase()).replace(/^./, (c) => c.toUpperCase());
}
function capFirst(s) { s = (s || '').trim(); return s.charAt(0).toUpperCase() + s.slice(1); }

function titleCaseLocal(s) { return (s || '').replace(/\b([a-z])/g, (m) => m.toUpperCase()); }

// ---------- Receipt OCR text ----------
const SKIP_LINE = /\b(sub\s*-?total|total|gst|tax|eftpos|visa|mastercard|amex|change|cash|card|balance|rounding|savings|you saved|saving|points|rewards|abn|tel|phone|invoice|receipt|thank|approved|purchase|tendered|paid|account|auth|ref\b|terminal|merchant|aid|items?\s+sold|discount total|member|everyday rewards|flybuys|tap)\b/i;

export function parseReceipt(text, ref = new Date()) {
  const lines = (text || '').split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  let merchant = '', date = null, total = null;
  const items = [];
  const priceRe = /(-?\$?\s?\d{1,4}[.,]\s?\d{2})\s*[A-Za-z#*^]{0,2}\s*$/;

  for (const l of lines.slice(0, 6)) {
    const letters = l.replace(/[^A-Za-z]/g, '');
    if (letters.length >= 3 && !/\b(tax invoice|abn|receipt|welcome|phone|tel)\b/i.test(l) && !priceRe.test(l)) { merchant = l.replace(/[^A-Za-z0-9&' .()\-]/g, '').trim(); break; }
  }
  for (const l of lines) {
    const dm = l.match(/(\d{1,2}[/.\-]\d{1,2}[/.\-]\d{2,4})|(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{2,4})/);
    if (dm && !date) date = parseDate(dm[0], ref);
    if (/\btotal\b/i.test(l) && !/sub\s*-?total|total\s+(savings|saved|discount|gst|tax)|gst|items/i.test(l)) {
      const pm = l.match(/(\d{1,4}[.,]\s?\d{2})/g);
      if (pm) total = parseMoney(pm[pm.length - 1].replace(/\s/g, ''));
    }
  }
  // Supermarket receipts (Coles, Woolworths, Aldi) put the price at the end of the line. Quantity and weight
  // often go on a line of their own under the name: "Qty 2 @ $3.50 each  7.00" or "0.856 kg NET @ $3.90/kg  3.34".
  const tidy = (x) => x.replace(/[^A-Za-z0-9%&'. \-/]/g, ' ').replace(/\s+/g, ' ').trim().replace(/\b([A-Z])([A-Z]+)\b/g, (m, a, b) => a + b.toLowerCase());
  let pendingName = null;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (SKIP_LINE.test(l)) { pendingName = null; continue; }
    const pm = l.match(priceRe);
    const qtyLine = l.match(/^(?:qty\s*)?(\d+(?:\.\d+)?)\s*(kg|g)?\s*(?:net\s*)?(?:@|x|at)\s*\$?\s?(\d+[.,]\d{2})(?:\s*\/\s*(kg|ea|each))?/i);
    if (!pm) {
      // a name line waiting for its quantity/price line
      pendingName = /[A-Za-z]{3,}/.test(l) && !qtyLine ? l : null;
      continue;
    }
    const price = parseMoney(pm[1].replace(/\s/g, ''));
    if (price == null) continue;
    if (qtyLine) {
      const nm = pendingName || (items.length && !priceRe.test(lines[i - 1] || '') ? lines[i - 1] : null);
      if (!nm) continue;
      const weight = qtyLine[2] ? (qtyLine[2].toLowerCase() === 'g' ? +qtyLine[1] / 1000 : +qtyLine[1]) : null;
      const it = { name: tidy(nm), qty: weight ? 1 : Math.round(+qtyLine[1]) || 1, total: price };
      if (weight) it.weightKg = weight;
      items.push(it);
      pendingName = null;
      continue;
    }
    let name = tidy(l.slice(0, pm.index));
    let qty = 1;
    const qm = name.match(/^(\d+)\s*[@x]\s*\$?\d+[.,]\d{2}\s*/i) || name.match(/(\d+)\s*@\s*\$?\d+[.,]\d{2}/i);
    if (qm) { qty = +qm[1]; name = name.replace(qm[0], '').trim(); }
    if (price < 0 && items.length) { items[items.length - 1].total += price; items[items.length - 1].discount = (items[items.length - 1].discount || 0) - price; pendingName = null; continue; }
    if (!/[A-Za-z]{2,}/.test(name)) {
      if (pendingName) name = tidy(pendingName); else continue;
    }
    if (/^(price|discount|promo|special|saving|less)\b/i.test(name) && items.length) { items[items.length - 1].total -= Math.abs(price); continue; }
    pendingName = null;
    if (name.length < 2) continue;
    items.push({ name, qty, total: price });
  }
  // Payment screenshots (bank app, Apple Wallet) have no TOTAL line: use a line that is only an amount, e.g. "-$18.50".
  if (total == null) {
    const solo = lines.map((l) => l.match(/^[-–−]?\s*(?:AUD|A)?\s*\$\s?(\d{1,5}(?:,\d{3})*[.,]\s?\d{2})\s*(?:AUD)?$/i)).filter(Boolean).map((x) => parseMoney(x[1].replace(/\s/g, '')));
    if (solo.length) { total = Math.max(...solo); items.length = 0; }
  }
  let time = null;
  for (const l of lines) {
    const tm = l.match(/\b(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?\b/i);
    if (tm && +tm[1] < 24) { let h = +tm[1]; if (tm[3]) { h %= 12; if (/p/i.test(tm[3])) h += 12; } time = `${String(h).padStart(2, '0')}:${tm[2]}`; break; }
  }
  merchant = merchant.replace(/\s*\([^)]*\)\s*$/, '').trim();
  const sum = items.reduce((s, it) => s + it.total, 0);
  if (total == null && items.length) total = sum;
  return { merchant, date: date || todayStr(ref), time, total, items, itemSum: sum };
}

// One typed item: "Chicken kebab 18.50", "2 x milk $3.10", "bread" (no price).
export function parseItemLine(text) {
  let t = (text || '').trim();
  if (!t) return null;
  let qty = 1, m;
  if ((m = t.match(/^(\d+)\s*(?:x|×)\s+/i))) { qty = +m[1]; t = t.slice(m[0].length); }
  let total = null;
  if ((m = t.match(/\s*(?:for|at|=)?\s*\$?\s?(\d+(?:[.,]\d{1,2})?)\s*(?:dollars?)?$/i)) && m.index > 0) { total = Math.round(parseFloat(m[1].replace(',', '.')) * 100); t = t.slice(0, m.index); }
  t = t.replace(/\s+/g, ' ').trim();
  if (!t) return null;
  return { name: t.charAt(0).toUpperCase() + t.slice(1), qty, total };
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
    const tm = (when || '').match(/T(\d{2}):(\d{2})/) || (when || '').match(/\b(\d{1,2}):(\d{2})\b/);
    out.push({ date, time: tm ? `${tm[1].padStart(2, '0')}:${tm[2]}` : null, amount: isRefund ? Math.abs(cents) : -Math.abs(cents), merchant, card, stamp: when, rawText: line });
  }
  return out;
}

export function looksLikeApplePayLog(text) {
  const lines = (text || '').split(/\r?\n/).filter((l) => l.trim());
  return lines.length > 0 && lines.filter((l) => l.split('|').length >= 3).length >= lines.length * 0.6;
}
