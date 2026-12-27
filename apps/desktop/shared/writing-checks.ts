/** Finds things in prose to look at again, without AI. */
import { fenceTracker } from "./markdown-code";

export interface WritingHint {
  from: number;
  to: number;
  kind: "long" | "repeat" | "passive" | "filler" | "simple" | "adverb";
  message: string;
  fix?: string;
}

export interface WritingReport {
  hints: WritingHint[];
  words: number;
  sentences: number;
  /** Words in a sentence, on average. */
  average: number;
  /** School years that a reader needs. Only for English. */
  grade?: number;
}

const LONG_WORDS = 32;

const SIMPLER: Record<string, string> = {
  utilize: "use",
  utilise: "use",
  utilization: "use",
  facilitate: "help",
  commence: "start",
  terminate: "end",
  endeavor: "try",
  endeavour: "try",
  approximately: "about",
  subsequently: "later",
  numerous: "many",
  additional: "more",
  sufficient: "enough",
  demonstrate: "show",
  regarding: "about",
  "in order to": "to",
  "due to the fact that": "because",
  "at this point in time": "now",
  "in the event that": "if",
  "a large number of": "many",
  "has the ability to": "can",
  "with regard to": "about",
  "prior to": "before",
};
const FILLERS = [
  "actually",
  "basically",
  "literally",
  "really",
  "very",
  "quite",
  "just",
  "simply",
  "obviously",
  "clearly",
  "kind of",
  "sort of",
  "i think that",
  "it is important to note that",
];
const PARTICIPLES =
  "been|born|brought|built|bought|caught|chosen|cut|done|drawn|driven|eaten|fallen|felt|found|given|gone|grown|held|hidden|hit|kept|known|laid|led|left|lost|made|meant|met|paid|put|read|run|said|seen|sent|set|shown|shut|sold|spent|spoken|stolen|taken|taught|thought|thrown|told|understood|won|worn|written";
const PASSIVE = new RegExp(
  String.raw`\b(?:am|is|are|was|were|be|been|being)\s+(?:\w+ly\s+)?(?:\w{3,}ed|${PARTICIPLES})\b(?!\s+(?:to|in|on|at)\s+\w+ing\b)`,
  "gi",
);
/** Words that end like an adverb and are none. */
const NO_ADVERB =
  /^(?:family|only|early|daily|weekly|monthly|yearly|reply|supply|apply|friendly|likely|lovely|lonely|ugly|silly|holy|italy|july|fly|rely|multiply|assembly|anomaly|bully|jelly|belly|rally|tally|ally|imply|comply|butterfly)$/i;

const ENGLISH =
  /\b(?:the|and|of|to|is|in|that|it|for|was|with|are|this|you|have)\b/gi;

/** The prose of a note at its own places, with everything else as spaces. */
function proseOf(source: string): string {
  const inFence = fenceTracker();
  const blank = (text: string) => text.replace(/[^\n]/g, " ");
  let properties = /^---\r?\n/.test(source) && /\n---(?:\n|$)/.test(source);
  return source
    .split("\n")
    .map((line, index) => {
      if (properties) {
        if (index && line.trim() === "---") properties = false;
        return blank(line);
      }
      if (inFence(line) || /^\s*\|/.test(line) || /^\s*#{1,6}\s/.test(line))
        return blank(line);
      return line
        .replace(/`[^`]*`|<[^>]+>|%%.*?%%|\$[^$\n]+\$/g, blank)
        .replace(/!?\[\[[^\]]*\]\]/g, (all) => "x".repeat(all.length))
        .replace(
          /(!?\[)([^\]]*)(\]\([^)]*\))/g,
          (_all, open, text, end) => blank(open) + text + blank(end),
        )
        .replace(/https?:\/\/\S+/g, blank)
        .replace(/^(\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?|\s*>\s?)/, blank)
        .replace(/[*_~=]{1,3}/g, blank);
    })
    .join("\n");
}

/** Vowel groups are close enough to syllables for a school grade. */
const syllables = (word: string) =>
  Math.max(
    1,
    (
      word
        .toLowerCase()
        .replace(/e$/, "")
        .match(/[aeiouy]+/g) ?? []
    ).length,
  );

export function checkWriting(source: string): WritingReport {
  const prose = proseOf(source);
  const hints: WritingHint[] = [];
  const add = (
    from: number,
    to: number,
    kind: WritingHint["kind"],
    message: string,
    fix?: string,
  ) =>
    hints.push({
      from,
      to,
      kind,
      message,
      ...(fix === undefined ? {} : { fix }),
    });
  /** Code or a mark inside looks like a space, and a fix would delete it. */
  const isWhole = ({ index, 0: text }: RegExpExecArray) =>
    source.startsWith(text, index);
  let words = 0;
  let sentences = 0;
  let count = 0;
  const letters = prose.match(/\p{L}+/gu) ?? [];
  const english =
    letters.length > 0 &&
    (prose.match(ENGLISH)?.length ?? 0) / letters.length > 0.12;

  // A blank line or a new list item ends a sentence too.
  let start = 0;
  for (const paragraph of prose.split(
    /\n(?=\s*\n)|\n(?=\s*(?:[-*+]|\d+[.)])\s)/,
  )) {
    const flat = paragraph.replace(/\n/g, " ");
    for (const { index, segment } of new Intl.Segmenter(undefined, {
      granularity: "sentence",
    }).segment(flat)) {
      const own = segment.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? [];
      if (!own.length) continue;
      sentences += 1;
      words += own.length;
      for (const word of own) count += syllables(word);
      if (own.length > LONG_WORDS) {
        const lead = segment.length - segment.trimStart().length;
        const from = start + index + lead;
        add(
          from,
          from + segment.trim().length,
          "long",
          `This sentence has ${own.length} words. Two sentences may be easier to read.`,
        );
      }
    }
    start += paragraph.length + 1;
  }

  for (const match of prose.matchAll(
    /(?<![\p{L}\p{N}'’-])(\p{L}{2,})([ \t]+)\1(?![\p{L}\p{N}'’-])/giu,
  )) {
    // "had had" and "that that" can be right.
    if (/^(?:had|that)$/i.test(match[1]) || !isWhole(match)) continue;
    add(
      match.index,
      match.index + match[0].length,
      "repeat",
      `“${match[1]}” is there twice.`,
      source.slice(match.index, match.index + match[1].length),
    );
  }
  if (english) {
    for (const match of prose.matchAll(PASSIVE))
      add(
        match.index,
        match.index + match[0].length,
        "passive",
        "Passive voice. Say who does it, if that matters.",
      );
    for (const filler of FILLERS)
      for (const match of prose.matchAll(new RegExp(`\\b${filler}\\b`, "gi")))
        add(
          match.index,
          match.index + match[0].length,
          "filler",
          `“${match[0]}” may not be needed.`,
        );
    for (const [hard, easy] of Object.entries(SIMPLER))
      for (const match of prose.matchAll(new RegExp(`\\b${hard}\\b`, "gi"))) {
        if (!isWhole(match)) continue;
        add(
          match.index,
          match.index + match[0].length,
          "simple",
          `“${easy}” is simpler than “${match[0]}”.`,
          /^\p{Lu}/u.test(match[0])
            ? easy[0].toUpperCase() + easy.slice(1)
            : easy,
        );
      }
    for (const match of prose.matchAll(/\b\p{L}{3,}ly\b/giu)) {
      if (NO_ADVERB.test(match[0])) continue;
      if (
        hints.some(
          ({ from, to }) =>
            match.index >= from && match.index < to && to - from < 60,
        )
      )
        continue;
      add(
        match.index,
        match.index + match[0].length,
        "adverb",
        `A stronger verb may do without “${match[0]}”.`,
      );
    }
  }
  const average = sentences ? words / sentences : 0;
  return {
    hints: hints.sort((a, b) => a.from - b.from || a.to - b.to),
    words,
    sentences,
    average,
    ...(english && words >= 30
      ? {
          grade: Math.max(
            1,
            Math.round(0.39 * average + 11.8 * (count / words) - 15.59),
          ),
        }
      : {}),
  };
}
