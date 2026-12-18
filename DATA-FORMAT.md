# Fiscus data format (schema version 1)

Fiscus keeps everything on your phone. **Settings → Save a backup** writes one JSON file that holds all of it. Any future app, script or spreadsheet can read that file. **Settings → Export as spreadsheets** writes two CSV files, `transactions` and `items`, for Excel or Numbers.

Nothing is thrown away. Each entry keeps the original text it came from (`rawText`), so when the rules improve, old entries can be re-labelled. Fiscus re-labels entries you didn't set by hand every time the app updates.

## Conventions
- Money is whole **cents, AUD**. Negative means money out, positive means money in.
- Dates are `YYYY-MM-DD` in your local time.

## Backup file (JSON)
```json
{
  "app": "fiscus",
  "schemaVersion": 1,
  "appVersion": "2.1.0",
  "exportedAt": "2026-12-18T04:50:00.000Z",
  "schema": { "...": "short field descriptions, same as below" },
  "txs": [ Transaction, ... ],
  "learned": { "merchants": { "woolworths": { "category": "Groceries", "subcategory": "Supermarket" } },
               "items": { "full cream": { "category": "Dairy & eggs", "subcategory": "Milk", "product": "Milk" } } },
  "plan": { "balance": 184000, "buffer": 20000, "rate": 3700, "hoursPerWeek": 20, "payEvery": "fortnightly",
            "nextPayDay": "2026-12-29", "bills": [{ "name": "Rent", "amount": 48000, "every": "weekly", "next": "2026-12-20" }],
            "variable": [{ "name": "Petrol", "perWeek": 4500 }], "planned": [{ "name": "Car service", "amount": 32000, "date": "2027-01-05" }] },
  "feedback": [{ "id": "...", "kind": "Bug|Idea|Change", "text": "...", "date": "...", "screen": "home", "appVersion": "2.1.0" }]
}
```

### Transaction
| field | meaning |
|---|---|
| `id` | unique id |
| `date` | date of the purchase |
| `amount` | cents; negative = spending |
| `merchant` | tidied shop or payer name |
| `merchantKey` | normalised key used for learning |
| `description` | text as given (bank description, or what you said) |
| `extraDescription` | extra text from a second source joined to this entry |
| `rawText` | original source text: bank CSV row, Apple Pay log line, receipt OCR text or dictation |
| `category`, `subcategory` | labels |
| `how` | how the label was chosen: `rule`, `learned`, `items` or `invented` |
| `userCategory` | `true` if you set the label by hand (never overwritten) |
| `sources` | every place this entry was seen: `csv`, `applepay`, `receipt`, `dictation` |
| `matched` | `true` when several sources were joined into this one entry |
| `importKeys` | keys used to skip duplicates on re-import |
| `bankDate` | statement date if it differs |
| `time` | time of day `HH:MM` if known (Apple Pay, or said aloud) |
| `items` | line items (below) |
| `createdAt` | when it was saved (ms since 1970) |
| `sample` | `true` for sample data |

### Item
`name`, `qty`, `total` (cents), `unitPrice` (cents), `category`, `subcategory`, `product` (e.g. "Milk"), `size` (`{qty, unit}` with unit `L` or `kg`), `perUnit` (cents per L or kg), `perUnitLabel`.

## CSV exports
- **transactions.csv**: `id, date, amount (dollars), merchant, category, subcategory, sources, item_count, description, raw_text`
- **items.csv**: `transaction_id, date, merchant, item, qty, total, unit_price, price_per_unit, per, category, subcategory, product, season` (Australian seasons)

## Importing
Fiscus imports its own backups (older "tally" and "kept" backups as well). Future versions will keep reading schema version 1.
