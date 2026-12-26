/** Links that open Copper from other apps. They only show things. */

export const LINK_SCHEME = "copper";

export type AppLink =
  | { kind: "open"; vault?: string; path: string; heading?: string }
  | { kind: "search"; vault?: string; query: string }
  | { kind: "today"; vault?: string };

export function readAppLink(text: string): AppLink | null {
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== `${LINK_SCHEME}:` || text.length > 4000) return null;
  // `copper://open?…` and `copper:open?…` mean the same.
  const kind = url.host || url.pathname.replace(/^\/+/, "");
  const get = (name: string) => url.searchParams.get(name)?.trim() || undefined;
  const vault = get("vault");
  const from = vault ? { vault } : {};
  if (kind === "today") return { kind, ...from };
  const path = get("path");
  if (kind === "open" && path) {
    const heading = get("heading");
    return { kind, ...from, path, ...(heading ? { heading } : {}) };
  }
  const query = get("query");
  return kind === "search" && query ? { kind, ...from, query } : null;
}

export function writeAppLink(link: AppLink): string {
  const { kind, ...values } = link;
  const words = Object.entries(values)
    .filter(([, value]) => value)
    // Many apps end a link at a plus sign or a bracket.
    .map(
      ([name, value]) =>
        `${name}=${encodeURIComponent(value).replace(/[()'*!]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)}`,
    );
  return `${LINK_SCHEME}://${kind}${words.length ? `?${words.join("&")}` : ""}`;
}
