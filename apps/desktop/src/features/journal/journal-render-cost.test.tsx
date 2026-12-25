import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useReducer } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  initialJournalNavigation,
  journalNavigationReducer,
} from "@/features/journal/journal-navigation";
import { JournalWorkspace } from "@/features/journal/journal-workspace";
import { journalEntryPath } from "../../../shared/journal";

const mocks = vi.hoisted(() => ({
  files: new Map<string, string>(),
  renders: { count: 0 },
}));

vi.mock("@/features/journal/journal-markdown", async (importOriginal) => {
  const original =
    await importOriginal<
      typeof import("@/features/journal/journal-markdown")
    >();
  return {
    ...original,
    JournalMarkdown: (
      props: Parameters<typeof original.JournalMarkdown>[0],
    ) => {
      mocks.renders.count += 1;
      return original.JournalMarkdown(props);
    },
  };
});

vi.mock(
  "@/features/journal/journal-editor",
  () => import("@/features/journal/journal-editor-test-double"),
);
vi.mock("@/lib/copper", async () => {
  const service = await import("@/preview/preview-journal-service");
  return {
    copper: {
      journal: {
        listProblems: async () => [],
        listEntries: async () =>
          service.dispatchPreviewJournal(
            "list_journal_entries",
            { includeArchived: true },
            mocks.files,
          ),
      },
    },
  };
});

function Harness() {
  const [navigation, dispatch] = useReducer(
    journalNavigationReducer,
    initialJournalNavigation,
  );
  return (
    <JournalWorkspace
      vaultId="render-cost"
      platform="linux"
      leftCollapsed={false}
      onToggleLeft={() => undefined}
      navigation={navigation}
      onNavigate={dispatch}
      onOpenNote={() => false}
      onOpenNotePath={() => undefined}
      onCreateNote={async () => ""}
      onOpenIssue={() => undefined}
    />
  );
}

beforeEach(() => {
  mocks.files.clear();
  mocks.renders.count = 0;
});

it("does not re-render entries while typing in the composer or search", async () => {
  const user = userEvent.setup();
  for (let n = 0; n < 20; n += 1) {
    const id = `20261220-0900${String(n).padStart(2, "0")}-aaaa`;
    mocks.files.set(
      journalEntryPath(id, false),
      `---\ntype: journal\nid: ${id}\ncreated: 2026-12-20T09:00:${String(n).padStart(2, "0")}.000Z\n---\nEntry ${n} #tag\n`,
    );
  }
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <TooltipProvider>
        <Harness />
      </TooltipProvider>
    </QueryClientProvider>,
  );
  await screen.findByText("Entry 19");
  const before = mocks.renders.count;
  await user.type(
    screen.getByRole("textbox", { name: "Journal entry" }),
    "hello",
  );
  await user.type(
    screen.getByRole("searchbox", { name: "Search entries" }),
    "en",
  );
  expect(mocks.renders.count - before).toBe(0);
});
