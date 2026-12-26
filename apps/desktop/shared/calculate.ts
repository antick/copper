/** Works out sums written in a note. It reads text and never runs it. */

import { bodyStart, fenceTracker } from "./markdown-code";

export interface Quantity {
  value: number;
  /** As typed, such as `km`, or a currency sign. */
  unit?: string;
  /** Unit below the line of a rate, such as `h` in `$25/h`. */
  per?: string;
  percent?: boolean;
  /** Shows a whole number in hex, octal or binary. */
  base?: 2 | 8 | 16;
  /** The exchange rate behind an answer. */
  rate?: UsedRate;
}

export interface UsedRate {
  from: string;
  to: string;
  value: number;
  /** The rate was written in the line. */
  stored: boolean;
}

type Dimension =
  | "length"
  | "mass"
  | "time"
  | "volume"
  | "data"
  | "temperature"
  | `currency:${string}`;

/** Size in the base unit of the dimension. */
const UNITS: Record<string, [Dimension, number]> = {
  mm: ["length", 0.001],
  cm: ["length", 0.01],
  m: ["length", 1],
  km: ["length", 1000],
  in: ["length", 0.0254],
  inch: ["length", 0.0254],
  inches: ["length", 0.0254],
  ft: ["length", 0.3048],
  feet: ["length", 0.3048],
  yd: ["length", 0.9144],
  mi: ["length", 1609.344],
  mile: ["length", 1609.344],
  miles: ["length", 1609.344],
  mg: ["mass", 0.001],
  g: ["mass", 1],
  kg: ["mass", 1000],
  oz: ["mass", 28.349523125],
  lb: ["mass", 453.59237],
  lbs: ["mass", 453.59237],
  ms: ["time", 0.001],
  s: ["time", 1],
  sec: ["time", 1],
  second: ["time", 1],
  seconds: ["time", 1],
  min: ["time", 60],
  minute: ["time", 60],
  minutes: ["time", 60],
  h: ["time", 3600],
  hr: ["time", 3600],
  hour: ["time", 3600],
  hours: ["time", 3600],
  day: ["time", 86400],
  days: ["time", 86400],
  week: ["time", 604800],
  weeks: ["time", 604800],
  ml: ["volume", 0.001],
  l: ["volume", 1],
  L: ["volume", 1],
  tsp: ["volume", 0.00492892159375],
  tbsp: ["volume", 0.01478676478125],
  cup: ["volume", 0.2365882365],
  cups: ["volume", 0.2365882365],
  gal: ["volume", 3.785411784],
  B: ["data", 1],
  KB: ["data", 1e3],
  MB: ["data", 1e6],
  GB: ["data", 1e9],
  TB: ["data", 1e12],
  KiB: ["data", 1024],
  MiB: ["data", 1024 ** 2],
  GiB: ["data", 1024 ** 3],
  TiB: ["data", 1024 ** 4],
  "°C": ["temperature", 1],
  "°F": ["temperature", 1],
  C: ["temperature", 1],
  F: ["temperature", 1],
  K: ["temperature", 1],
};
const CURRENCY = /[$€£¥₹]/;
const SIGNS: Record<string, string> = {
  $: "USD",
  "€": "EUR",
  "£": "GBP",
  "¥": "JPY",
  "₹": "INR",
};
const CODES =
  "AUD BRL CAD CHF CNY CZK DKK EUR GBP HKD HUF IDR ILS INR ISK JPY KRW MXN MYR NOK NZD PHP PLN RON SEK SGD THB TRY USD ZAR".split(
    " ",
  );
for (const code of CODES) UNITS[code] = [`currency:${code}`, 1];

/** Code of a currency, or undefined for any other unit. */
/** Whether a word is a unit, such as `h` or `USD`. */
export const isUnit = (word: string) => Object.hasOwn(UNITS, word);

export const currencyCode = (unit: string): string | undefined =>
  SIGNS[unit] ?? (CODES.includes(unit) ? unit : undefined);
const isMoney = (unit: string | undefined): boolean =>
  unit !== undefined && currencyCode(unit) !== undefined;

const SHORT: Record<string, number> = {
  k: 1e3,
  M: 1e6,
  thousand: 1e3,
  million: 1e6,
  billion: 1e9,
};
const BASES: Record<string, 2 | 8 | 16 | undefined> = {
  hex: 16,
  octal: 8,
  binary: 2,
  decimal: undefined,
};

const FUNCTIONS: Record<string, (...values: number[]) => number> = {
  sqrt: Math.sqrt,
  cbrt: Math.cbrt,
  abs: Math.abs,
  floor: Math.floor,
  ceil: Math.ceil,
  round: (value, digits = 0) => {
    const scale = 10 ** digits;
    return Math.round(value * scale) / scale;
  },
  ln: Math.log,
  log: Math.log10,
  exp: Math.exp,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  min: (...values) => Math.min(...values),
  max: (...values) => Math.max(...values),
  sum: (...values) => values.reduce((total, value) => total + value, 0),
  avg: (...values) =>
    values.reduce((total, value) => total + value, 0) / values.length,
};
/** These keep the unit of what they are given. */
const KEEPS_UNIT = new Set([
  "abs",
  "floor",
  "ceil",
  "round",
  "min",
  "max",
  "sum",
  "avg",
]);
const MANY = new Set(["min", "max", "sum", "avg"]);
const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  π: Math.PI,
  tau: Math.PI * 2,
  e: Math.E,
};

const dimension = (unit: string): Dimension =>
  Object.hasOwn(SIGNS, unit) ? `currency:${SIGNS[unit]}` : UNITS[unit][0];

class NotACalculation extends Error {}
const fail = (): never => {
  throw new NotACalculation();
};

function convert({ value, unit }: Quantity, to: string): number {
  if (!unit) return fail();
  if (unit === to) return value;
  if (dimension(unit) !== dimension(to)) return fail();
  // One currency can be written as a sign or as a code.
  if (isMoney(unit)) return value;
  if (dimension(unit) !== "temperature")
    return (value * UNITS[unit][1]) / UNITS[to][1];
  const from = unit.replace("°", "");
  const target = to.replace("°", "");
  const celsius =
    from === "F"
      ? ((value - 32) * 5) / 9
      : from === "K"
        ? value - 273.15
        : value;
  return target === "F"
    ? (celsius * 9) / 5 + 32
    : target === "K"
      ? celsius + 273.15
      : celsius;
}

/** Changes a plain amount or a rate to the units of another one. */
function convertTo(
  quantity: Quantity,
  { unit, per }: Pick<Quantity, "unit" | "per">,
): number {
  if (Boolean(quantity.per) !== Boolean(per)) return fail();
  const value =
    unit || quantity.unit ? convert(quantity, unit ?? fail()) : quantity.value;
  return per && quantity.per
    ? value / convert({ value: 1, unit: quantity.per }, per)
    : value;
}

interface Token {
  kind: "number" | "name" | "sign";
  text: string;
  value?: number;
}

const NUMBER = /^(?:\d{1,3}(?:,\d{3})+(?!\d)|\d+)?(?:\.\d+)?(?:[eE][+-]?\d+)?/;
const OTHER_BASE = /^0(?:x[\da-f]+|b[01]+|o[0-7]+)(?![\p{L}\p{N}_])/iu;
const SHORT_NUMBER =
  /^(?:([kM])|\s?(thousand|million|billion))(?![\p{L}\p{M}\p{N}_])/u;
const PLAIN_NUMBER = /^(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?/;
const NAME = /^(?:°[CF]|[\p{L}_][\p{L}\p{M}\p{N}_]*)/u;

/** Characters that continue a name. */
const NAME_PART = /[\p{L}\p{M}\p{N}_]/u;

/** Finds the longest of some names of several words. */
function longName(rest: string, names: readonly string[]) {
  let best = "";
  for (const name of names)
    if (
      name.length > best.length &&
      rest.startsWith(name) &&
      !NAME_PART.test(rest[name.length] ?? "")
    )
      best = name;
  return best;
}

function tokens(source: string, names: readonly string[] = []): Token[] {
  const list: Token[] = [];
  // In `max(1,200)` a comma parts two numbers.
  const calls: boolean[] = [];
  let at = 0;
  while (at < source.length) {
    const rest = source.slice(at);
    const space = /^\s+/.exec(rest)?.[0];
    if (space) {
      at += space.length;
      continue;
    }
    const long = names.length ? longName(rest, names) : "";
    if (long) {
      list.push({ kind: "name", text: long });
      at += long.length;
      continue;
    }
    const other = OTHER_BASE.exec(rest)?.[0];
    if (other) {
      list.push({ kind: "number", text: other, value: Number(other) });
      at += other.length;
      continue;
    }
    const number = (calls.at(-1) ? PLAIN_NUMBER : NUMBER).exec(rest)?.[0];
    if (number && /^[\d.]/.test(number)) {
      const short = SHORT_NUMBER.exec(rest.slice(number.length));
      const size = short ? SHORT[short[1] ?? short[2]] : 1;
      list.push({
        kind: "number",
        text: number,
        value: Number(number.replaceAll(",", "")) * size,
      });
      at += number.length + (short?.[0].length ?? 0);
      continue;
    }
    const name = NAME.exec(rest)?.[0];
    if (name) {
      list.push({ kind: "name", text: name });
      at += name.length;
      continue;
    }
    const sign = rest[0];
    if (sign === "(") {
      const before = list.at(-1);
      calls.push(
        before?.kind === "name" && Object.hasOwn(FUNCTIONS, before.text),
      );
    } else if (sign === ")") calls.pop();
    else if (!/[-+*/^%,$€£¥₹×÷−·@]/.test(sign)) return fail();
    list.push({
      kind: "sign",
      text: { "×": "*", "·": "*", "÷": "/", "−": "-" }[sign] ?? sign,
    });
    at += 1;
  }
  return list;
}

const MAX_LENGTH = 300;
type Lookup = (name: string) => Quantity | null;
/** How much of a currency one unit of another one is, or null. */
export type ExchangeRate = (from: string, to: string) => number | null;

interface Scope {
  lookup: Lookup;
  /** Names of several words. */
  names?: readonly string[];
  exchange?: ExchangeRate;
}

/** Whether an expression does something, unlike a lone number or name. */
interface Outcome extends Quantity {
  worked: boolean;
  grouped: boolean;
}

function evaluate(source: string, { lookup, names, exchange }: Scope): Outcome {
  const text = source.replaceAll("\\*", "*").trim();
  if (!text || text.length > MAX_LENGTH || /^\d{4}-\d{1,2}-\d{1,2}$/.test(text))
    return fail();
  const list = tokens(text, names);
  let at = 0;
  let worked = false;
  const peek = (offset = 0) => list[at + offset];
  const isSign = (sign: string, offset = 0) =>
    peek(offset)?.kind === "sign" && peek(offset)?.text === sign;
  const isWord = (words: readonly string[], offset = 0) =>
    peek(offset)?.kind === "name" && words.includes(peek(offset).text);
  const take = (sign: string) => {
    if (!isSign(sign)) return false;
    at += 1;
    return true;
  };

  /** A unit after a number. `in` is an inch only where "in cm" makes no sense. */
  function unitAt(): string | undefined {
    const token = peek();
    if (token?.kind !== "name" || !Object.hasOwn(UNITS, token.text)) return;
    if (token.text === "in") {
      const next = peek(1);
      if (
        next?.kind === "name" &&
        (Object.hasOwn(UNITS, next.text) || Object.hasOwn(BASES, next.text)) &&
        !isWord(["in", "to"], 1)
      )
        return;
    }
    at += 1;
    return token.text;
  }

  function primary(): Quantity {
    const token = peek();
    if (!token) return fail();
    at += 1;
    if (token.kind === "number") {
      const quantity: Quantity = { value: token.value ?? 0 };
      if (take("%")) return { ...quantity, percent: true };
      const unit = unitAt();
      if (unit) return { ...quantity, unit };
      const currency = peek();
      if (currency?.kind === "sign" && CURRENCY.test(currency.text)) {
        at += 1;
        return { ...quantity, unit: currency.text };
      }
      return quantity;
    }
    if (token.text === "(") {
      const inner = sum();
      if (!take(")")) return fail();
      return inner;
    }
    if (token.kind === "sign") {
      const amount = peek();
      if (!CURRENCY.test(token.text) || amount?.kind !== "number")
        return fail();
      at += 1;
      return { value: amount.value ?? 0, unit: token.text };
    }
    if (isSign("(") && Object.hasOwn(FUNCTIONS, token.text)) {
      at += 1;
      const values = [sum()];
      while (take(",")) values.push(sum());
      if (!take(")")) return fail();
      return call(token.text, values);
    }
    const named = lookup(token.text);
    if (named) {
      // How another line is shown is not part of its amount.
      const { base: _, rate: __, ...quantity } = named;
      return quantity;
    }
    if (Object.hasOwn(CONSTANTS, token.text))
      return { value: CONSTANTS[token.text] };
    return fail();
  }

  function call(name: string, values: Quantity[]): Quantity {
    worked = true;
    const [first] = values;
    if (values.some((value) => value.percent)) return fail();
    const { unit, per } = first;
    if ((unit || per) && !KEEPS_UNIT.has(name)) return fail();
    if (!MANY.has(name) && values.length > (name === "round" ? 2 : 1))
      return fail();
    const numbers = values.map((value, index) =>
      name === "round" && index ? value.value : convertTo(value, first),
    );
    return { value: FUNCTIONS[name](...numbers), unit, per };
  }

  function power(): Quantity {
    const base = primary();
    if (!take("^")) return base;
    worked = true;
    const exponent = signed();
    for (const { unit, per, percent } of [base, exponent])
      if (unit || per || percent) return fail();
    return { value: base.value ** exponent.value };
  }

  function signed(): Quantity {
    if (take("-")) {
      const { value, ...rest } = signed();
      return { ...rest, value: -value };
    }
    if (take("+")) return signed();
    const amount = power();
    const per = amount.per || amount.percent ? undefined : perAt();
    return per ? { ...amount, per } : amount;
  }

  /** The unit after the `/` of a rate: `$25/h` or `3 per day`. */
  function perAt(): string | undefined {
    const word = isWord(["per"]);
    const token = peek(1);
    if (!word && !isSign("/")) return;
    if (token?.kind !== "name" || !Object.hasOwn(UNITS, token.text)) return;
    // `100 / h` divides by h when the note names one.
    if (!word && (lookup(token.text) || isSign("(", 2))) return;
    if (dimension(token.text) === "temperature") return;
    at += 2;
    return token.text;
  }

  function times(left: Quantity, right: Quantity, a: number, b: number) {
    for (const [rate, amount] of [
      [left, right],
      [right, left],
    ]) {
      if (!rate.per || !amount.unit || amount.per) continue;
      // `$25/h * 90 min` counts the minutes in hours.
      return {
        value: rate.value * convert(amount, rate.per),
        ...(rate.unit ? { unit: rate.unit } : {}),
      };
    }
    if ((left.unit || left.per) && (right.unit || right.per)) return fail();
    const { unit, per } = left.unit || left.per ? left : right;
    return { value: a * b, unit, per };
  }

  function dividedBy(left: Quantity, right: Quantity, a: number, b: number) {
    if (!right.unit && !right.per)
      return { value: a / b, unit: left.unit, per: left.per };
    if (right.per) {
      if (left.per) return { value: a / convertTo(right, left) };
      // `100 km / (50 km/h)` leaves the hours.
      if (!right.unit || !left.unit) return fail();
      return { value: a / convert(right, left.unit), unit: right.per };
    }
    if (left.per || !left.unit || !right.unit) return fail();
    // A length over a length is a plain number, and over a time it is a rate.
    return dimension(left.unit) === dimension(right.unit)
      ? { value: a / convert(right, left.unit) }
      : { value: a / b, unit: left.unit, per: right.unit };
  }

  function product(): Quantity {
    let left = signed();
    for (;;) {
      if (left.percent && isWord(["off", "on"])) {
        const sign = isWord(["off"]) ? -1 : 1;
        at += 1;
        worked = true;
        const amount = signed();
        if (amount.percent) return fail();
        left = {
          ...amount,
          value: amount.value * (1 + (sign * left.value) / 100),
        };
        continue;
      }
      const of = left.percent && isWord(["of"]);
      if (of) at += 1;
      const divide = !of && isSign("/");
      if (!of && !divide && !isSign("*")) return left;
      if (!of) at += 1;
      worked = true;
      const right = signed();
      const a = left.percent ? left.value / 100 : left.value;
      const b = right.percent ? right.value / 100 : right.value;
      for (const { unit } of [left, right])
        if (unit && dimension(unit) === "temperature") return fail();
      left = divide ? dividedBy(left, right, a, b) : times(left, right, a, b);
    }
  }

  function sum(): Quantity {
    let left = product();
    for (;;) {
      const minus = isSign("-");
      if (!minus && !isSign("+")) return left;
      at += 1;
      worked = true;
      const right = product();
      const sign = minus ? -1 : 1;
      if (right.percent && !left.percent) {
        // `200 + 10%` adds a tenth of 200.
        left = {
          ...left,
          value: left.value * (1 + (sign * right.value) / 100),
        };
        continue;
      }
      if (Boolean(left.percent) !== Boolean(right.percent)) return fail();
      if (left.unit && dimension(left.unit) === "temperature") return fail();
      if (left.per || right.per)
        left = {
          ...left,
          value: left.value + sign * convertTo(right, left),
        };
      else if (left.unit && right.unit)
        left = {
          ...left,
          value: left.value + sign * convert(right, left.unit),
        };
      else if (left.unit || right.unit) {
        // Only money is often written without its sign: `$100 + 20`.
        const unit = (left.unit ?? right.unit) as string;
        if (!isMoney(unit)) return fail();
        left = { value: left.value + sign * right.value, unit };
      } else left = { ...left, value: left.value + sign * right.value };
    }
  }

  /** `USD`, `€` or `m/s` after `in`. */
  function targetAt(): Pick<Quantity, "unit" | "per"> | undefined {
    const token = peek();
    const known =
      token &&
      (token.kind === "sign"
        ? CURRENCY.test(token.text)
        : Object.hasOwn(UNITS, token.text));
    if (!known) return;
    at += 1;
    const bare = peek(1);
    if (
      (isSign("/") || isWord(["per"])) &&
      bare?.kind === "name" &&
      Object.hasOwn(UNITS, bare.text)
    ) {
      at += 2;
      return { unit: token.text, per: bare.text };
    }
    return { unit: token.text };
  }

  function exchanged(amount: Quantity, to: string): Quantity {
    const from = currencyCode(amount.unit ?? "");
    const target = currencyCode(to);
    if (!from || !target || amount.per) return fail();
    let value: number | null = null;
    let stored = false;
    if (take("@")) {
      const token = peek();
      at += 1;
      if (token?.kind !== "number") return fail();
      value = token.value ?? 0;
      stored = true;
    } else value = exchange?.(from, target) ?? null;
    if (!value) return fail();
    return {
      value: amount.value * value,
      unit: to,
      rate: { from, to: target, value, stored },
    };
  }

  let result = sum();
  if (isWord(["as"]) && isSign("%", isWord(["a"], 1) ? 2 : 1)) {
    at += isWord(["a"], 1) ? 3 : 2;
    if (!isWord(["of"])) return fail();
    at += 1;
    const whole = sum();
    if (result.percent || whole.percent) return fail();
    worked = true;
    result = {
      value: (convertTo(result, whole) / whole.value) * 100,
      percent: true,
    };
  } else if (isWord(["in", "to", "as"])) {
    at += 1;
    const name = peek()?.text ?? "";
    const target = targetAt();
    worked = true;
    if (target?.unit) {
      const from = currencyCode(result.unit ?? "");
      const money = currencyCode(target.unit);
      result =
        !target.per && from && money && from !== money
          ? exchanged(result, target.unit)
          : { value: convertTo(result, target), ...target };
    } else if (Object.hasOwn(BASES, name)) {
      at += 1;
      const { unit, per, percent, value } = result;
      if (unit || per || percent || !Number.isSafeInteger(value)) return fail();
      result = { value, base: BASES[name] };
    } else return fail();
  }
  if (at < list.length || !Number.isFinite(result.value)) return fail();
  return { ...result, worked, grouped: /\d,\d{3}/.test(text) };
}

/** Writes an answer. Rounding hides the noise of binary fractions. */
export function formatQuantity(
  { value, unit, per, percent, base }: Quantity,
  grouped = false,
): string {
  if (base) {
    const digits = Math.abs(value).toString(base).toUpperCase();
    return `${value < 0 ? "-" : ""}${{ 2: "0b", 8: "0o", 16: "0x" }[base]}${digits}`;
  }
  const money = isMoney(unit);
  let number = Number(value.toPrecision(12));
  if (money) number = Math.round(number * 100) / 100;
  if (Object.is(number, -0)) number = 0;
  let text = String(Math.abs(number));
  if (money && !Number.isInteger(number) && !text.includes("e"))
    text = Math.abs(number).toFixed(2);
  if (grouped && !text.includes("e")) {
    const [whole, fraction] = text.split(".");
    text = whole.replace(/\B(?=(\d{3})+$)/g, ",");
    if (fraction) text += `.${fraction}`;
  }
  const sign = number < 0 ? "-" : "";
  const below = per ? `/${per}` : "";
  if (money && unit && Object.hasOwn(SIGNS, unit))
    return `${sign}${unit}${text}${below}`;
  return `${sign}${text}${percent ? "%" : unit ? ` ${unit}${below}` : below}`;
}

export interface Calculation {
  /** Zero-based line. */
  line: number;
  /** Columns of the text after `=`, without the spaces around it. */
  from: number;
  to: number;
  /** What the note says now. Empty when no answer is there. */
  written: string;
  answer: string;
}

const PREFIX =
  /^\s*(?:>\s?)*\s*(?:#{1,6}\s+)?(?:(?:[-*+]|\d{1,9}[.)])\s+)?(?:\[[ xX]\]\s+)?/;
const ASSIGNMENT =
  /^([\p{L}_][\p{L}\p{M}\p{N}_]*(?:[ \t]+[\p{L}\p{N}_][\p{L}\p{M}\p{N}_]*)*)\s*=(?!=)\s*(.+)$/u;
/** Words that make several words a sum: `distance in mi = 3.1 mi`. */
const NOT_IN_NAMES = /(?:^|\s)(?:in|to|as|of|on|off|per)(?=\s|$)/;

/** Splits `Hourly rate = $25`. */
function assignment(text: string) {
  const match = ASSIGNMENT.exec(text);
  if (!match || (/\s/.test(match[1]) && NOT_IN_NAMES.test(match[1])))
    return null;
  return { name: match[1].replace(/\s+/g, " "), value: match[2] };
}

interface Line {
  /** Text before the last `=`, when the line may be a calculation. */
  expression?: string;
  name?: string;
  /** What the name stands for. */
  value?: string;
  from: number;
  to: number;
  written: string;
}

function readLine(text: string): Line | null {
  if (text.length > MAX_LENGTH || !text.includes("=")) return null;
  const start = PREFIX.exec(text)?.[0].length ?? 0;
  const body = text.slice(start).trimEnd();
  const named = assignment(body);
  // `Rent = 100 * 2 = 200` names a sum and shows its answer.
  const rest = named ? named.value : body;
  const equals = rest.lastIndexOf("=");
  if (equals < 0) {
    return named ? { ...named, from: 0, to: 0, written: "" } : null;
  }
  const expression = rest.slice(0, equals).trim();
  if (!expression || expression.includes("=")) return null;
  const written = rest.slice(equals + 1).trim();
  const to = start + body.length;
  return {
    // A label can come first: `Rent: 100 * 2 =`.
    expression: expression.slice(expression.lastIndexOf(": ") + 1).trim(),
    ...(named ? { name: named.name, value: expression } : {}),
    from: to - written.length,
    to,
    written,
  };
}

interface NamedPlace {
  line: number;
  value: string;
}

/**
 * Values of names. A name means the closest line above that sets it, or else
 * the first one below.
 */
function nameValues(
  names: ReadonlyMap<string, readonly NamedPlace[]>,
  scopeAt: (line: number, lookup: Lookup) => Scope,
) {
  const known = new Map<string, Quantity | null>();
  const open = new Set<string>();
  const lookupFrom =
    (from: number): Lookup =>
    (name) => {
      const places = names.get(name);
      if (!places) return null;
      const place =
        places.filter(({ line }) => line < from).at(-1) ??
        places.find(({ line }) => line > from);
      if (!place) return null;
      const key = `${name}\n${place.line}`;
      const before = known.get(key);
      if (before !== undefined) return before;
      // Names that need each other, or very long chains, have no value.
      if (open.has(key) || open.size > 100) return fail();
      open.add(key);
      let value: Quantity | null = null;
      try {
        const {
          worked: _,
          grouped: __,
          ...quantity
        } = evaluate(place.value, scopeAt(place.line, lookupFrom(place.line)));
        value = quantity;
      } catch (error) {
        if (!(error instanceof NotACalculation)) throw error;
      } finally {
        open.delete(key);
      }
      known.set(key, value);
      return value;
    };
  return lookupFrom;
}

function addName(
  names: Map<string, NamedPlace[]>,
  name: string,
  place: NamedPlace,
) {
  const places = names.get(name);
  if (places) places.push(place);
  else names.set(name, [place]);
}

const longNames = (names: ReadonlyMap<string, unknown>) =>
  [...names.keys()].filter((name) => name.includes(" "));

function readNote(lines: readonly string[]): Map<number, Line> {
  const inFence = fenceTracker();
  const parsed = new Map<number, Line>();
  const start = bodyStart(lines);
  lines.forEach((text, line) => {
    if (line < start || inFence(text)) return;
    const read = readLine(text);
    if (read) parsed.set(line, read);
  });
  return parsed;
}

function noteNames(parsed: ReadonlyMap<number, Line>) {
  const names = new Map<string, NamedPlace[]>();
  for (const [line, { name, value }] of parsed)
    if (name && value) addName(names, name, { line, value });
  return names;
}

/** Finds the sums in a note. Properties and fenced code are left out. */
export function findCalculations(lines: readonly string[]): Calculation[] {
  const parsed = readNote(lines);
  if (![...parsed.values()].some(({ expression }) => expression)) return [];
  const names = noteNames(parsed);
  const long = longNames(names);
  const scopeAt = (_line: number, lookup: Lookup): Scope => ({
    lookup,
    names: long,
  });
  const lookupFrom = nameValues(names, scopeAt);
  const found: Calculation[] = [];
  for (const [line, { expression, from, to, written }] of parsed) {
    if (!expression) continue;
    try {
      const { worked, grouped, ...quantity } = evaluate(
        expression,
        scopeAt(line, lookupFrom(line)),
      );
      if (worked)
        found.push({
          line,
          from,
          to,
          written,
          answer: formatQuantity(quantity, grouped),
        });
    } catch (error) {
      if (!(error instanceof NotACalculation)) throw error;
    }
  }
  return found;
}

export interface CalcLine {
  /** Zero-based line of the note. */
  line: number;
  kind: "blank" | "heading" | "comment" | "question" | "amount";
  text: string;
  answer?: string;
  /** Works on the lines above, such as `total`. */
  total?: boolean;
  /** The rate behind the answer. */
  rate?: UsedRate;
  /** What a line asks, after `?`. */
  question?: string;
  /** Column where the formula ends, before a comment. */
  end: number;
}

export interface CalcBlock {
  /** Zero-based line after the opening fence. */
  start: number;
  lines: CalcLine[];
  /** What `total` would say at the end. */
  total?: string;
  /** Names that can be used in the block, with their values. */
  names: { name: string; value: string }[];
}

const FENCE = /^\s*(`{3,}|~{3,})([^`]*)$/;
const TOTALS: Record<string, "sum" | "average"> = {
  sum: "sum",
  total: "sum",
  average: "average",
  avg: "average",
};

/** Lines of the note between the fences of its `calc` blocks. */
export function findCalcBlocks(
  lines: readonly string[],
): { start: number; end: number }[] {
  const blocks: { start: number; end: number }[] = [];
  let open = "";
  let start: number | undefined;
  lines.forEach((text, line) => {
    const [, marker = "", rest = ""] = FENCE.exec(text) ?? [];
    if (!marker) return;
    if (!open) {
      open = marker;
      start = rest.trim().toLowerCase() === "calc" ? line + 1 : undefined;
    } else if (marker.startsWith(open) && !rest.trim()) {
      if (start !== undefined) blocks.push({ start, end: line });
      open = "";
      start = undefined;
    }
  });
  if (start !== undefined) blocks.push({ start, end: lines.length });
  return blocks;
}

function readCalcLine(line: number, text: string) {
  const comment = /(?:^|\s)\/\/.*$/.exec(text);
  const end = (comment ? text.slice(0, comment.index) : text).trimEnd().length;
  const body = text.slice(0, end).trim();
  const base = { line, text, end };
  if (!body) return { ...base, kind: comment ? "comment" : "blank" } as const;
  if (body.startsWith("#")) return { ...base, kind: "heading" } as const;
  if (body.startsWith("?")) {
    const equals = body.lastIndexOf(" = ");
    return {
      ...base,
      kind: "question",
      question: body.slice(1, equals < 0 ? undefined : equals).trim(),
      ...(equals < 0 ? {} : { expression: body.slice(equals + 3).trim() }),
    } as const;
  }
  const named = assignment(body.replace(/\s*=\s*$/, ""));
  const value = named ? named.value : body.replace(/\s*=\s*$/, "");
  return {
    ...base,
    kind: "amount",
    ...(named ? { name: named.name } : {}),
    // A label can come first: `Hotel: $140 * 3`.
    expression: value.slice(value.lastIndexOf(": ") + 1).trim(),
  } as const;
}

/** Adds amounts that can be added. Percentages are not among them. */
function addUp(amounts: readonly Quantity[], how: "sum" | "average"): Quantity {
  const counted = amounts.filter(({ percent }) => !percent);
  const [first] = counted;
  if (!first || (first.unit && dimension(first.unit) === "temperature"))
    return fail();
  const value = counted.reduce(
    (total, amount) => total + convertTo(amount, first),
    0,
  );
  return {
    value: how === "sum" ? value : value / counted.length,
    unit: first.unit,
    per: first.per,
  };
}

/** Works out every line of the `calc` blocks in a note. */
export function calculateBlocks(
  lines: readonly string[],
  exchange?: ExchangeRate,
): CalcBlock[] {
  const places = findCalcBlocks(lines);
  if (!places.length) return [];
  const names = noteNames(readNote(lines));
  const read = places.map(({ start, end }) => ({
    start,
    lines: lines
      .slice(start, end)
      .map((text, index) => readCalcLine(start + index, text)),
  }));
  for (const block of read)
    for (const item of block.lines)
      if (item.kind === "amount" && item.name)
        addName(names, item.name, { line: item.line, value: item.expression });
  for (const list of names.values()) list.sort((a, b) => a.line - b.line);
  const long = longNames(names);
  /** Amounts above a line, up to a blank line or a heading. */
  const above = new Map<number, readonly Quantity[]>();
  const scopeAt = (line: number, lookup: Lookup): Scope => ({
    names: long,
    exchange,
    lookup: (name) => {
      const value = lookup(name);
      const total = TOTALS[name.toLowerCase()];
      if (value || !total || !above.has(line)) return value;
      return addUp(above.get(line) ?? [], total);
    },
  });
  const lookupFrom = nameValues(names, scopeAt);

  return read.map((block): CalcBlock => {
    let amounts: Quantity[] = [];
    // Empty lines at the end do not hide the total.
    let counted = amounts;
    let ended = false;
    const results = block.lines.map((item): CalcLine => {
      const { line, kind, text, end } = item;
      const result: CalcLine = { line, kind, text, end };
      if (kind === "blank" || kind === "heading") amounts = [];
      if (kind === "heading") counted = amounts;
      if (kind === "amount" && !amounts.length) counted = amounts;
      if (kind !== "comment" && kind !== "blank") ended = false;
      if (item.kind === "question") result.question = item.question;
      const expression =
        "expression" in item ? (item.expression as string) : "";
      if (!expression) return result;
      above.set(line, amounts);
      try {
        const bare = TOTALS[expression.toLowerCase()];
        const {
          worked: _,
          grouped,
          ...quantity
        } = bare
          ? { ...addUp(amounts, bare), worked: true, grouped: false }
          : evaluate(expression, scopeAt(line, lookupFrom(line)));
        result.answer = formatQuantity(
          quantity,
          grouped || Math.abs(quantity.value) >= 10_000,
        );
        if (quantity.rate) result.rate = quantity.rate;
        // `total + 10%` is a total too, or it would count twice.
        result.total =
          Boolean(bare) ||
          (expression.match(/[\p{L}_]+/gu) ?? []).some(
            (word) =>
              Object.hasOwn(TOTALS, word.toLowerCase()) &&
              !names.has(word) &&
              !new RegExp(`${word}\\s*\\(`).test(expression),
          );
        if (result.total) ended = true;
        else {
          amounts = [...amounts, quantity];
          counted = amounts;
        }
      } catch (error) {
        if (!(error instanceof NotACalculation)) throw error;
      }
      return result;
    });
    let total: string | undefined;
    if (!ended && counted.length > 1)
      try {
        const sum = addUp(counted, "sum");
        total = formatQuantity(sum, Math.abs(sum.value) >= 10_000);
      } catch (error) {
        if (!(error instanceof NotACalculation)) throw error;
      }
    const last = block.start + block.lines.length;
    const shown: CalcBlock["names"] = [];
    for (const name of names.keys())
      try {
        const value = lookupFrom(last)(name);
        if (value) shown.push({ name, value: formatQuantity(value) });
      } catch (error) {
        if (!(error instanceof NotACalculation)) throw error;
      }
    return {
      start: block.start,
      lines: results,
      ...(total ? { total } : {}),
      names: shown,
    };
  });
}

/** The lines of a block with their answers, to paste elsewhere. */
export function withAnswers({ lines, total }: CalcBlock): string {
  const rows = lines.map(({ text, answer, end }) => {
    const written = text.trimEnd();
    if (answer === undefined) return written;
    const formula = text.slice(0, end).replace(/\s*=\s*$/, "");
    // `Rent = $900` already says it.
    return formula.endsWith(answer)
      ? written
      : `${formula} = ${answer}${text.slice(end).trimEnd()}`;
  });
  return [...rows, ...(total ? [`Total = ${total}`] : [])].join("\n");
}

/** Whether a reply is a formula that works on a line of the note. */
export function isFormula(
  lines: readonly string[],
  line: number,
  formula: string,
): boolean {
  if (/[\n=?#]|\/\//.test(formula)) return false;
  const next = [...lines];
  next[line] = `? x = ${formula}`;
  return calculateBlocks(next).some((block) =>
    block.lines.some((item) => item.line === line && item.answer !== undefined),
  );
}
