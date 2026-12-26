import type { ExchangeRate } from "./calculate";

/** Daily reference rates: how much of each currency one euro is. */
export interface CurrencyRates {
  /** Day of the rates, `YYYY-MM-DD`. */
  date: string;
  euro: Record<string, number>;
}

const RATE = /currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]/g;

/** Reads the feed. Anything that does not look like rates is refused. */
export function parseRates(xml: string): CurrencyRates | null {
  const date = /time=['"](\d{4}-\d{2}-\d{2})['"]/.exec(xml)?.[1];
  const euro: Record<string, number> = { EUR: 1 };
  for (const [, code, text] of xml.matchAll(RATE)) {
    const value = Number(text);
    if (Number.isFinite(value) && value > 0) euro[code] = value;
  }
  return date && Object.keys(euro).length > 5 ? { date, euro } : null;
}

/** Six digits are more than any bank uses, and short enough to read. */
export const exchangeRate =
  (rates: CurrencyRates | null): ExchangeRate =>
  (from, to) => {
    const a = rates?.euro[from];
    const b = rates?.euro[to];
    return a && b ? Number((b / a).toPrecision(6)) : null;
  };
