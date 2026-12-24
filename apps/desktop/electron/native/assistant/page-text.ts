import { lookup as dnsLookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { CopperError } from "../errors";

const MAX_BYTES = 3 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 20_000;

const blocked = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 3],
] as const)
  blocked.addSubnet(network, prefix, "ipv4");
for (const [network, prefix] of [
  ["::", 127],
  ["64:ff9b::", 96],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const)
  blocked.addSubnet(network, prefix, "ipv6");

export function isPrivateAddress(address: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
  const value = mapped ?? address;
  const family = isIP(value);
  if (family === 4) return blocked.check(value, "ipv4");
  if (family !== 6) return true;
  // An IPv4 address written in hex inside an IPv6 one is never a real page.
  return /^::ffff:/i.test(value) || blocked.check(value, "ipv6");
}

/**
 * Resolves a name and rejects private addresses. It runs for the connection
 * itself, so a name cannot pass a check and then resolve somewhere else.
 */
export const publicLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, "", 0);
    const first = addresses[0];
    if (!first || addresses.some(({ address }) => isPrivateAddress(address)))
      return callback(
        Object.assign(new Error("Private address"), { code: "EPRIVATE" }),
        "",
        0,
      );
    if (options.all)
      (callback as unknown as (e: null, a: typeof addresses) => void)(
        null,
        addresses,
      );
    else callback(null, first.address, first.family);
  });
};

export interface PageOptions {
  signal?: AbortSignal;
  maxBytes?: number;
  timeoutMs?: number;
  /** Tests reach a local server; the app never sets this. */
  allowPrivate?: boolean;
}

function get(
  url: URL,
  options: PageOptions,
): Promise<{ redirect?: string; type: string; body: string }> {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!options.allowPrivate && isIP(host) && isPrivateAddress(host))
    throw CopperError.invalid("Copper doesn’t open links to private addresses");
  const limit = options.maxBytes ?? MAX_BYTES;
  const signals = [AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS)];
  if (options.signal) signals.push(options.signal);
  return new Promise((resolve, reject) => {
    const request = (url.protocol === "https:" ? https : http).get(
      url,
      {
        lookup: options.allowPrivate ? undefined : publicLookup,
        signal: AbortSignal.any(signals),
        // A fresh connection each time, so no pooled socket skips the lookup.
        agent: false,
        headers: {
          accept: "text/html,text/plain;q=0.9",
          "accept-encoding": "identity",
          "user-agent": "Mozilla/5.0 (compatible; link reader)",
        },
      },
      (response) => {
        const status = response.statusCode ?? 0;
        const type = response.headers["content-type"] ?? "";
        if (status >= 300 && status < 400 && response.headers.location) {
          response.resume();
          resolve({ redirect: response.headers.location, type, body: "" });
          return;
        }
        const fail = (message: string) => {
          request.destroy();
          reject(CopperError.io(message));
        };
        if (status !== 200) return fail(`The page answered with ${status}`);
        if (!/^text\/(html|plain)|application\/xhtml/i.test(type))
          return fail("The link is not a web page Copper can read");
        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > limit) return fail("The page is too large to summarize");
          chunks.push(chunk);
        });
        response.on("error", reject);
        response.on("end", () => {
          const bytes = Buffer.concat(chunks);
          const charset =
            /charset=["']?([\w-]+)/i.exec(type)?.[1] ??
            /<meta[^>]+charset=["']?([\w-]+)/i.exec(
              bytes.subarray(0, 2048).toString("latin1"),
            )?.[1] ??
            "utf-8";
          let body: string;
          try {
            body = new TextDecoder(charset).decode(bytes);
          } catch {
            body = bytes.toString("utf8");
          }
          resolve({ type, body });
        });
      },
    );
    request.on("error", (error: NodeJS.ErrnoException) => {
      if (options.signal?.aborted) reject(CopperError.invalid("Canceled"));
      else if (error.code === "EPRIVATE")
        reject(
          CopperError.invalid("Copper doesn’t open links to private addresses"),
        );
      else if (error.name === "AbortError" || error.name === "TimeoutError")
        reject(CopperError.io("The page took too long to answer"));
      else reject(CopperError.io(`Couldn’t open the page: ${error.message}`));
    });
  });
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  mdash: "-",
  ndash: "-",
  hellip: "...",
  rsquo: "'",
  lsquo: "'",
  rdquo: '"',
  ldquo: '"',
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x?[\da-f]+|\w+);/gi, (whole, name: string) => {
    if (name[0] !== "#") return ENTITIES[name.toLowerCase()] ?? whole;
    const code = /^#x/i.test(name)
      ? Number.parseInt(name.slice(2), 16)
      : Number(name.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

const SKIPPED = new Set([
  "script",
  "style",
  "noscript",
  "template",
  "svg",
  "nav",
  "footer",
  // Not forms themselves: some sites put the whole page in one.
  "select",
  "textarea",
  "button",
]);
const BREAKS =
  /^(br|\/(p|div|li|ul|ol|h[1-6]|tr|table|section|article|header|main|blockquote))$/;

/**
 * Readable text of an HTML page. The result is sent to a model, never shown.
 * It reads the page once from start to end, because a page can be written to
 * make repeated searching take minutes.
 */
export function htmlToText(html: string): { title: string; text: string } {
  // Only A to Z: lowering other letters, such as İ, can change the length.
  const lower = html.replace(/[A-Z]+/g, (letters) => letters.toLowerCase());
  // Closing tags that don't occur again, so they are searched for only once.
  const missing = new Set<string>();
  const closing = (name: string, from: number): number => {
    if (missing.has(name)) return -1;
    let at = lower.indexOf(`</${name}`, from);
    // `</nav-item>` does not close `<nav>`.
    while (at >= 0 && /[a-z\d-]/.test(lower[at + name.length + 2] ?? ""))
      at = lower.indexOf(`</${name}`, at + 1);
    if (at < 0) missing.add(name);
    return at;
  };
  const text: string[] = [];
  let title = "";
  let at = 0;
  while (at < html.length) {
    const open = html.indexOf("<", at);
    if (open < 0) {
      text.push(html.slice(at));
      break;
    }
    text.push(html.slice(at, open));
    if (html.startsWith("<!--", open)) {
      const end = html.indexOf("-->", open + 4);
      if (end < 0) break;
      at = end + 3;
      continue;
    }
    const end = html.indexOf(">", open);
    if (end < 0) break;
    const name =
      /^\/?[a-z][a-z\d-]*/.exec(lower.slice(open + 1, open + 20))?.[0] ?? "";
    at = end + 1;
    if (name === "title" || SKIPPED.has(name)) {
      const close = closing(name, at);
      if (close >= 0) {
        if (name === "title") title ||= html.slice(at, close);
        at = close;
        continue;
      }
    }
    text.push(BREAKS.test(name) ? "\n" : " ");
  }
  return {
    title: decodeEntities(title).replace(/\s+/g, " ").trim(),
    text: decodeEntities(text.join(""))
      .split("\n")
      .map((line) => line.replace(/\s+/g, " ").trim())
      .filter(Boolean)
      .join("\n"),
  };
}

/** Downloads a public web page and returns its text. */
export async function fetchPageText(
  address: string,
  options: PageOptions = {},
): Promise<{ url: string; title: string; text: string }> {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    throw CopperError.invalid("The link is not a valid web address");
  }
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (url.protocol !== "https:" && url.protocol !== "http:")
      throw CopperError.invalid("Only http and https links can be summarized");
    const { redirect, type, body } = await get(url, options);
    if (redirect !== undefined) {
      url = new URL(redirect, url);
      continue;
    }
    const page = /html/i.test(type)
      ? htmlToText(body)
      : { title: "", text: body.trim() };
    if (page.text.length < 40)
      throw CopperError.io("The page has no readable text");
    return { url: url.href, ...page };
  }
  throw CopperError.io("The page redirected too many times");
}
