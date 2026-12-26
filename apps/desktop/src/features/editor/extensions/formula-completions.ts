import {
  type Completion,
  type CompletionContext,
  type CompletionResult,
  snippet,
} from "@codemirror/autocomplete";
import type { EditorState } from "@codemirror/state";
import {
  fenceBlocksOf,
  isPosInFence,
} from "@/features/editor/extensions/fence-blocks";

/** A command, its look and, for those with parts, what to fill in. */
type Command = [name: string, symbol: string, detail: string, parts?: string];

const COMMANDS: Command[] = [
  ["frac", "a⁄b", "Fraction", "{#{}}{#{}}"],
  ["sqrt", "√", "Square root", "{#{}}"],
  ["sum", "∑", "Sum", "_{#{i=1}}^{#{n}}"],
  ["int", "∫", "Integral", "_{#{a}}^{#{b}}"],
  ["prod", "∏", "Product", "_{#{i=1}}^{#{n}}"],
  ["lim", "lim", "Limit", "_{#{x \\to 0}}"],
  ["binom", "(ⁿₖ)", "Binomial", "{#{n}}{#{k}}"],
  ["text", "T", "Text", "{#{}}"],
  [
    "begin{cases}",
    "{",
    "Cases",
    "\n  #{a} & #{x > 0} \\\\\n  #{b} & \\text{otherwise}\n\\end{cases}",
  ],
  [
    "begin{aligned}",
    "=",
    "Aligned lines",
    "\n  #{a} &= #{b} \\\\\n  &= #{c}\n\\end{aligned}",
  ],
  [
    "begin{pmatrix}",
    "(▦)",
    "Matrix",
    "\n  #{a} & #{b} \\\\\n  #{c} & #{d}\n\\end{pmatrix}",
  ],
  ["left(", "( )", "Growing brackets", " #{} \\right)"],
  ["hat", "x̂", "Hat", "{#{x}}"],
  ["bar", "x̄", "Bar", "{#{x}}"],
  ["vec", "x⃗", "Vector", "{#{x}}"],
  ["dot", "ẋ", "Dot", "{#{x}}"],
  ["tilde", "x̃", "Tilde", "{#{x}}"],
  ["overline", "x̅", "Line above", "{#{}}"],
  ["underline", "x̲", "Line below", "{#{}}"],
  ["mathbb", "ℝ", "Number sets", "{#{R}}"],
  ["mathbf", "𝐱", "Bold", "{#{x}}"],
  ["mathcal", "𝓛", "Script", "{#{L}}"],
  ["sin", "sin", "Sine"],
  ["cos", "cos", "Cosine"],
  ["tan", "tan", "Tangent"],
  ["log", "log", "Logarithm"],
  ["ln", "ln", "Natural logarithm"],
  ["exp", "exp", "Exponential"],
  ["max", "max", "Maximum"],
  ["min", "min", "Minimum"],
  ["alpha", "α", "Alpha"],
  ["beta", "β", "Beta"],
  ["gamma", "γ", "Gamma"],
  ["delta", "δ", "Delta"],
  ["epsilon", "ϵ", "Epsilon"],
  ["varepsilon", "ε", "Epsilon, other form"],
  ["zeta", "ζ", "Zeta"],
  ["eta", "η", "Eta"],
  ["theta", "θ", "Theta"],
  ["iota", "ι", "Iota"],
  ["kappa", "κ", "Kappa"],
  ["lambda", "λ", "Lambda"],
  ["mu", "μ", "Mu"],
  ["nu", "ν", "Nu"],
  ["xi", "ξ", "Xi"],
  ["pi", "π", "Pi"],
  ["rho", "ρ", "Rho"],
  ["sigma", "σ", "Sigma"],
  ["tau", "τ", "Tau"],
  ["phi", "ϕ", "Phi"],
  ["varphi", "φ", "Phi, other form"],
  ["chi", "χ", "Chi"],
  ["psi", "ψ", "Psi"],
  ["omega", "ω", "Omega"],
  ["Gamma", "Γ", "Capital gamma"],
  ["Delta", "Δ", "Capital delta"],
  ["Theta", "Θ", "Capital theta"],
  ["Lambda", "Λ", "Capital lambda"],
  ["Pi", "Π", "Capital pi"],
  ["Sigma", "Σ", "Capital sigma"],
  ["Phi", "Φ", "Capital phi"],
  ["Psi", "Ψ", "Capital psi"],
  ["Omega", "Ω", "Capital omega"],
  ["times", "×", "Times"],
  ["cdot", "⋅", "Middle dot"],
  ["div", "÷", "Divided by"],
  ["pm", "±", "Plus or minus"],
  ["leq", "≤", "Less or equal"],
  ["geq", "≥", "Greater or equal"],
  ["neq", "≠", "Not equal"],
  ["approx", "≈", "About equal"],
  ["equiv", "≡", "Equivalent"],
  ["propto", "∝", "Proportional to"],
  ["infty", "∞", "Infinity"],
  ["partial", "∂", "Partial derivative"],
  ["nabla", "∇", "Nabla"],
  ["to", "→", "Arrow to"],
  ["leftarrow", "←", "Arrow left"],
  ["Rightarrow", "⇒", "Implies"],
  ["Leftrightarrow", "⇔", "If and only if"],
  ["mapsto", "↦", "Maps to"],
  ["in", "∈", "Element of"],
  ["notin", "∉", "Not an element of"],
  ["subset", "⊂", "Subset"],
  ["subseteq", "⊆", "Subset or equal"],
  ["cup", "∪", "Union"],
  ["cap", "∩", "Intersection"],
  ["emptyset", "∅", "Empty set"],
  ["forall", "∀", "For all"],
  ["exists", "∃", "There exists"],
  ["neg", "¬", "Not"],
  ["land", "∧", "And"],
  ["lor", "∨", "Or"],
  ["angle", "∠", "Angle"],
  ["circ", "∘", "Small circle"],
  ["perp", "⊥", "Perpendicular"],
  ["parallel", "∥", "Parallel"],
  ["ldots", "…", "Dots"],
  ["cdots", "⋯", "Centered dots"],
  ["quad", "␣", "Wide space"],
];

export interface FormulaCompletion extends Completion {
  symbol: string;
}

const OPTIONS: FormulaCompletion[] = COMMANDS.map(
  ([name, symbol, detail, parts]) => ({
    label: `\\${name}`,
    symbol,
    detail,
    type: "formula",
    // Commands with parts are the ones that are hardest to type.
    boost: parts ? 1 : 0,
    apply: parts
      ? snippet(`\\${name}`.replace(/[{}]/g, "\\$&") + partsSource(parts))
      : `\\${name}`,
  }),
);

/** `#{}` marks a gap. Other braces are part of the formula. */
function partsSource(parts: string): string {
  return parts
    .split(/(#\{[^}]*\})/)
    .map((part) =>
      part.startsWith("#{") ? part : part.replace(/[{}]/g, "\\$&"),
    )
    .join("");
}

/** Whether a position is between the dollar signs of a formula. */
export function inFormula(state: EditorState, pos: number): boolean {
  const { doc } = state;
  if (isPosInFence(doc, pos, fenceBlocksOf(state))) return false;
  const line = doc.lineAt(pos);
  const before = line.text.slice(0, pos - line.from).replace(/\\\$/g, "  ");
  // Blocks open and close with `$$`, which also counts from lines above.
  let block = 0;
  for (let number = line.number - 1; number > 0; number--) {
    const { text } = doc.line(number);
    if (!text.trim()) break;
    block += text.split("$$").length - 1;
  }
  block += before.split("$$").length - 1;
  if (block % 2) return true;
  const signs = before.replaceAll("$$", "").split("$").length - 1;
  return signs % 2 === 1;
}

/** Suggests commands after a backslash in a formula. */
export function formulaCompletions(
  context: CompletionContext,
): CompletionResult | null {
  const match = context.matchBefore(/\\[A-Za-z]*/);
  if (!match || !inFormula(context.state, match.from)) return null;
  return { from: match.from, options: OPTIONS, validFor: /^\\[A-Za-z]*$/ };
}
