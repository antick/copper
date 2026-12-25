import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isPrivateAddress, publicLookup } from "../web-fetch";
import { fetchPageText, htmlToText } from "./page-text";

let base = "";
const server = http.createServer((request, response) => {
  const html = { "content-type": "text/html; charset=utf-8" };
  switch (request.url) {
    case "/page":
      return response
        .writeHead(200, html)
        .end(
          `<title>A &amp; B</title><script>evil()</script><p>${"Readable text. ".repeat(5)}</p>`,
        );
    case "/redirect":
      return response.writeHead(302, { location: "/page" }).end();
    case "/loop":
      return response.writeHead(302, { location: "/loop" }).end();
    case "/file":
      return response.writeHead(302, { location: "file:///etc/passwd" }).end();
    case "/big":
      return response.writeHead(200, html).end("x".repeat(5_000));
    case "/image":
      return response.writeHead(200, { "content-type": "image/png" }).end("x");
    case "/slow":
      return undefined;
    default:
      return response.writeHead(404, html).end();
  }
});
beforeAll(async () => {
  await new Promise<void>((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve()),
  );
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
});

const open = (path: string, options = {}) =>
  fetchPageText(base + path, { allowPrivate: true, ...options });

describe("fetchPageText", () => {
  it("follows redirects and returns the page's text", async () => {
    const page = await open("/redirect");
    expect(page.url).toBe(`${base}/page`);
    expect(page.title).toBe("A & B");
    expect(page.text).toContain("Readable text.");
    expect(page.text).not.toContain("evil");
  });

  it("enforces each limit", async () => {
    await expect(open("/loop")).rejects.toThrow("redirected too many");
    await expect(open("/file")).rejects.toThrow("only opens http and https");
    await expect(open("/big", { maxBytes: 1_000 })).rejects.toThrow(
      "too large",
    );
    await expect(open("/image")).rejects.toThrow("not a web page");
    await expect(open("/missing")).rejects.toThrow("404");
    await expect(open("/slow", { timeoutMs: 100 })).rejects.toThrow("too long");
  });

  it("never connects to a private address, by number or by name", async () => {
    await expect(fetchPageText(`${base}/page`)).rejects.toThrow("private");
    await expect(
      fetchPageText(`${base.replace("127.0.0.1", "localhost")}/page`),
    ).rejects.toThrow("private");
    await expect(
      new Promise((resolve, reject) =>
        publicLookup("localhost", {}, (error, address) =>
          error ? reject(error) : resolve(address),
        ),
      ),
    ).rejects.toMatchObject({ code: "EPRIVATE" });
  });
});

it("recognizes private addresses in every notation", () => {
  for (const address of [
    "127.0.0.1",
    "10.1.2.3",
    "172.31.0.1",
    "192.168.0.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "::1",
    "fd00::1",
    "fe80::1",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "not-an-ip",
  ])
    expect(isPrivateAddress(address), address).toBe(true);
  for (const address of ["8.8.8.8", "172.32.0.1", "2606:4700::1111"])
    expect(isPrivateAddress(address), address).toBe(false);
});

it("keeps paragraphs and decodes entities", () => {
  expect(
    htmlToText("<nav>Menu</nav><h1>One</h1><p>Two&nbsp;&#8364;</p>").text,
  ).toBe("One\nTwo €");
});

it("skips code and navigation, and survives tags that never close", () => {
  const page = htmlToText(
    "<head><title>T</title><style>p{}</style></head><!-- no --><SCRIPT>if(a<b)x()</SCRIPT ><p>A <b>bold</b> word</p><svg><title>icon</title></svg><p>End<nav>rest",
  );
  expect(page).toEqual({ title: "T", text: "A bold word\nEnd rest" });
});

it("keeps its place after letters that change length in lowercase", () => {
  expect(
    htmlToText(
      "<TITLE>İstanbul</TITLE><p>İİİİ metin</p><script>x=1</script><nav>menü</nav><p>Son</p>",
    ),
  ).toEqual({ title: "İstanbul", text: "İİİİ metin\nSon" });
});

it("reads pages wrapped in a form or a custom element", () => {
  expect(
    htmlToText(
      "<form><p>Minutes</p><select><option>May</select><button>Go</button></form>",
    ).text,
  ).toBe("Minutes");
  expect(
    htmlToText(
      "<template-page><nav><nav-item>Menu</nav-item> More</nav><p>Story</p></template-page>",
    ).text,
  ).toBe("Story");
});

it("reads a page built to be slow in linear time", () => {
  for (const piece of [
    "<nav ",
    "<nav>",
    "<nav></nav-",
    "<!--",
    "<title>",
    "<",
    "</script",
  ]) {
    const html = piece.repeat(Math.ceil((3 * 1024 * 1024) / piece.length));
    const start = performance.now();
    htmlToText(html);
    // The old pattern search needed over a second for 80 KB.
    expect(performance.now() - start, piece).toBeLessThan(3_000);
  }
});
