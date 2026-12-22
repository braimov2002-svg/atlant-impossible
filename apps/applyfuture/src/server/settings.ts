import { DEFAULT_RULES, type Rates } from '../shared/rounds';
import { CURRENCIES, type Currency } from '../shared/names';
import type { Settings } from '../shared/types';
import { all, parse, run } from './db';

/** The Central Bank's rates of 23 December 2026, used until the daily job has fetched newer ones (src/server/daily.ts). Units per dollar. */
const START_RATES: Rates = {
  USD: 1, EUR: 0.934667, KRW: 1338.3, GBP: 0.781616, JPY: 161.614, CNY: 6.70532, SGD: 1.3006, MYR: 4.1755, TRY: 51.4641, AED: 3.6731,
  CHF: 0.8647, SEK: 10.5089, PLN: 4.1441, CZK: 22.8298, HUF: 342.266, CAD: 1.4357, AUD: 1.53799, NZD: 1.85839, UZS: 12058, RUB: 82.5441,
  KZT: 463.592, AFN: 67.2882, AMD: 357.487, ARS: 1627.27, AZN: 1.7, BDT: 125.148, BHD: 0.377, BND: 1.3006, BRL: 5.65139, BYN: 3.0176,
  CUP: 23.9999, DKK: 6.98648, DZD: 140.112, EGP: 53.8281, GEL: 2.583, HKD: 7.83371, IDR: 18437.4, ILS: 3.3339, INR: 92.797, IQD: 1516.73,
  IRR: 2009670, ISK: 127.114, JOD: 0.709, KGS: 87.4785, KHR: 4073.66, KWD: 0.3101, LAK: 22751, LBP: 92754.2, LYD: 6.5494, MAD: 10.3447,
  MDL: 18.77, MMK: 2100.7, MNT: 3621.03, MXN: 19.9885, NOK: 9.91371, OMR: 0.385, PHP: 64.1829, PKR: 276.054, QAR: 3.6443, RON: 4.9996,
  RSD: 110.109, SAR: 3.7509, SDG: 600.201, SYP: 122.02, THB: 34.0651, TJS: 9.27499, TMT: 3.5, TND: 3.1045, UAH: 45.1342, UYU: 41.5393,
  VES: 947.214, VND: 26099.7, YER: 236.339, ZAR: 17.8002,
};

export const DEFAULTS: Settings = {
  org: { name: 'ApplyFuture', phone: '', telegram: '', email: '', address: '', hours: null },
  rules: DEFAULT_RULES,
  rates: START_RATES,
  rates_on: '2026-12-23',
  rates_auto: true,
};

export async function getSettings(db: D1Database): Promise<Settings> {
  const rows = await all<{ key: string; value: string }>(db, `SELECT key, value FROM settings WHERE key IN ('org', 'rules', 'rates', 'rates_on', 'rates_auto')`);
  const by = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  const org: Settings['org'] = { ...DEFAULTS.org, ...parse(by.org, {}) };
  return {
    // They were one text until 22 December 2026.
    org: typeof org.hours === 'string' ? { ...org, hours: null } : org,
    rules: { ...DEFAULTS.rules, ...parse(by.rules, {}) },
    rates: { ...DEFAULTS.rates, ...parse(by.rates, {}) },
    rates_on: parse(by.rates_on, DEFAULTS.rates_on),
    rates_auto: parse(by.rates_auto, DEFAULTS.rates_auto),
  };
}

export const putSetting = (db: D1Database, key: string, value: unknown) =>
  run(
    db,
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
    key, JSON.stringify(value),
  );

/** Only known currencies with sensible numbers. */
export function cleanRates(v: unknown): Rates {
  const r = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const out: Rates = {};
  for (const c of CURRENCIES) {
    const v = r[c];
    const n = typeof v === 'number' || typeof v === 'string' ? Number(v) : NaN;
    if (n > 0 && n < 1e7) out[c as Currency] = n;
  }
  out.USD = 1;
  return out;
}
