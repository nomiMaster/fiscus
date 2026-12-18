import { parseSpoken, parseReceipt, parseBankCSV, parseApplePayLog } from '../js/parse.js';
import { categorize, cleanMerchant, classifyItem } from '../js/categorize.js';
import { importBatch, csvKey, applePayKey } from '../js/ledger.js';
import { forecast } from '../js/forecast.js';
let fails = 0;
const eq = (name, a, b) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) { fails++; console.log('FAIL', name, JSON.stringify(a), '!=', JSON.stringify(b)); } else console.log('ok  ', name); };
const ref = new Date(2026, 11, 16, 12);
let r = parseSpoken('spent $45.20 at Woolworths on milk and bread yesterday', ref);
eq('spoken amount', r.amount, -4520); eq('spoken merchant', r.merchant, 'Woolworths'); eq('spoken date', r.date, '2026-12-15'); eq('spoken items', r.items.map(i=>i.name), ['Milk','Bread']);
r = parseSpoken('coffee 5.50', ref); eq('coffee', [r.amount, r.items[0]?.name], [-550, 'Coffee']);
r = parseSpoken('twenty five dollars petrol at BP', ref); eq('words', [r.amount, r.merchant], [-2500, 'Bp']);
r = parseSpoken('got paid 1200 dollars', ref); eq('income', r.amount, 120000);
r = parseSpoken('milk $3.10 and bread $4.50 at Coles last Monday', ref); eq('pairs', [r.amount, r.items.map(i=>[i.name,i.total]), r.merchant, r.date], [-760, [['Milk',310],['Bread',450]], 'Coles', '2026-12-14']);
console.log(JSON.stringify(parseSpoken('12 dollars 50 for lunch at Guzman', ref)));
const receipt = `WOOLWORTHS
Metro Town Hall
TAX INVOICE ABN 88 000 014 675
WW FULL CREAM MILK 2L 3.10
HELGAS WHOLEMEAL BREAD 5.50
BANANAS CAVENDISH 2.85
2 @ $1.50
COKE NO SUGAR 1.25L 3.00
SUBTOTAL 14.45
TOTAL 14.45
EFTPOS 14.45
12/12/2026 10:41`;
r = parseReceipt(receipt, ref); console.log(JSON.stringify(r));
eq('receipt total', r.total, 1445); eq('receipt date', r.date, '2026-12-12'); eq('receipt merchant', r.merchant, 'WOOLWORTHS');
const cba = `12/12/2026,-14.45,"WOOLWORTHS 1234 SYDNEY NS AUS Card xx1234 Value Date: 12/12/2026",+1000.00
13/12/2026,-60.00,"BP EXPRESS PARRAMATTA NS AUS",+940.00
15/12/2026,+1500.00,"Salary ACME PTY LTD",+2440.00
15/12/2026,-5.00,"GLORIA JEANS",+2435.00
15/12/2026,-5.00,"GLORIA JEANS",+2430.00`;
const p = parseBankCSV(cba, ref); eq('cba rows', p.rows.length, 5); console.log(JSON.stringify(p.rows[0]));
const westpac = `Bank Account,Date,Narrative,Debit Amount,Credit Amount,Balance,Categories,Serial
032000123456,13/12/2026,EFTPOS PURCHASE COLES 0456,25.30,,1200.00,OTHER,
032000123456,14/12/2026,DEPOSIT PAYROLL,,800.00,2000.00,INCOME,`;
const w = parseBankCSV(westpac, ref); eq('westpac', w.rows.map(x=>[x.date,x.amount]), [['2026-12-13',-2530],['2026-12-14',80000]]);
const nab = `Date,Amount,Account Number,,Transaction Type,Transaction Details,Balance,Category,Merchant Name
14 Dec 26,-12.50,123,,EFTPOS DEBIT,V1234 GUZMAN Y GOMEZ SYDNEY,100.00,Dining,Guzman Y Gomez`;
const n = parseBankCSV(nab, ref); eq('nab', [n.rows[0].date, n.rows[0].amount, n.rows[0].merchant], ['2026-12-14', -1250, 'Guzman Y Gomez']);
const ing = `Date,Description,Credit,Debit,Balance
14/12/2026,Visa Purchase - Receipt 123 Netflix.com Melbourne,,-18.99,500`;
eq('ing', parseBankCSV(ing, ref).rows[0].amount, -1899);
eq('clean', cleanMerchant('WOOLWORTHS 1234 SYDNEY NS AUS Card xx1234 Value Date: 12/12/2026').key, 'woolworths sydney');
eq('cat bp', categorize({amount:-6000, merchant:'BP EXPRESS PARRAMATTA'}).category, 'Transport');
eq('cat uber eats', categorize({amount:-3000, merchant:'UBER *EATS'}).subcategory, 'Delivery');
eq('lunch', parseSpoken('12 dollars 50 for lunch at Guzman', ref).amount, -1250);
eq('pb', classifyItem('Kraft Peanut Butter 375g').product, 'Spreads');
eq('cat unknown', categorize({amount:-3000, merchant:'Zorbas Emporium'}), {category:'Other', subcategory:'Zorbas Emporium', merchantKey:'zorbas emporium', merchantName:'Zorbas Emporium', how:'invented'});
eq('item milk', classifyItem('WW FULL CREAM MILK 2L').product, 'Milk');
// Matching: apple pay + receipt + csv for one purchase = one transaction
const learned = {};
let db = [];
const ap = parseApplePayLog('2026-12-12T10:41:00+11:00|$14.45|Woolworths|Visa\n2026-12-15T08:00:00+11:00|$5.00|Gloria Jeans|Visa', ref);
let res = importBatch(db, ap.map(a=>({...a, source:'applepay', importKey: applePayKey(a)})), learned); db = res.toSave; eq('ap added', res.added, 2);
const rec = parseReceipt(receipt, ref);
res = importBatch(db, [{date: rec.date, amount: -rec.total, merchant: rec.merchant, items: rec.items, source:'receipt'}], learned); eq('receipt merged', res.merged, 1);
db = db.map(t => res.toSave.find(x=>x.id===t.id) || t);
res = importBatch(db, p.rows.map(r=>({...r, source:'csv', importKeyBase: csvKey(r)})), learned);
eq('csv: merged/added', [res.merged, res.added], [2, 3]);
const all = [...db.filter(t=>!res.toSave.find(x=>x.id===t.id)), ...res.toSave];
res = importBatch(all, p.rows.map(r=>({...r, source:'csv', importKeyBase: csvKey(r)})), learned); eq('csv reimport dupes', res.dupes, 5);
const wool = all.find(t=>t.amount===-1445); eq('merged woolies', [wool.sources, wool.items.length, wool.category], [['applepay','receipt','csv'], 4, 'Groceries']);
// Forecast
const f = forecast({balance: 50000, buffer: 0, rate: 3000, hoursPerWeek: 20, payEvery:'fortnightly', nextPayDay:'2026-12-18', bills:[{name:'Rent', amount: 90000, every:'fortnightly', next:'2026-12-17'},{name:'Phone', amount:3500, every:'monthly', next:'2026-12-28'}], variable:[{name:'Petrol', perWeek: 7000}], planned:[]}, '2026-12-16', '2027-01-15', '2026-12-16');
console.log(JSON.stringify({e:f.earnings, x:f.expenses, s:f.savings, low:f.low, short:f.shortfall, end:f.endBalance}));
eq('forecast pay count', f.events.filter(e=>e.kind==='pay').length, 3);
eq('forecast shortfall', !!f.shortfall, true);
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
// Issue #1
{
  const r1 = parseSpoken('Chicken kebab for $18.5 from Kebabs on High', ref);
  eq('#1 kebab', [r1.amount, r1.merchant, r1.items.map(i=>[i.name,i.total])], [-1850, 'Kebabs on High', [['Chicken kebab',1850]]]);
  const r2 = parseSpoken('$18.50 kebab at Kebabs on High yesterday', ref);
  eq('#1 order2', [r2.amount, r2.merchant, r2.items[0]?.name, r2.date], [-1850, 'Kebabs on High', 'Kebab', '2026-12-15']);
  const r3 = parseSpoken('18.5 chicken kebab Kebabs on High', ref); console.log(JSON.stringify(r3));
  eq('#1 no $', r3.amount, -1850);
  const r4 = parseSpoken('spent 45 dollars at Woolworths on milk and bread', ref);
  eq('woolies on items', [r4.amount, r4.merchant, r4.items.map(i=>i.name)], [-4500, 'Woolworths', ['Milk','Bread']]);
  const r5 = parseSpoken('lunch at Pizza on the Park for $22', ref);
  eq('pizza on the park', [r5.amount, r5.merchant, r5.items.map(i=>i.name)], [-2200, 'Pizza on the Park', ['Lunch']]);
  eq('cat kebab', categorize({amount:-1850, merchant:'Kebabs on High', items:[{name:'Chicken kebab'}]}).category, 'Eating out');
}
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
{
  const t1 = parseSpoken('coffee $5 at Gloria Jeans at 8:30am', ref);
  eq('time spoken', [t1.time, t1.merchant, t1.amount], ['08:30', 'Gloria Jeans', -500]);
  const t2 = parseSpoken('$5 coffee at 3pm from Gloria Jeans', ref);
  eq('time 3pm', [t2.time, t2.merchant], ['15:00', 'Gloria Jeans']);
  // two $5 coffees same day: morning Apple Pay, afternoon spoken -> stay separate; matching time -> merge
  const L = {}; let db2 = [];
  const ap2 = parseApplePayLog('2026-12-16T08:31:00+11:00|$5.00|Gloria Jeans|Visa', ref);
  eq('ap time', ap2[0].time, '08:31');
  let r = importBatch(db2, ap2.map(a=>({...a, source:'applepay', importKey: applePayKey(a)})), L); db2 = r.toSave; const base = JSON.stringify(db2); const fresh = () => JSON.parse(base);
  r = importBatch(fresh(), [{...parseSpoken('coffee $5 at Gloria Jeans at 3pm', ref), source:'dictation'}], L); eq('different time stays separate', [r.added, r.merged], [1, 0]);
  r = importBatch(fresh(), [{...parseSpoken('coffee $5 at Gloria Jeans at 8:45am', ref), source:'dictation'}], L); eq('same time merges', [r.added, r.merged], [0, 1]);
  r = importBatch(fresh(), [{...parseSpoken('coffee $5 at Gloria Jeans', ref), source:'dictation'}], L); eq('no time merges', [r.added, r.merged], [0, 1]);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
{
  const shot = `Kebabs on High (Norlane)\n\nNorlane, VIC\n\n-$18.50\n\nFri 18 Dec 2026, 01:40 PM (Syd/Melb time)\nMastercard ses 9952\n\nReceipt number: V635204852472`;
  const r = parseReceipt(shot, new Date(2026, 11, 18, 15));
  eq('bank screenshot', [r.merchant, r.total, r.date, r.time, r.items.length], ['Kebabs on High', 1850, '2026-12-18', '13:40', 0]);
  const noAmt = parseReceipt(shot.replace('-$18.50\n', ''), new Date(2026, 11, 18, 15));
  eq('screenshot w/o amount', noAmt.total, null);
  // spoken kebab then screenshot of same purchase -> one entry
  const L = {}; let d = [];
  let res = importBatch(d, [{...parseSpoken('Chicken kebab for $18.5 from Kebabs on High', new Date(2026,11,18,14)), source:'dictation'}], L); d = res.toSave;
  res = importBatch(d, [{ date: r.date, time: r.time, amount: -r.total, merchant: r.merchant, items: r.items, source: 'receipt' }], L);
  eq('screenshot matches spoken', [res.added, res.merged], [0, 1]);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
{
  const coles = `Coles Supermarkets Australia Pty Ltd
Coles Geelong West
ABN 45 004 189 708
TAX INVOICE
COLES FULL CREAM MILK 3L 4.65
BANANAS PER KG
0.856 kg NET @ $3.90/kg 3.34
TIM TAM ORIGINAL 200G
Qty 2 @ $3.50 each 7.00
^ COLES CHICKEN BREAST FILLET 1KG 13.00
PROMOTIONAL PRICE -2.00
HELGAS MIXED GRAIN 750G 6.00
SUBTOTAL 31.99
TOTAL $31.99
Rounding 0.00
MASTERCARD 31.99
GST INCLUDED IN TOTAL 0.91
You saved $2.00
18/12/2026 14:22`;
  const r = parseReceipt(coles, new Date(2026, 11, 18, 15));
  console.log(JSON.stringify(r.items));
  eq('coles total', r.total, 3199);
  eq('coles items', r.items.map(i=>[i.name, i.qty, i.total]), [['Coles Full Cream Milk 3L',1,465],['Bananas Per Kg',1,334],['Tim Tam Original 200G',2,700],['Coles Chicken Breast Fillet 1KG',1,1100],['Helgas Mixed Grain 750G',1,600]]);
  eq('coles sum = total', r.itemSum, 3199);
  eq('coles time', r.time, '14:22');
}
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
