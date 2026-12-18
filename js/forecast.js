// Simple cash-flow forecast. Pure functions.
import { addDays, dayDiff } from './parse.js';

export const FREQ_DAYS = { weekly: 7, fortnightly: 14, monthly: 'm', quarterly: 'q', yearly: 'y', once: 0 };

// All occurrence dates of a repeating thing from `next` within [from, to].
export function occurrences(next, every, from, to) {
  const out = [];
  if (!next) return out;
  if (every === 'once') { if (next >= from && next <= to) out.push(next); return out; }
  let d = next, i = 0;
  const step = (base, n) => {
    if (every === 'weekly') return addDays(base, 7 * n);
    if (every === 'fortnightly') return addDays(base, 14 * n);
    const months = every === 'monthly' ? n : every === 'quarterly' ? 3 * n : 12 * n;
    const [y, m, dd] = base.split('-').map(Number);
    const t = new Date(y, m - 1 + months, 1);
    const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
    t.setDate(Math.min(dd, last));
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  };
  // Walk backwards if `next` is after `from` (so a range in the past/future still works), then forwards.
  while (d > from && i > -600) { i--; d = step(next, i); }
  while (d <= to && i < 2000) {
    if (d >= from) out.push(d);
    i++; d = step(next, i);
  }
  return out;
}

// settings: { balance (cents, today's), buffer (cents), rate (cents/hr take-home), hoursPerWeek, payEvery, nextPayDay,
//   bills:[{name, amount(cents), every, next}], variable:[{name, perWeek(cents)}], planned:[{name, amount, date}] }
export function forecast(settings, from, to, today) {
  const s = settings || {};
  const events = [];
  const periodWeeks = { weekly: 1, fortnightly: 2, monthly: 52 / 12 }[s.payEvery || 'fortnightly'] || 2;
  const payAmount = Math.round((s.rate || 0) * (s.hoursPerWeek || 0) * periodWeeks);
  const start = today < from ? today : from; // simulate from today so the balance carries into a future range
  if (payAmount > 0 && s.nextPayDay) {
    for (const d of occurrences(s.nextPayDay, s.payEvery || 'fortnightly', start, to)) events.push({ date: d, amount: payAmount, name: 'Pay', kind: 'pay' });
  }
  for (const b of s.bills || []) {
    if (!b.amount || !b.next) continue;
    for (const d of occurrences(b.next, b.every || 'monthly', start, to)) events.push({ date: d, amount: -Math.abs(b.amount), name: b.name || 'Bill', kind: 'bill' });
  }
  for (const p of s.planned || []) {
    if (p.amount && p.date && p.date >= start && p.date <= to) events.push({ date: p.date, amount: -Math.abs(p.amount), name: p.name || 'Planned', kind: 'planned' });
  }
  const dailyVariable = (s.variable || []).reduce((t, v) => t + Math.abs(v.perWeek || 0), 0) / 7;

  // Day-by-day balance (only meaningful from today on).
  let bal = s.balance || 0, low = { date: null, balance: Infinity }, firstShort = null;
  const buffer = s.buffer || 0;
  const days = [];
  const simFrom = today > start ? today : start;
  let carried = 0;
  const totals = { earnings: 0, bills: 0, planned: 0, variable: 0 };
  const n = dayDiff(start, to);
  for (let i = 0; i <= n; i++) {
    const d = addDays(start, i);
    const todays = events.filter((e) => e.date === d);
    const inRange = d >= from;
    const net = todays.reduce((t, e) => t + e.amount, 0) - dailyVariable;
    if (inRange) {
      for (const e of todays) { if (e.kind === 'pay') totals.earnings += e.amount; else if (e.kind === 'bill') totals.bills -= e.amount; else totals.planned -= e.amount; }
      totals.variable += dailyVariable;
    }
    if (d >= simFrom) {
      bal += net;
      if (!inRange) carried += net;
      if (inRange) {
        days.push({ date: d, balance: Math.round(bal), events: todays });
        if (bal < low.balance) low = { date: d, balance: Math.round(bal) };
        if (bal < buffer && !firstShort) firstShort = { date: d, balance: Math.round(bal) };
      }
    }
  }
  totals.variable = Math.round(totals.variable);
  const expenses = totals.bills + totals.planned + totals.variable;
  return {
    from, to,
    earnings: totals.earnings,
    expenses,
    bills: totals.bills, planned: totals.planned, variable: totals.variable,
    savings: totals.earnings - expenses,
    startBalance: Math.round((s.balance || 0) + carried),
    endBalance: days.length ? days[days.length - 1].balance : Math.round(bal),
    low: low.date ? low : null,
    shortfall: firstShort,
    events: events.filter((e) => e.date >= from && e.date <= to).sort((a, b) => a.date.localeCompare(b.date)),
    days,
    payAmount,
  };
}
