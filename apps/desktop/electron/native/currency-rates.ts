import fs from "node:fs";
import path from "node:path";
import { type CurrencyRates, parseRates } from "../../shared/currency-rates";
import { atomicWrite } from "./atomic-write";
import { download } from "./web-fetch";

const FEED = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";
const EVERY_MS = 12 * 60 * 60 * 1000;
/** Without a connection it is worth asking again soon. */
const RETRY_MS = 10 * 60 * 1000;

interface Saved {
  /** When Copper last asked, also when that failed. */
  asked: number;
  failed?: boolean;
  rates: CurrencyRates | null;
}

function load(file: string): Saved {
  try {
    const saved = JSON.parse(fs.readFileSync(file, "utf8")) as Saved;
    return typeof saved.asked === "number"
      ? {
          asked: saved.asked,
          failed: saved.failed === true,
          rates: saved.rates ?? null,
        }
      : { asked: 0, rates: null };
  } catch {
    return { asked: 0, rates: null };
  }
}

async function fetchFeed() {
  const { bytes } = await download(FEED, {
    accept: "text/xml,application/xml",
    types: /xml/i,
    maxBytes: 256 * 1024,
    wrongType: "The rates are not readable",
    tooLarge: "The rates are too large",
  });
  return bytes.toString("utf8");
}

let asking: Promise<CurrencyRates | null> | undefined;

/**
 * Daily rates of the European Central Bank. They are downloaded at most twice
 * a day. Without a connection the last ones stay, with their date, and the
 * next try comes sooner.
 */
export function currencyRates(
  dataDir: string,
  now = Date.now(),
  read: () => Promise<string> = fetchFeed,
): Promise<CurrencyRates | null> {
  const file = path.join(dataDir, "currency-rates.json");
  const saved = load(file);
  const wait = saved.failed ? RETRY_MS : EVERY_MS;
  if (now - saved.asked < wait && now >= saved.asked)
    return Promise.resolve(saved.rates);
  asking ??= read()
    .then(parseRates, () => null)
    .then((rates) => {
      const next = rates ?? saved.rates;
      atomicWrite(
        file,
        JSON.stringify({
          asked: now,
          failed: !rates,
          rates: next,
        } satisfies Saved),
      );
      return next;
    })
    .finally(() => {
      asking = undefined;
    });
  return asking;
}
