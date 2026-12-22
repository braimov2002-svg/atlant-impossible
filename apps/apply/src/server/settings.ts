import { DEFAULT_RULES, type Rates } from '../shared/match';
import { CURRENCIES, type Currency } from '../shared/names';
import type { Settings } from '../shared/types';
import { all, parse, run } from './db';

/** The Central Bank's rates of 22 December 2026, used until the daily job has fetched newer ones (src/server/daily.ts). Units per dollar. */
const START_RATES: Rates = {
  USD: 1, EUR: 0.934056, KRW: 1332.36, GBP: 0.781922, PLN: 4.1346, HUF: 341.765, CZK: 22.8672, CAD: 1.442, UZS: 12071.1,
  SEK: 10.5077, CHF: 0.8665, TRY: 51.4432, JPY: 161.53, CNY: 6.7044, MYR: 4.18701,
};

export const DEFAULTS: Settings = {
  org: { name: 'Atlant Apply', phone: '', telegram: '', email: '', address: '', hours: null },
  rules: DEFAULT_RULES,
  rates: START_RATES,
  rates_on: '2026-12-22',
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
