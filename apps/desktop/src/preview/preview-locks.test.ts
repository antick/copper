import { beforeAll, expect, it } from "vitest";

const invoke = (command: string, args: Record<string, unknown> = {}) =>
  window.copperDesktop?.invoke(command, args) as Promise<never>;
beforeAll(async () => {
  await import("@/preview/mock-desktop");
});

it("refuses changes of locked files as the app does", async () => {
  await invoke("set_lock", { path: "Inbox/quick-thought.md", locked: true });
  const refused = expect.objectContaining({ code: "locked" });
  await expect(
    invoke("save_file", { path: "Inbox/quick-thought.md", contents: "x" }),
  ).rejects.toEqual(refused);
  await expect(invoke("trash_path", { path: "Inbox" })).rejects.toEqual(
    refused,
  );
  await expect(
    invoke("preview_rename", { from: "Inbox", to: "In" }),
  ).rejects.toEqual(refused);
  expect(
    await invoke("read_file", { path: "Inbox/quick-thought.md" }),
  ).toHaveLength(2);
  await invoke("set_lock", { path: "Inbox/quick-thought.md", locked: false });
  await invoke("save_file", { path: "Inbox/quick-thought.md", contents: "x" });
});

it("leaves a locked note as it is in a rename and names it", async () => {
  await invoke("set_lock", { path: "Inbox/copper.md", locked: true });
  const args = {
    from: "Projects/Copper/architecture.md",
    to: "Projects/Copper/plan.md",
  };
  const before = await invoke("read_file", { path: "Inbox/copper.md" });
  const { review } = (await invoke("preview_rename", args)) as {
    review: string;
  };
  expect(await invoke("rename_path", { ...args, review })).toMatchObject({
    locked: ["Inbox/copper.md"],
  });
  expect(await invoke("read_file", { path: "Inbox/copper.md" })).toEqual(
    before,
  );
  await invoke("set_lock", { path: "Inbox/copper.md", locked: false });
});
