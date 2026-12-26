import {
  completionStatus,
  currentCompletions,
  startCompletion,
} from "@codemirror/autocomplete";
import type { EditorView } from "@codemirror/view";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadRates } from "@/features/calculations/rates";
import { createCopperEditor } from "@/features/editor/create-editor";

const mocks = vi.hoisted(() => ({
  rates: vi.fn(async () => ({
    date: "2026-12-24",
    euro: { EUR: 1, USD: 1.2 },
  })),
}));
vi.mock("@/lib/copper", () => ({
  copper: { system: { currencyRates: mocks.rates } },
}));

let view: EditorView;
afterEach(async () => {
  view.destroy();
  document.body.replaceChildren();
  await loadRates(false);
});
function open(
  doc: string,
  askFormula?: (question: string, above: string) => Promise<string>,
) {
  view = createCopperEditor({
    parent: document.body,
    doc: doc.replace("¦", ""),
    askFormula,
  });
  view.dispatch({ selection: { anchor: Math.max(0, doc.indexOf("¦")) } });
}
const text = () => view.state.doc.toString();
const answers = () =>
  [...view.dom.querySelectorAll(".cm-copper-calc-answer button")].map(
    (node) => node.textContent,
  );

describe("calculation blocks", () => {
  it("follows typing, marks the line and saves only what was typed", async () => {
    const user = userEvent.setup();
    const doc = "```calc\nRent = $900¦\nRent / 3\n```\n";
    open(doc);
    expect(answers()).toEqual(["$900", "$300"]);
    expect(
      view.dom.querySelector(".cm-copper-calc-current")?.textContent,
    ).toContain("Rent = $900");
    view.dispatch({ changes: { from: 16, to: 17, insert: "6" } });
    expect(answers()).toEqual(["$600", "$200"]);
    expect(text()).toBe("```calc\nRent = $600\nRent / 3\n```\n");
    const footer = view.dom.querySelector(".cm-copper-calc-footer");
    expect(footer?.textContent).toBe("Copy with answersTotal$800");
    await user.click(
      view.dom.querySelectorAll<HTMLElement>(
        ".cm-copper-calc-answer button",
      )[1],
    );
    expect(await navigator.clipboard.readText()).toBe("$200");
    await user.click(footer?.querySelector("button") as HTMLElement);
    expect(await navigator.clipboard.readText()).toBe(
      "Rent = $600\nRent / 3 = $200\n\nTotal = $800".replace("\n\n", "\n"),
    );
  });

  it("suggests names with their values", async () => {
    open("```calc\nhourly rate = $25\nhou¦\n```");
    view.focus();
    startCompletion(view);
    await vi.waitFor(() => expect(completionStatus(view.state)).toBe("active"));
    expect(currentCompletions(view.state)[0]).toMatchObject({
      label: "hourly rate",
      detail: "$25",
    });
    await new Promise((resolve) => setTimeout(resolve, 80));
    view.contentDOM.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Tab",
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(text()).toBe("```calc\nhourly rate = $25\nhourly rate\n```");
  });

  it.each(["hourly rate * 6 h", "day rate = $25/h", "6 km in m", "10 t"])(
    "keeps the unit of %s when Enter is pressed",
    async (line) => {
      open(`\`\`\`calc\nhourly rate = $25/h\nmaterial = 4\n${line}¦\n\`\`\``);
      view.focus();
      startCompletion(view);
      await new Promise((resolve) => setTimeout(resolve, 150));
      expect(completionStatus(view.state)).toBeNull();
      view.contentDOM.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          bubbles: true,
          cancelable: true,
        }),
      );
      expect(text()).toContain(`${line}\n\n`);
    },
  );

  it("shows live rates and stores one when the cursor leaves", async () => {
    open("```calc\n€100 in US¦\n1 + 1\n```");
    expect(answers()).toEqual(["2"]);
    await loadRates(true);
    view.dispatch({
      changes: { from: 18, insert: "D" },
      selection: { anchor: 19 },
      userEvent: "input.type",
    });
    await vi.waitFor(() => expect(answers()).toEqual(["120 USD", "2"]));
    expect(view.dom.textContent).toContain("1 EUR = 1.2 USD, 2026-12-24");
    expect(text()).not.toContain("@");
    view.dispatch({ selection: { anchor: 20 } });
    await vi.waitFor(() =>
      expect(text()).toContain("€100 in USD @ 1.2\n1 + 1"),
    );
    await loadRates(false);
    expect(answers()).toEqual(["120 USD", "2"]);
  });

  it("asks for a formula only on request and refuses other replies", async () => {
    const ask = vi.fn(async () => "`Rent / 3`");
    open("People = 3\n\n```calc\nRent = $900\n? how much each\n```", ask);
    expect(ask).not.toHaveBeenCalled();
    const button = () =>
      [...view.dom.querySelectorAll("button")].find(
        (node) => node.textContent === "Ask AI",
      );
    button()?.click();
    await vi.waitFor(() =>
      expect(text()).toContain("? how much each = Rent / 3\n"),
    );
    expect(ask).toHaveBeenCalledWith(
      "how much each",
      "People = 3\nRent = $900",
    );
    expect(answers()).toEqual(["$900", "$300"]);
    view.destroy();
    const wrong = vi.fn(async () => "You should pay $300 each.");
    open("```calc\nRent = $900\n? how much each\n```", wrong);
    button()?.click();
    await vi.waitFor(() => expect(wrong).toHaveBeenCalled());
    await vi.waitFor(() => expect(button()).toBeTruthy());
    expect(text()).toContain("? how much each\n");
  });
});
