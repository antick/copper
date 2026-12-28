import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { NoticeBar } from "@/components/shell/notice";
import { takePdfPage } from "@/features/library/pdf-page-requests";
import { CopperEditor } from "./copper-editor";

const file = (path: string, fileKind: string) => ({
  name: path.split("/").at(-1),
  path,
  kind: "file",
  fileKind,
});
vi.mock("@/features/settings/settings-provider", () => ({
  useSettings: () => ({ wrapping: true, attachmentFolder: "attachments" }),
}));
vi.mock("@/lib/copper", () => ({
  copper: {
    files: {
      read: async (_vault: string, path: string) => [
        "[[report.pdf#page=3]] [[Node.js]] [[lost.pdf]] [[report.pdf#page=7&color=green|colored]]",
        { path, hash: "h", size: 1, mtimeNs: 1 },
      ],
      tree: async () => ({
        name: "",
        path: "",
        kind: "directory",
        children: [
          file("Files/report.pdf", "pdf"),
          file("Node.js.md", "markdown"),
        ],
      }),
    },
    search: { notePathByTitle: async () => null },
  },
}));
afterEach(cleanup);

it("opens files and notes that a wiki link names", async () => {
  const onLink = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CopperEditor
        vaultId="wiki-files"
        path="a.md"
        reading
        onEdit={vi.fn()}
        onLink={onLink}
      />
      <NoticeBar />
    </QueryClientProvider>,
  );
  const user = userEvent.setup();
  // The reader loads when it is first needed.
  await user.click(
    await screen.findByText(
      /report\.pdf/,
      { selector: "a" },
      { timeout: 4000 },
    ),
  );
  await waitFor(() => expect(onLink).toHaveBeenCalledWith("Files/report.pdf"));
  expect(takePdfPage("wiki-files", "Files/report.pdf")).toBe(3);
  // The color of a highlight comes after its page.
  await user.click(screen.getByText("colored", { selector: "a" }));
  await waitFor(() =>
    expect(takePdfPage("wiki-files", "Files/report.pdf")).toBe(7),
  );
  await user.click(screen.getByText("Node.js", { selector: "a" }));
  await waitFor(() => expect(onLink).toHaveBeenCalledWith("Node.js.md"));
  await user.click(screen.getByText("lost.pdf", { selector: "a" }));
  expect(await screen.findByText(/no note named “lost.pdf”/)).toBeVisible();
});
