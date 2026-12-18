// Realistic sample data (Australian), so every screen can be explored before real data exists.
import { addDays, todayStr } from './parse.js';

export function sampleRaws(today = todayStr()) {
  const out = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const add = (daysAgo, amount, merchant, source = 'csv', items = []) => {
    const date = addDays(today, -daysAgo);
    out.push({ date, amount, merchant, description: merchant, source, items, sample: true });
  };
  for (let d = 0; d < 120; d++) {
    const dow = (new Date(addDays(today, -d)).getDay());
    if (d % 14 === 3) add(d, 148000, 'Salary Bayside Logistics');
    if (d % 7 === 5) add(d, -48000, 'Ray White Rent');
    if (d % 30 === 9) add(d, -4500, 'Telstra Mobile');
    if (d % 30 === 20) add(d, -1899, 'Netflix.com');
    if (d % 30 === 14) add(d, -1299, 'Spotify');
    if (d % 7 === 2) {
      const milk = 310 + (d > 60 ? 0 : 20) + (d < 20 ? 15 : 0);
      const items = [
        { name: 'Full Cream Milk 2L', qty: 1, total: milk },
        { name: 'Wholemeal Bread', qty: 1, total: 450 },
        { name: 'Bananas', qty: 1, total: 280 + Math.round(rnd() * 120) },
        { name: 'Chicken Breast 1kg', qty: 1, total: 1200 + Math.round(rnd() * 200) },
        { name: 'Greek Yoghurt 1kg', qty: 1, total: 650 },
        { name: 'Pasta 500g', qty: 2, total: 360 },
      ].slice(0, 3 + Math.floor(rnd() * 4));
      const total = items.reduce((s, i) => s + i.total, 0);
      add(d, -total, rnd() > 0.5 ? 'Woolworths' : 'Coles', 'receipt', items);
    }
    if (d % 9 === 4) add(d, -(5500 + Math.round(rnd() * 2500)), rnd() > 0.5 ? 'BP Express' : 'Ampol Foodary', 'applepay');
    if (dow === 6 && rnd() > 0.3) add(d, -(2200 + Math.round(rnd() * 3000)), rnd() > 0.5 ? 'Guzman Y Gomez' : 'Uber Eats', 'applepay');
    if (rnd() > 0.72) add(d, -(450 + Math.round(rnd() * 150)), 'Gloria Jeans Coffees', 'dictation', [{ name: 'Coffee', qty: 1, total: null }]);
    if (d % 23 === 11) add(d, -(2500 + Math.round(rnd() * 6000)), 'Kmart', 'applepay');
    if (d % 40 === 17) add(d, -3999, 'Bunnings Warehouse', 'applepay');
  }
  return out;
}

export function samplePlan(today = todayStr()) {
  // Next pay day matches the sample salary rhythm (every 14 days).
  let next = addDays(today, -3 + 14);
  while (next > addDays(today, 14)) next = addDays(next, -14);
  return {
    balance: 184000, buffer: 20000, rate: 3700, hoursPerWeek: 20, payEvery: 'fortnightly', nextPayDay: next,
    bills: [
      { name: 'Rent', amount: 48000, every: 'weekly', next: addDays(today, 2) },
      { name: 'Phone', amount: 4500, every: 'monthly', next: addDays(today, 21) },
      { name: 'Netflix', amount: 1899, every: 'monthly', next: addDays(today, 10) },
      { name: 'Car insurance', amount: 52000, every: 'yearly', next: addDays(today, 40) },
    ],
    variable: [{ name: 'Petrol', perWeek: 4500 }, { name: 'Groceries', perWeek: 9000 }, { name: 'Eating out', perWeek: 4000 }],
    planned: [{ name: 'Car service', amount: 32000, date: addDays(today, 18) }],
    sample: true,
  };
}
