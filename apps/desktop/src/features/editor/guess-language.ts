/**
 * Signs of each language, with how sure they are. General guessers score short
 * code badly, such as Java as C# and a log file as CSS.
 */
const SIGNS: Record<string, [RegExp, number][]> = {
  javascript: [
    [/^\s*(?:const|let)\s+[\w${},\s[\]]+=\s*\S/m, 2],
    [/\bfunction\s*\*?\s*\w*\s*\([^)]*\)\s*\{/, 2],
    [/=>\s*[{(\w"'`[]/, 1],
    [/\bconsole\.\w+\(/, 2],
    [/\brequire\(["']/, 2],
    [/^\s*import\s.+\sfrom\s+["']/m, 3],
    [/^\s*export\s+(?:default|const|function|class)\b/m, 2],
    [/\bdocument\.\w+|\bawait\s+\w+/, 1],
  ],
  typescript: [
    [/^\s*(?:export\s+)?interface\s+\w+(?:<[^>]+>)?\s*(?:extends .+)?\{/m, 2],
    [/^\s*(?:export\s+)?type\s+\w+(?:<[^>]+>)?\s*=/m, 3],
    [/[\w)?]\s*:\s*(?:string|number|boolean|unknown|void|never|any)\b/, 3],
    [/\bas const\b|\bimport type\b/, 4],
  ],
  python: [
    [/^\s*(?:async\s+)?def\s+\w+\(.*\)(?:\s*->\s*.+)?:\s*$/m, 4],
    [/^\s*(?:if|elif|for|while|with|class|try|else|except)\b.*:\s*$/m, 2],
    [/^(?:import\s+[\w.]+(?:\s+as\s+\w+)?|from\s+[\w.]+\s+import\s.+)$/m, 2],
    [/^\s*print\(/m, 1],
    [/\bself\.\w+|__name__/, 2],
  ],
  rust: [
    [/\bfn\s+\w+(?:<[^>]+>)?\([^)]*\)(?:\s*->\s*[^{]+)?\s*\{/, 3],
    [/\blet\s+mut\s/, 3],
    [/\b(?:println|vec|format|panic)!\s*[([]/, 3],
    [/^\s*(?:use\s+[\w:]+::|impl\b|#\[)/m, 2],
  ],
  go: [
    [/^package\s+\w+\s*$/m, 4],
    [/^func\s+(?:\([^)]+\)\s*)?\w+\(/m, 3],
    [/\w\s*:=\s*\S/, 1],
    [/\bfmt\.\w+\(/, 2],
  ],
  java: [
    [/\bpublic\s+static\s+void\s+main\s*\(\s*String/, 5],
    [/\bSystem\.out\.print/, 4],
    [/^\s*import\s+java[\w.]*;/m, 5],
    [
      /^\s*(?:public|private|protected)\s+(?:static\s+)?(?:final\s+)?\w+.*[({;]\s*$/m,
      1,
    ],
  ],
  csharp: [
    [/^\s*using\s+[A-Z][\w.]*;/m, 4],
    [/\bConsole\.(?:Write|Read)/, 4],
    [/\bnamespace\s+[A-Z][\w.]*/, 2],
    [/\{\s*get;/, 4],
    [/^\s*(?:public|private|protected)\s+(?:static\s+)?\w+.*[({;]\s*$/m, 1],
  ],
  c: [
    [/^\s*#include\s*<\w+\.h>/m, 4],
    [/\b(?:printf|malloc|sizeof)\s*\(/, 1],
    [/\bint\s+main\s*\(/, 1],
  ],
  cpp: [
    [/^\s*#include\s*<\w+>/m, 4],
    [/\bstd::\w+/, 4],
    [/\bcout\s*<</, 3],
    [/\btemplate\s*</, 3],
    [/\bint\s+main\s*\(/, 1],
  ],
  kotlin: [
    [/\bfun\s+(?:\w+\.)?\w+\(/, 3],
    [/^\s*(?:val|var)\s+\w+(?:\s*:\s*\w+)?\s*=/m, 2],
    [/\bdata class\b/, 3],
  ],
  swift: [
    [/\bfunc\s+\w+\([^)]*\)(?:\s*->\s*\w+)?\s*\{/, 2],
    [/\bguard\s+let\b|\bif\s+let\b.*\{/, 2],
    [/^\s*import\s+(?:Foundation|SwiftUI|UIKit)\s*$/m, 5],
    [/^\s*(?:let|var)\s+\w+\s*:\s*[A-Z]\w+/m, 2],
  ],
  ruby: [
    [/^\s*def\s+[\w.?!]+(?:\(.*\))?\s*$/m, 2],
    [/^\s*end\s*$/m, 2],
    [/^\s*(?:puts|require|attr_\w+)\s/m, 2],
    [/\bdo\s*\|\w+/, 3],
  ],
  php: [
    [/<\?php/, 6],
    [/^\s*\$\w+\s*=.+;\s*$/m, 2],
    [/\$\w+->\w+/, 3],
  ],
  bash: [
    [/^#!.*\b(?:ba|z|da)?sh\b/, 6],
    [
      /^\s*(?:\$\s+)?(?:sudo|cd|apt|apt-get|brew|npm|pnpm|yarn|npx|git|curl|docker|mkdir|chmod|echo|export|pip|cargo)\s+[\w./"$@~-]/m,
      3,
    ],
    [/^\s*(?:fi|done|esac)\s*$/m, 3],
    [/\$\{?\w+\}?/, 1],
  ],
  sql: [
    [
      /\bselect\b[\s\S]+\bfrom\b\s+[\w."`]+(?:[\s\S]*;|\s+(?:where|join|group|order|limit)\b)/i,
      3,
    ],
    [
      /^\s*(?:create\s+(?:table|index|view)|insert\s+into|alter\s+table|delete\s+from)\s/im,
      4,
    ],
    [/^\s*(?:SELECT|UPDATE\s+\w+\s+SET)\s/m, 2],
  ],
  css: [
    [/^\s*(?:[.#@:*]?[\w-][^{}\n;]*|\*)\{\s*(?:\n|[\w-]+\s*:)/m, 1],
    [/^\s*(?:--)?[a-z][\w-]*\s*:\s*[^;{}\n]+;\s*$/m, 2],
    [/^\s*@(?:media|import|keyframes|layer)\b/m, 3],
  ],
  html: [
    [/^\s*<!doctype html/i, 6],
    [/^\s*<([a-z][\w-]*)(?:\s[^<>]*)?>[\s\S]*<\/\1>/i, 4],
  ],
  yaml: [
    [/^---\s*$/m, 1],
    [/^[\w-]+:\s*\n\s+(?:- |[\w-]+:)/m, 3],
    [/^\s*- [\w-]+:\s/m, 1],
  ],
};
const SURE = 3;
const MAX_LENGTH = 4000;

/** The language that code clearly looks like, or null. */
export function guessLanguage(code: string): string | null {
  const text = code.trim();
  if (text.length < 12) return null;
  if (/^[[{]/.test(text) && text.length <= MAX_LENGTH * 10)
    try {
      JSON.parse(text);
      return "json";
    } catch {
      // Something else that starts with a bracket.
    }
  const start = text.slice(0, MAX_LENGTH);
  const scores = Object.entries(SIGNS)
    .map(([language, signs]) => ({
      language,
      score: signs.reduce(
        (total, [sign, weight]) => total + (sign.test(start) ? weight : 0),
        0,
      ),
    }))
    .sort((a, b) => b.score - a.score);
  // TypeScript has the signs of JavaScript too, so its own ones decide.
  const typed = scores.find(({ language }) => language === "typescript");
  const plain = scores.find(({ language }) => language === "javascript");
  if (typed && plain && typed.score) {
    typed.score += plain.score;
    plain.score = 0;
    scores.sort((a, b) => b.score - a.score);
  }
  const [first, second] = scores;
  return first.score >= SURE && first.score > second.score
    ? first.language
    : null;
}
