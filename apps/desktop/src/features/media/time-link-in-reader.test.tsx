import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CopperEditor } from "@/features/editor/copper-editor";

const NOTE =
  "Intro\n\n# Talks\n\n![[Talk.webm]]\n\n# Text\n\n[0:05](Talk.webm#t=5) We start.\n";
const file = (path: string, fileKind: string) => ({
  name: path,
  path,
  kind: "file",
  fileKind,
});
vi.mock("@/features/settings/settings-provider", () => ({
  useSettings: () => ({ wrapping: true, attachmentFolder: "attachments" }),
}));
vi.mock("@/lib/copper", async (original) => ({
  ...(await original<object>()),
  copper: {
    files: {
      read: async (_vault: string, path: string) => [
        NOTE,
        { path, hash: "h", size: 1, mtimeNs: 1 },
      ],
      tree: async () => ({
        name: "",
        path: "",
        kind: "directory",
        children: [file("a.md", "markdown"), file("Talk.webm", "audio")],
      }),
      locks: async () => [],
    },
    search: { notePathByTitle: async () => null },
  },
}));
afterEach(() => vi.restoreAllMocks());

it("plays the player of the reading view, not the one of the editor under it", async () => {
  const play = vi
    .spyOn(HTMLMediaElement.prototype, "play")
    .mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, "readyState", "get").mockReturnValue(4);
  const { container } = render(
    <QueryClientProvider client={new QueryClient()}>
      <CopperEditor
        vaultId="v"
        path="a.md"
        reading
        onEdit={vi.fn()}
        onLink={vi.fn()}
      />
    </QueryClientProvider>,
  );
  const players = () => [
    ...container.querySelectorAll<HTMLMediaElement>("audio, video"),
  ];
  await waitFor(() => expect(players()).toHaveLength(2), { timeout: 8000 });
  const shown = container.querySelector(".read-scroll :is(audio, video)");
  fireEvent.click(await screen.findByLabelText("Toggle section Talks"));
  const link = [
    ...container.querySelectorAll<HTMLElement>(".read-scroll a"),
  ].find(({ textContent }) => textContent === "0:05");
  fireEvent.click(link as HTMLElement);
  await waitFor(() => expect(play).toHaveBeenCalled());
  expect(play.mock.contexts).toEqual([shown]);
  expect(container.querySelector(".reader-section[hidden]")).toBeNull();
});
