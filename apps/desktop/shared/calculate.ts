/** Works out sums written in a note. It reads text and never runs it. */

import { fenceTracker } from "./markdown-code";

export interface Quantity {
  value: number;
  /** As typed, such as `km`, or a currency sign. */
  unit?: string;
  percent?: boolean;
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
  CURRENCY.test(unit) ? `currency:${unit}` : UNITS[unit][0];

class NotACalculation extends Error {}
const fail = (): never => {
  throw new NotACalculation();
};

function convert({ value, unit }: Quantity, to: string): number {
  if (!unit) return fail();
  if (unit === to) return value;
  if (dimension(unit) !== dimension(to)) return fail();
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

interface Token {
  kind: "number" | "name" | "sign";
  text: string;
  value?: number;
}

const NUMBER = /^(?:\d{1,3}(?:,\d{3})+(?!\d)|\d+)?(?:\.\d+)?(?:[eE][+-]?\d+)?/;
const PLAIN_NUMBER = /^(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?/;
const NAME = /^(?:°[CF]|[\p{L}_][\p{L}\p{M}\p{N}_]*)/u;

function tokens(source: string): Token[] {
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
    const number = (calls.at(-1) ? PLAIN_NUMBER : NUMBER).exec(rest)?.[0];
    if (number && /^[\d.]/.test(number)) {
      list.push({
        kind: "number",
        text: number,
        value: Number(number.replaceAll(",", "")),
      });
      at += number.length;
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
    else if (!/[-+*/^%,$€£¥₹×÷−·]/.test(sign)) return fail();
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

/** Whether an expression does something, unlike a lone number or name. */
interface Outcome extends Quantity {
  worked: boolean;
  grouped: boolean;
}

function evaluate(source: string, lookup: Lookup): Outcome {
  const text = source.replaceAll("\\*", "*").trim();
  if (!text || text.length > MAX_LENGTH || /^\d{4}-\d{1,2}-\d{1,2}$/.test(text))
    return fail();
  const list = tokens(text);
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
        Object.hasOwn(UNITS, next.text) &&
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
    if (named) return named;
    if (Object.hasOwn(CONSTANTS, token.text))
      return { value: CONSTANTS[token.text] };
    return fail();
  }

  function call(name: string, values: Quantity[]): Quantity {
    worked = true;
    const [first] = values;
    if (values.some((value) => value.percent)) return fail();
    const { unit } = first;
    if (unit && !KEEPS_UNIT.has(name)) return fail();
    if (!MANY.has(name) && values.length > (name === "round" ? 2 : 1))
      return fail();
    const numbers = values.map((value, index) =>
      name === "round" && index
        ? value.value
        : unit
          ? convert(value, unit)
          : value.unit
            ? fail()
            : value.value,
    );
    return { value: FUNCTIONS[name](...numbers), unit };
  }

  function power(): Quantity {
    const base = primary();
    if (!take("^")) return base;
    worked = true;
    const exponent = signed();
    if (base.unit || exponent.unit || base.percent || exponent.percent)
      return fail();
    return { value: base.value ** exponent.value };
  }

  function signed(): Quantity {
    if (take("-")) {
      const { value, ...rest } = signed();
      return { ...rest, value: -value };
    }
    if (take("+")) return signed();
    return power();
  }

  function product(): Quantity {
    let left = signed();
    for (;;) {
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
      if (!divide) {
        if (left.unit && right.unit) return fail();
        left = { value: a * b, unit: left.unit ?? right.unit };
      } else if (right.unit) {
        // A length over a length is a plain number.
        if (!left.unit) return fail();
        left = { value: a / convert(right, left.unit) };
      } else left = { value: a / b, unit: left.unit };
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
      if (left.unit && right.unit)
        left = {
          ...left,
          value: left.value + sign * convert(right, left.unit),
        };
      else if (left.unit || right.unit) {
        // Only money is often written without its sign: `$100 + 20`.
        const unit = (left.unit ?? right.unit) as string;
        if (!CURRENCY.test(unit)) return fail();
        left = { value: left.value + sign * right.value, unit };
      } else left = { ...left, value: left.value + sign * right.value };
    }
  }

  let result = sum();
  if (isWord(["in", "to", "as"])) {
    const unit = peek(1);
    if (unit?.kind !== "name" || !Object.hasOwn(UNITS, unit.text))
      return fail();
    at += 2;
    worked = true;
    result = { value: convert(result, unit.text), unit: unit.text };
  }
  if (at < list.length || !Number.isFinite(result.value)) return fail();
  return { ...result, worked, grouped: /\d,\d{3}/.test(text) };
}

/** Writes an answer. Rounding hides the noise of binary fractions. */
export function formatQuantity(
  { value, unit, percent }: Quantity,
  grouped = false,
): string {
  const money = unit !== undefined && CURRENCY.test(unit);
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
  if (money) return `${sign}${unit}${text}`;
  return `${sign}${text}${percent ? "%" : unit ? ` ${unit}` : ""}`;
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
const ASSIGNMENT = /^([\p{L}_][\p{L}\p{M}\p{N}_]*)\s*=(?!=)\s*(.+)$/u;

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
  const named = ASSIGNMENT.exec(body);
  // `Rent = 100 * 2 = 200` names a sum and shows its answer.
  const rest = named ? named[2] : body;
  const equals = rest.lastIndexOf("=");
  if (equals < 0) {
    return named
      ? { name: named[1], value: named[2], from: 0, to: 0, written: "" }
      : null;
  }
  const expression = rest.slice(0, equals).trim();
  if (!expression || expression.includes("=")) return null;
  const written = rest.slice(equals + 1).trim();
  const to = start + body.length;
  return {
    // A label can come first: `Rent: 100 * 2 =`.
    expression: expression.slice(expression.lastIndexOf(": ") + 1).trim(),
    ...(named ? { name: named[1], value: expression } : {}),
    from: to - written.length,
    to,
    written,
  };
}

/**
 * Finds the sums in a note. Properties and fenced code are left out. A name
 * means the closest line above that sets it, or else the first one below.
 */
export function findCalculations(lines: readonly string[]): Calculation[] {
  const inFence = fenceTracker();
  const parsed = new Map<number, Line>();
  let properties = lines[0]?.trimEnd() === "---" && lines.length > 1;
  lines.forEach((text, line) => {
    if (properties) {
      if (line && /^(?:---|\.\.\.)\s*$/.test(text)) properties = false;
      return;
    }
    if (inFence(text)) return;
    const read = readLine(text);
    if (read) parsed.set(line, read);
  });
  if (![...parsed.values()].some(({ expression }) => expression)) return [];

  const names = new Map<string, { line: number; value: string }[]>();
  for (const [line, { name, value }] of parsed)
    if (name && value)
      names.set(name, [...(names.get(name) ?? []), { line, value }]);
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
        } = evaluate(place.value, lookupFrom(place.line));
        value = quantity;
      } catch (error) {
        if (!(error instanceof NotACalculation)) throw error;
      } finally {
        open.delete(key);
      }
      known.set(key, value);
      return value;
    };

  const found: Calculation[] = [];
  for (const [line, { expression, from, to, written }] of parsed) {
    if (!expression) continue;
    try {
      const { worked, grouped, ...quantity } = evaluate(
        expression,
        lookupFrom(line),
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
