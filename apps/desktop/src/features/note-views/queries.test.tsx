import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { NoteListPane } from "@/components/shell/note-list-pane";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useSavedSearchNotes } from "@/features/note-views/queries";
import type { SavedSearch } from "@/lib/copper/saved-searches";

const note = (path: string) => ({
  path,
  title: path,
  snippet: "",
  tags: [],
  properties: {},
  mtimeNs: 1,
});
const NOTES = [note("Trip.md"), note("Templates/Meeting.md")];
vi.mock("@/lib/copper", () => ({
  copper: {
    files: {
      tree: async () => ({
        name: "",
        path: "",
        kind: "directory",
        children: [],
      }),
    },
    search: {
      notes: async (_vault: string, scope: string) =>
        NOTES.filter((item) => scope === "all" || item.path.startsWith(scope)),
      query: async () => NOTES,
      records: async () => NOTES,
    },
  },
}));

const show = (children: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TooltipProvider>{children}</TooltipProvider>
    </QueryClientProvider>,
  );

function View(search: Partial<SavedSearch>) {
  const { data } = useSavedSearchNotes("v", {
    id: "s",
    name: "S",
    query: "",
    view: "table",
    ...search,
  });
  return <p>{data?.map((item) => item.path).join(" ") ?? "loading"}</p>;
}

it("leaves templates out of a view unless it asks for them", async () => {
  show(<View />);
  await screen.findByText("Trip.md");
  show(<View query="meeting" />);
  await screen.findByText("Trip.md Templates/Meeting.md");
  show(
    <View filters={[{ property: "folder", test: "is", value: "Templates" }]} />,
  );
  await screen.findByText("Templates/Meeting.md");
});

it("leaves templates out of All Notes, but not out of their own folder", async () => {
  const all = show(<NoteListPane vaultId="v" scope="all" />);
  await waitFor(() => expect(all.container).toHaveTextContent("Trip.md"));
  expect(all.container).not.toHaveTextContent("Templates/Meeting.md");
  all.unmount();
  const own = show(<NoteListPane vaultId="v" scope="Templates" />);
  await waitFor(() =>
    expect(own.container).toHaveTextContent("Templates/Meeting.md"),
  );
});
