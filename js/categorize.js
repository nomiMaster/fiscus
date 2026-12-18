// Automatic categorisation: built-in Australian rules + a learning dictionary.
// Pure functions (no DOM) so they can be tested in Node.

// [category, subcategory, keywords]. Keywords match as whole words / phrases.
export const MERCHANT_RULES = [
  ['Income', 'Salary', ['salary', 'wages', 'wage', 'payroll', 'pay from', 'pay day', 'got paid', 'paycheck', 'paycheque']],
  ['Income', 'Government', ['centrelink', 'services australia', 'ato refund', 'tax refund', 'medicare benefit']],
  ['Income', 'Interest', ['interest credit', 'credit interest', 'bonus interest', 'interest earned']],
  ['Income', 'Refund', ['refund', 'reversal', 'cashback', 'cash back']],
  ['Groceries', 'Supermarket', ['woolworths', 'woolies', 'coles', 'aldi', 'iga', 'foodworks', 'harris farm', 'costco', 'drakes', 'foodland', 'spar', 'supa iga', 'friendly grocer', 'supermarket', 'grocer', 'groceries']],
  ['Groceries', 'Fresh market', ['butcher', 'fruit market', 'greengrocer', 'fish market', 'deli', 'farmers market']],
  ['Transport', 'Fuel', ['bp', 'shell', 'ampol', 'caltex', 'united petroleum', 'puma energy', 'liberty oil', 'metro petroleum', 'eg australia', 'eg group', 'otr', 'speedway', 'fuel', 'petrol', 'servo', 'diesel', 'unleaded']],
  ['Transport', 'Public transport', ['opal', 'myki', 'translink', 'go card', 'transperth', 'metrocard', 'adelaide metro', 'transport for nsw', 'train', 'bus fare', 'ferry']],
  ['Transport', 'Rideshare & taxi', ['uber trip', 'uber bv', 'didi', 'ola', 'taxi', '13cabs', 'cabcharge', 'shebah']],
  ['Transport', 'Parking', ['parking', 'wilson parking', 'secure parking', 'care park', 'carpark', 'car park', 'easypark', 'cellopark']],
  ['Transport', 'Tolls', ['linkt', 'etoll', 'e-toll', 'eastlink', 'citylink', 'toll']],
  ['Transport', 'Car', ['rego', 'registration', 'mechanic', 'car service', 'tyres', 'repco', 'supercheap auto', 'autobarn', 'car wash']],
  ['Eating out', 'Delivery', ['uber eats', 'ubereats', 'menulog', 'doordash', 'deliveroo']],
  ['Eating out', 'Fast food', ['mcdonalds', "mcdonald's", 'maccas', 'kfc', 'hungry jacks', "hungry jack's", 'subway', 'dominos', "domino's", 'pizza hut', 'guzman', 'grilld', "grill'd", 'nandos', "nando's", 'oporto', 'red rooster', 'zambrero', 'mad mex', 'taco bell', 'schnitz', 'chicken treat', 'betty', 'kebab', 'fish and chips', 'burger']],
  ['Eating out', 'Cafe', ['cafe', 'café', 'coffee', 'espresso', 'starbucks', 'gloria jeans', "gloria jean's", 'muffin break', 'boost juice', 'chatime', 'bubble tea', 'bakery', 'bakehouse', 'brumbys', 'baker']],
  ['Eating out', 'Restaurant', ['restaurant', 'bistro', 'sushi', 'thai', 'ramen', 'pizzeria', 'grill', 'dining', 'dinner out', 'lunch out', 'pub', 'hotel bar', 'tavern']],
  ['Alcohol', 'Bottle shop', ['dan murphys', "dan murphy's", 'bws', 'liquorland', 'first choice liquor', 'vintage cellars', 'bottle shop', 'bottlemart', 'cellarbrations', 'liquor']],
  ['Bills', 'Phone & internet', ['telstra', 'optus', 'vodafone', 'belong', 'boost mobile', 'amaysim', 'aussie broadband', 'tpg', 'iinet', 'dodo', 'lebara', 'felix mobile', 'superloop', 'phone bill', 'mobile plan', 'internet', 'nbn']],
  ['Bills', 'Electricity & gas', ['agl', 'origin energy', 'energyaustralia', 'energy australia', 'red energy', 'alinta', 'simply energy', 'powershop', 'momentum energy', 'lumo', 'electricity', 'power bill', 'gas bill']],
  ['Bills', 'Water', ['sydney water', 'yarra valley water', 'water bill', 'unitywater', 'urban utilities', 'sa water', 'water corporation']],
  ['Housing', 'Rent', ['rent', 'rental', 'real estate', 'ray white', 'lj hooker', 'harcourts', 'belle property', 'mcgrath', 'property management', 'bond']],
  ['Insurance', 'Insurance', ['nrma', 'aami', 'allianz', 'budget direct', 'racv', 'racq', 'rac insurance', 'youi', 'suncorp insurance', 'gio', 'qbe', 'insurance']],
  ['Health', 'Health insurance', ['bupa', 'medibank', 'hcf', 'nib', 'ahm', 'hbf', 'gmhba']],
  ['Health', 'Pharmacy', ['chemist warehouse', 'priceline', 'terrywhite', 'terry white', 'amcal', 'pharmacy', 'chemist', 'blooms']],
  ['Health', 'Medical', ['doctor', 'medical', 'gp', 'dental', 'dentist', 'physio', 'pathology', 'hospital', 'optometrist', 'specsavers', 'psychologist']],
  ['Shopping', 'Department store', ['kmart', 'target', 'big w', 'myer', 'david jones', 'best and less', 'best & less', 'big w']],
  ['Shopping', 'Hardware & garden', ['bunnings', 'mitre 10', 'total tools', 'hardware', 'nursery']],
  ['Shopping', 'Electronics', ['jb hi-fi', 'jb hifi', 'harvey norman', 'the good guys', 'officeworks', 'apple store', 'mwave', 'scorptec']],
  ['Shopping', 'Clothing', ['uniqlo', 'cotton on', 'h&m', 'zara', 'rebel', 'platypus', 'hype dc', 'cotton', 'clothing', 'shoes', 'lowes', 'rivers', 'jay jays', 'universal store']],
  ['Shopping', 'Online', ['amazon', 'ebay', 'temu', 'shein', 'catch.com', 'catch com', 'aliexpress', 'etsy']],
  ['Home', 'Furniture & homewares', ['ikea', 'fantastic furniture', 'freedom', 'adairs', 'spotlight', 'bed bath', 'house', 'amart', 'pillow talk']],
  ['Subscriptions', 'Streaming', ['netflix', 'spotify', 'stan', 'disney plus', 'disney+', 'binge', 'kayo', 'foxtel', 'youtube premium', 'paramount', 'apple music', 'prime video', 'audible']],
  ['Subscriptions', 'Apps & cloud', ['apple.com/bill', 'apple com bill', 'icloud', 'google storage', 'google one', 'microsoft', 'dropbox', 'chatgpt', 'adobe']],
  ['Entertainment', 'Going out', ['hoyts', 'event cinemas', 'village cinemas', 'reading cinemas', 'cinema', 'movies', 'ticketek', 'ticketmaster', 'concert', 'bowling', 'timezone']],
  ['Entertainment', 'Games', ['steam', 'playstation', 'xbox', 'nintendo', 'eb games']],
  ['Fitness', 'Gym', ['gym', 'anytime fitness', 'f45', 'snap fitness', 'fitness first', 'jetts', 'plus fitness', 'goodlife', 'crossfit', 'yoga', 'pilates']],
  ['Personal care', 'Hair & beauty', ['hairdresser', 'barber', 'salon', 'nails', 'beauty', 'mecca', 'sephora']],
  ['Pets', 'Pets', ['petbarn', 'pet stock', 'petstock', 'vet', 'veterinary']],
  ['Education', 'Education', ['tafe', 'university', 'uni fees', 'course', 'textbook', 'school']],
  ['Gifts & donations', 'Donations', ['donation', 'red cross', 'salvation army', 'gofundme', 'charity']],
  ['Fees & interest', 'Bank fees', ['account fee', 'monthly fee', 'atm fee', 'overdrawn', 'dishonour', 'international transaction fee', 'interest charged', 'late fee']],
  ['Cash', 'ATM', ['atm', 'cash out', 'withdrawal']],
  ['Transfers', 'Transfer', ['transfer to', 'transfer from', 'osko', 'payid', 'fast transfer', 'internal transfer', 'tfr', 'netbank transfer', 'bpay']],
];

// Item lexicon for receipt / dictation line items: keyword -> [category, subcategory, product]
export const ITEM_RULES = [
  ['Takeaway', [['kebab', 'Kebab'], ['burger', 'Burger'], ['sandwich', 'Sandwich'], ['sushi', 'Sushi'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['breakfast', 'Breakfast'], ['meal', 'Meal'], ['takeaway', 'Takeaway'], ['fish and chips', 'Fish and chips'], ['pie', 'Pie'], ['sausage roll', 'Sausage roll'], ['gozleme', 'Gozleme'], ['dumplings', 'Dumplings'], ['pho', 'Pho'], ['curry', 'Curry'], ['ramen', 'Ramen']]],
  ['Dairy & eggs', [['milk', 'Milk'], ['cheese', 'Cheese'], ['yoghurt', 'Yoghurt'], ['yogurt', 'Yoghurt'], ['butter', 'Butter'], ['cream', 'Cream'], ['eggs', 'Eggs'], ['egg', 'Eggs'], ['margarine', 'Butter']]],
  ['Bakery', [['bread', 'Bread'], ['loaf', 'Bread'], ['rolls', 'Bread rolls'], ['wraps', 'Wraps'], ['croissant', 'Pastries'], ['muffin', 'Pastries'], ['cake', 'Cake']]],
  ['Fruit & veg', [['banana', 'Bananas'], ['bananas', 'Bananas'], ['apple', 'Apples'], ['apples', 'Apples'], ['avocado', 'Avocados'], ['avo', 'Avocados'], ['tomato', 'Tomatoes'], ['tomatoes', 'Tomatoes'], ['potato', 'Potatoes'], ['potatoes', 'Potatoes'], ['onion', 'Onions'], ['onions', 'Onions'], ['carrot', 'Carrots'], ['carrots', 'Carrots'], ['lettuce', 'Lettuce'], ['broccoli', 'Broccoli'], ['spinach', 'Spinach'], ['cucumber', 'Cucumber'], ['capsicum', 'Capsicum'], ['mushroom', 'Mushrooms'], ['mushrooms', 'Mushrooms'], ['orange', 'Oranges'], ['oranges', 'Oranges'], ['mandarin', 'Mandarins'], ['grapes', 'Grapes'], ['strawberries', 'Strawberries'], ['blueberries', 'Blueberries'], ['mango', 'Mangoes'], ['watermelon', 'Watermelon'], ['lemon', 'Lemons'], ['garlic', 'Garlic'], ['pumpkin', 'Pumpkin'], ['zucchini', 'Zucchini'], ['salad', 'Salad'], ['fruit', 'Fruit'], ['veg', 'Vegetables'], ['vegetables', 'Vegetables']]],
  ['Meat & seafood', [['chicken', 'Chicken'], ['beef', 'Beef'], ['mince', 'Mince'], ['steak', 'Steak'], ['lamb', 'Lamb'], ['pork', 'Pork'], ['sausages', 'Sausages'], ['sausage', 'Sausages'], ['snags', 'Sausages'], ['bacon', 'Bacon'], ['ham', 'Ham'], ['salmon', 'Salmon'], ['fish', 'Fish'], ['prawns', 'Prawns'], ['tuna', 'Tuna']]],
  ['Pantry', [['rice', 'Rice'], ['pasta', 'Pasta'], ['spaghetti', 'Pasta'], ['noodles', 'Noodles'], ['flour', 'Flour'], ['sugar', 'Sugar'], ['oil', 'Oil'], ['sauce', 'Sauces'], ['cereal', 'Cereal'], ['weet-bix', 'Cereal'], ['weetbix', 'Cereal'], ['oats', 'Oats'], ['beans', 'Beans'], ['soup', 'Soup'], ['peanut butter', 'Spreads'], ['vegemite', 'Spreads'], ['jam', 'Spreads'], ['honey', 'Spreads'], ['salt', 'Seasoning'], ['spices', 'Seasoning']]],
  ['Snacks', [['chips', 'Chips'], ['chocolate', 'Chocolate'], ['choc', 'Chocolate'], ['biscuits', 'Biscuits'], ['biscuit', 'Biscuits'], ['tim tam', 'Biscuits'], ['lollies', 'Lollies'], ['crackers', 'Crackers'], ['nuts', 'Nuts'], ['popcorn', 'Popcorn']]],
  ['Drinks', [['coke', 'Soft drink'], ['pepsi', 'Soft drink'], ['soft drink', 'Soft drink'], ['lemonade', 'Soft drink'], ['juice', 'Juice'], ['water', 'Water'], ['coffee', 'Coffee'], ['tea', 'Tea'], ['energy drink', 'Energy drinks'], ['red bull', 'Energy drinks'], ['mother', 'Energy drinks'], ['kombucha', 'Kombucha']]],
  ['Alcohol', [['beer', 'Beer'], ['wine', 'Wine'], ['spirits', 'Spirits'], ['vodka', 'Spirits'], ['rum', 'Spirits'], ['whisky', 'Spirits'], ['cider', 'Cider']]],
  ['Frozen', [['frozen', 'Frozen food'], ['ice cream', 'Ice cream'], ['icecream', 'Ice cream'], ['pizza', 'Pizza'], ['chips frozen', 'Frozen chips']]],
  ['Household', [['toilet paper', 'Toilet paper'], ['toilet tissue', 'Toilet paper'], ['paper towel', 'Paper towel'], ['tissues', 'Tissues'], ['detergent', 'Laundry'], ['laundry', 'Laundry'], ['dishwash', 'Dishwashing'], ['dishwasher', 'Dishwashing'], ['bin bags', 'Bin bags'], ['garbage bags', 'Bin bags'], ['cleaner', 'Cleaning'], ['bleach', 'Cleaning'], ['sponge', 'Cleaning'], ['foil', 'Kitchen wrap'], ['cling wrap', 'Kitchen wrap'], ['batteries', 'Batteries'], ['light bulb', 'Light bulbs']]],
  ['Personal care', [['shampoo', 'Shampoo'], ['conditioner', 'Conditioner'], ['toothpaste', 'Toothpaste'], ['toothbrush', 'Toothbrush'], ['soap', 'Soap'], ['body wash', 'Body wash'], ['deodorant', 'Deodorant'], ['razor', 'Razors'], ['sunscreen', 'Sunscreen'], ['panadol', 'Medicine'], ['nurofen', 'Medicine'], ['vitamins', 'Vitamins']]],
  ['Baby', [['nappies', 'Nappies'], ['wipes', 'Wipes'], ['formula', 'Baby formula']]],
  ['Pets', [['dog food', 'Pet food'], ['cat food', 'Pet food'], ['pet food', 'Pet food'], ['kitty litter', 'Kitty litter']]],
  ['Fuel', [['unleaded', 'Petrol'], ['ulp', 'Petrol'], ['e10', 'Petrol'], ['premium', 'Petrol'], ['diesel', 'Diesel'], ['petrol', 'Petrol'], ['fuel', 'Petrol']]],
];

const STOPWORDS = new Set(['the', 'a', 'an', 'and', 'of', 'for', 'with', 'pk', 'pack', 'ea', 'each', 'kg', 'g', 'ml', 'l', 'x', 'woolworths', 'coles', 'ww', 'cw', 'home', 'brand', 'select', 'macro', 'essentials', 'smart', 'buy']);

export function norm(s) {
  return (s || '').toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9&'+.\-/*\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'); }
const reCache = new Map();
function hasWord(text, kw) {
  let re = reCache.get(kw);
  if (!re) { re = new RegExp('(^|[^a-z0-9])' + escapeRe(kw) + '(?:s|es)?($|[^a-z0-9])'); reCache.set(kw, re); }
  return re.test(text);
}

export function titleCase(s) {
  return (s || '').toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).trim();
}

// Turn a messy bank description into a stable short merchant key & display name.
export function cleanMerchant(desc) {
  let s = ' ' + (desc || '').toLowerCase() + ' ';
  s = s.replace(/value date:?\s*\d{1,2}\/\d{1,2}\/\d{2,4}/g, ' ')
    .replace(/card\s*(no\.?)?\s*x+\d+/g, ' ')
    .replace(/x{2,}\d{2,}/g, ' ')
    .replace(/\b(visa|mastercard|debit|eftpos|purchase|pos|authority|auth|aus|au|australia|pty|ltd|limited|tap and pay|contactless|apple pay|google pay|direct debit|dd|ref|receipt|card|online|payment|transaction|txn|sq \*|sp \*|sq|sp|paypal \*|zlr\*|ezi\*)\b/g, ' ')
    .replace(/\b(nsw|vic|qld|wa|sa|tas|act|nt|ns)\b/g, ' ')
    .replace(/\b\d{2}\/\d{2}(\/\d{2,4})?\b/g, ' ')
    .replace(/[#*]+/g, ' ')
    .replace(/\b\d+\b/g, ' ')
    .replace(/[^a-z&'\s.\-]/g, ' ')
    .replace(/\s+/g, ' ').trim();
  const words = s.split(' ').filter((w) => w.length > 1 || w === '&');
  const key = words.slice(0, 3).join(' ');
  return { key: key || norm(desc).slice(0, 30), name: titleCase(words.slice(0, 3).join(' ')) || (desc || '').trim().slice(0, 30) };
}

export function matchMerchantRule(text) {
  const t = ' ' + norm(text).replace(/\*/g, ' ').replace(/\s+/g, ' ') + ' ';
  // Longest keyword wins (e.g. "uber eats" beats "uber").
  let best = null;
  for (const [cat, sub, kws] of MERCHANT_RULES) {
    for (const kw of kws) {
      if (hasWord(t, kw) && (!best || kw.length > best.kw.length)) best = { category: cat, subcategory: sub, kw };
    }
  }
  return best;
}

// Parse a pack size like "2L", "600ml", "1.5kg", "500g", "12pk".
export function parseSize(name) {
  const t = (name || '').toLowerCase();
  let m = t.match(/(\d+(?:\.\d+)?)\s*(ml|l|lt|litre|liter|g|gm|kg)\b/);
  if (!m) return null;
  let v = parseFloat(m[1]);
  const u = m[2];
  if (u === 'ml') return { qty: v / 1000, unit: 'L' };
  if (u === 'l' || u === 'lt' || u === 'litre' || u === 'liter') return { qty: v, unit: 'L' };
  if (u === 'g' || u === 'gm') return { qty: v / 1000, unit: 'kg' };
  if (u === 'kg') return { qty: v, unit: 'kg' };
  return null;
}

export function classifyItem(name, learned = {}) {
  const t = ' ' + norm(name) + ' ';
  const lk = learned.items || {};
  const productGuess = productKeyFromName(name);
  if (lk[productGuess]) return { ...lk[productGuess], product: lk[productGuess].product || titleCase(productGuess) };
  // The head noun is usually last ("full cream milk" -> milk), so the match ending latest wins; ties go to the longer keyword.
  let best = null;
  for (const [cat, list] of ITEM_RULES) {
    for (const [kw, product] of list) {
      if (!hasWord(t, kw)) continue;
      const end = t.lastIndexOf(kw) + kw.length;
      if (!best || end > best.end || (end === best.end && kw.length > best.kw.length)) best = { category: cat, subcategory: product, product, kw, end };
    }
  }
  if (best) return { category: best.category, subcategory: best.subcategory, product: best.product };
  // Invent a new product from the first meaningful word(s).
  const p = titleCase(productGuess) || 'Misc';
  return { category: 'Other items', subcategory: p, product: p, invented: true };
}

export function productKeyFromName(name) {
  const words = norm(name).replace(/\d+(\.\d+)?\s*(ml|l|g|kg|pk|pack|x)\b/g, ' ').replace(/[^a-z\s]/g, ' ').split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
  return words.slice(0, 2).join(' ');
}

// Categorise a whole transaction.
// tx: {amount (cents, <0 expense), merchant, description, items}
export function categorize(tx, learned = {}) {
  const text = [tx.merchant, tx.description].filter(Boolean).join(' ');
  const { key, name } = cleanMerchant(tx.merchant || tx.description || '');
  const lm = (learned.merchants || {})[key];
  if (lm) return { category: lm.category, subcategory: lm.subcategory, merchantKey: key, merchantName: name, how: 'learned' };

  const rule = matchMerchantRule(text);
  // Income vs expense sanity: an income rule on an expense (or vice versa) is ignored, except refunds.
  if (rule) {
    const isIncomeRule = rule.category === 'Income';
    if (tx.amount > 0 && !isIncomeRule && rule.category !== 'Transfers') {
      return { category: 'Income', subcategory: 'Refund', merchantKey: key, merchantName: name, how: 'rule' };
    }
    if (!(tx.amount < 0 && isIncomeRule)) return { category: rule.category, subcategory: rule.subcategory, merchantKey: key, merchantName: name, how: 'rule' };
  }

  if (tx.amount > 0) return { category: 'Income', subcategory: titleCase(name) || 'Other income', merchantKey: key, merchantName: name, how: 'invented' };

  // Infer from items (by spend).
  if (tx.items && tx.items.length) {
    const byCat = {};
    for (const it of tx.items) {
      const c = it.category || classifyItem(it.name, learned).category;
      byCat[c] = (byCat[c] || 0) + Math.abs(it.total || 1);
    }
    const top = Object.entries(byCat).sort((a, b) => b[1] - a[1])[0];
    if (top && top[0] !== 'Other items') {
      const groceryish = ['Dairy & eggs', 'Bakery', 'Fruit & veg', 'Meat & seafood', 'Pantry', 'Snacks', 'Drinks', 'Frozen', 'Household', 'Baby'];
      if (top[0] === 'Takeaway') return { category: 'Eating out', subcategory: 'Takeaway', merchantKey: key, merchantName: name, how: 'items' };
      if (top[0] === 'Fuel') return { category: 'Transport', subcategory: 'Fuel', merchantKey: key, merchantName: name, how: 'items' };
      if (tx.items.length >= 3 || groceryish.includes(top[0]) && tx.items.length > 1) return { category: 'Groceries', subcategory: 'Supermarket', merchantKey: key, merchantName: name, how: 'items' };
      if (top[0] === 'Drinks' || top[0] === 'Bakery') return { category: 'Eating out', subcategory: 'Cafe', merchantKey: key, merchantName: name, how: 'items' };
      return { category: top[0], subcategory: tx.items[0].subcategory || top[0], merchantKey: key, merchantName: name, how: 'items' };
    }
  }
  // Invent: the merchant becomes its own sub-category under a new group.
  return { category: 'Other', subcategory: name || 'Unknown', merchantKey: key, merchantName: name, how: 'invented' };
}

// Teach the dictionary from a confident result (items/receipt) or a user correction.
export function learnMerchant(learned, key, category, subcategory) {
  learned.merchants = learned.merchants || {};
  if (!key) return learned;
  learned.merchants[key] = { category, subcategory };
  return learned;
}

export function learnItem(learned, name, category, subcategory, product) {
  learned.items = learned.items || {};
  const k = productKeyFromName(name);
  if (k) learned.items[k] = { category, subcategory, product: product || subcategory };
  return learned;
}

// Australian seasons.
export function season(dateStr) {
  const m = Number(dateStr.slice(5, 7));
  if (m === 12 || m <= 2) return 'Summer';
  if (m <= 5) return 'Autumn';
  if (m <= 8) return 'Winter';
  return 'Spring';
}
