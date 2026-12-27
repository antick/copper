import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { createCopperEditor } from "@/features/editor/create-editor";
import { NoteCheck, requestNoteCheck } from "@/features/editor/note-check";
import { vaultKeys } from "@/features/vault/queries";
import { linkTarget } from "../../../shared/vault-links";

it("finds a picture with a # in its name, and tells what is missing", async () => {
  const view = createCopperEditor({
    parent: document.body,
    doc: `![a](${linkTarget("plan #2.png")})\n![b](${linkTarget("plan #3.png")})`,
  });
  const client = new QueryClient();
  client.setQueryData(vaultKeys.tree("v"), {
    name: "",
    path: "",
    kind: "directory",
    children: [
      {
        name: "plan #2.png",
        path: "plan #2.png",
        kind: "file",
        fileKind: "image",
      },
    ],
  });
  render(
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <NoteCheck view={view} vaultId="v" path="n.md" findNote={vi.fn()} />
      </TooltipProvider>
    </QueryClientProvider>,
  );
  act(() => requestNoteCheck());
  expect(await screen.findByText(/“plan #3.png” is not in/)).toBeVisible();
  expect(screen.queryByText(/“plan #2.png”/)).toBeNull();
  view.destroy();
});
