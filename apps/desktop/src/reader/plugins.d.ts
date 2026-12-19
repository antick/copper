declare module "markdown-it-emoji" {
  export function full(parser: import("markdown-it").MarkdownIt): void;
}
declare module "markdown-it-footnote" {
  export default function footnote(
    parser: import("markdown-it").MarkdownIt,
  ): void;
}
