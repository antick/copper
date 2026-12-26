import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { exchangeRate, parseRates } from "../../shared/currency-rates";
import { currencyRates } from "./currency-rates";

const feed = (dollar: number, date = "2026-12-24") =>
  `<gesmes><Cube><Cube time='${date}'><Cube currency='USD' rate='${dollar}'/>${[
    "JPY",
    "GBP",
    "INR",
    "CHF",
    "SEK",
  ]
    .map((code) => `<Cube currency='${code}' rate='2'/>`)
    .join("")}</Cube></Cube></gesmes>`;

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-rates-"));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

it("reads rates and refuses other pages", () => {
  const rates = parseRates(feed(1.1));
  expect(rates).toMatchObject({ date: "2026-12-24", euro: { USD: 1.1 } });
  expect(exchangeRate(rates)("USD", "GBP")).toBe(1.81818);
  expect(exchangeRate(rates)("USD", "XYZ")).toBeNull();
  expect(exchangeRate(null)("USD", "GBP")).toBeNull();
  expect(parseRates("<html>Sign in</html>")).toBeNull();
});

it("downloads at most twice a day and keeps rates without a connection", async () => {
  const read = vi.fn(async () => feed(1.1));
  const start = Date.now();
  const hour = 3_600_000;
  await Promise.all([
    currencyRates(dir, start, read),
    currencyRates(dir, start, read),
  ]);
  expect((await currencyRates(dir, start + 5 * hour, read))?.euro.USD).toBe(
    1.1,
  );
  expect(read).toHaveBeenCalledTimes(1);
  read.mockRejectedValue(new Error("offline"));
  expect((await currencyRates(dir, start + 13 * hour, read))?.euro.USD).toBe(
    1.1,
  );
  // A failed download is not repeated for every line, but soon after.
  await currencyRates(dir, start + 13 * hour + hour / 12, read);
  expect(read).toHaveBeenCalledTimes(2);
  read.mockResolvedValue(feed(1.2));
  const later = start + 13 * hour + hour / 4;
  expect((await currencyRates(dir, later, read))?.euro.USD).toBe(1.2);
  await currencyRates(dir, later + hour, read);
  expect(read).toHaveBeenCalledTimes(3);
});
