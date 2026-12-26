import { copper } from "@/lib/copper";
import {
  type CurrencyRates,
  exchangeRate,
} from "../../../shared/currency-rates";

let rates: CurrencyRates | null = null;
let exchange = exchangeRate(null);
const listeners = new Set<() => void>();

export const currentRates = () => rates;
/** The rates that Copper has now. Without any, conversions have no answer. */
export const currentExchange = () => exchange;

export function onRatesChange(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function use(next: CurrencyRates | null) {
  if (next?.date === rates?.date) return;
  rates = next;
  exchange = exchangeRate(next);
  for (const listener of listeners) listener();
}

/** Follows the setting. Nothing is downloaded while it is off. */
export async function loadRates(on: boolean) {
  use(on ? await copper.system.currencyRates() : null);
}
