import { afterEach, describe, expect, it, vi } from "vitest";
import { queryClient } from "@/app/query-client";
import {
  clearDocumentDraft,
  documentDraftKey,
  keepDocumentDraft,
  readDocumentDraft,
} from "@/features/editor/document-drafts";
import { documentSaveQueue } from "@/features/editor/document-save-queue";
import { fileKeys } from "@/features/editor/file-keys";
import { vaultKeys } from "@/features/vault/queries";
import { copper } from "@/lib/copper";
import {
  type FileSystemEvent,
  flushOpenDocuments,
  handleVaultFileSystemEvent,
  invalidateVaultNoteQueries,
  isRecentVaultGitOperation,
  listenToVaultEvents,
  markCopperSave,
  markVaultGitOperation,
} from "@/lib/copper/events";

const vaultId = "vault";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Vault filesystem invalidation", () => {
  it("reads the locks again when their list changes outside", async () => {
    vi.spyOn(copper.search, "indexFile").mockResolvedValue(undefined);
    vi.spyOn(copper.search, "removeIndexed").mockResolvedValue(undefined);
    const invalidate = vi
      .spyOn(queryClient, "invalidateQueries")
      .mockResolvedValue(undefined);
    for (const type of ["modified", "removed"] as const) {
      invalidate.mockClear();
      await handleVaultFileSystemEvent("v", {
        type,
        path: ".copper/locks.json",
      });
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: ["vault", "v", "locks"],
      });
    }
  });

  it("refreshes Journal only for Journal files changed outside Copper", async () => {
    vi.spyOn(copper.search, "indexFile").mockResolvedValue(undefined);
    const invalidate = vi
      .spyOn(queryClient, "invalidateQueries")
      .mockResolvedValue(undefined);
    const journalKey = { queryKey: ["vault", "journal-vault", "journal"] };
    const entry = ".copper/journal/entries/2026/12/20261220-090000-aaaa.md";

    await handleVaultFileSystemEvent("journal-vault", {
      type: "modified",
      path: "Notes/plan.md",
    });
    expect(invalidate).not.toHaveBeenCalledWith(journalKey);

    await handleVaultFileSystemEvent("journal-vault", {
      type: "modified",
      path: entry,
    });
    expect(invalidate).toHaveBeenCalledWith(journalKey);

    invalidate.mockClear();
    const key = [...journalKey.queryKey, "entries"];
    queryClient.setQueryData(key, [{ path: entry, hash: "saved" }]);
    const read = vi.spyOn(copper.files, "read");
    const revision = { path: entry, mtimeNs: 1, size: 1, hash: "saved" };
    read.mockResolvedValue(["a", revision]);
    markCopperSave("journal-vault", entry);
    await handleVaultFileSystemEvent("journal-vault", {
      type: "modified",
      path: entry,
    });
    expect(invalidate).not.toHaveBeenCalledWith(journalKey);
    read.mockResolvedValue(["b", { ...revision, hash: "external" }]);
    await handleVaultFileSystemEvent("journal-vault", {
      type: "modified",
      path: entry,
    });
    expect(invalidate).toHaveBeenCalledWith(journalKey);
    invalidate.mockClear();
    vi.spyOn(copper.search, "removeIndexed").mockResolvedValue(undefined);
    await handleVaultFileSystemEvent("journal-vault", {
      type: "removed",
      path: entry,
    });
    expect(invalidate).toHaveBeenCalledWith(journalKey);
    queryClient.removeQueries({ queryKey: key });
  });

  it("keeps failed recovery in Vault A from blocking a Vault B operation", async () => {
    const vaultA = "barrier-vault-a";
    const vaultB = "barrier-vault-b";
    const draftKey = documentDraftKey(vaultA, "Failed.md");
    const save = vi.fn().mockRejectedValue(new Error("Disk full"));
    const queue = documentSaveQueue(draftKey, save, 400, vaultA);
    queue.attach();
    queue.schedule("Unsaved A work");
    await expect(queue.flush()).rejects.toThrow("Disk full");
    queue.detach();
    keepDocumentDraft(draftKey, {
      contents: "Unsaved A work",
      baseHash: "original",
    });
    const rename = vi
      .spyOn(copper.files, "rename")
      .mockResolvedValue({ path: "Renamed.md", updated: [], failed: 0 });

    try {
      await flushOpenDocuments(vaultB);
      await expect(
        copper.files.rename(vaultB, "Current.md", "Renamed.md"),
      ).resolves.toMatchObject({ path: "Renamed.md" });
      expect(rename).toHaveBeenCalledWith(vaultB, "Current.md", "Renamed.md");
      await expect(flushOpenDocuments(vaultA)).rejects.toThrow("Disk full");
      await expect(flushOpenDocuments()).rejects.toThrow("Disk full");

      queue.cancel();
      await expect(flushOpenDocuments(vaultA)).rejects.toThrow(
        "Unsaved note drafts remain",
      );
      await expect(flushOpenDocuments()).rejects.toThrow(
        "Unsaved note drafts remain",
      );
      expect(readDocumentDraft(draftKey)).toEqual({
        contents: "Unsaved A work",
        baseHash: "original",
      });
    } finally {
      queue.cancel();
      clearDocumentDraft(draftKey);
    }
  });

  it("marks a recent Git operation window", () => {
    markVaultGitOperation(vaultId);
    expect(isRecentVaultGitOperation(vaultId)).toBe(true);
    expect(isRecentVaultGitOperation("other")).toBe(false);
  });

  it("flushes every subscribed document", async () => {
    const flushed: string[] = [];
    const stop = () => {
      window.removeEventListener("copper:flush-documents", onFlush);
    };
    function onFlush(event: Event) {
      const detail = (
        event as CustomEvent<{ enqueue: (p: Promise<void>) => void }>
      ).detail;
      detail.enqueue(
        Promise.resolve().then(() => {
          flushed.push("note");
        }),
      );
    }
    window.addEventListener("copper:flush-documents", onFlush);
    await flushOpenDocuments();
    stop();
    expect(flushed).toEqual(["note"]);
  });

  it("handles changes that arrive together in one step", async () => {
    // Other tests mark a recent Git operation in the usual Vault.
    const vaultId = "many-changes";
    let send: (event: FileSystemEvent) => void = () => undefined;
    const stop = vi.fn();
    vi.spyOn(
      window.copperDesktop as NonNullable<typeof window.copperDesktop>,
      "on",
    ).mockImplementation((_channel, handler) => {
      send = handler as typeof send;
      return stop;
    });
    const indexFile = vi
      .spyOn(copper.search, "indexFile")
      .mockResolvedValue(undefined);
    const indexFiles = vi
      .spyOn(copper.search, "indexFiles")
      .mockRejectedValueOnce(new Error("busy"))
      .mockResolvedValue(undefined);
    const invalidate = vi
      .spyOn(queryClient, "invalidateQueries")
      .mockResolvedValue(undefined);
    const removed = vi.spyOn(queryClient, "removeQueries");
    const refreshes = () =>
      invalidate.mock.calls.filter(
        ([filter]) =>
          JSON.stringify(filter?.queryKey) ===
          JSON.stringify(vaultKeys.tree(vaultId)),
      ).length;

    const unlisten = await listenToVaultEvents(vaultId);
    for (let index = 0; index < 50; index++)
      send({ type: "modified", path: `${index}.md` });
    send({ type: "renamed", from: "a.md", to: "b.md" });
    send({ type: "removed", path: "c.md" });
    await vi.waitFor(() => expect(refreshes()).toBe(2));
    expect(indexFile.mock.calls).toEqual([[vaultId, "0.md"]]);
    expect(indexFiles).toHaveBeenCalledTimes(1);
    const [, paths] = indexFiles.mock.calls[0];
    expect(paths).toHaveLength(52);
    expect(paths).toEqual(expect.arrayContaining(["1.md", "a.md", "b.md"]));
    // Every open document still reads its own file again.
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: fileKeys.detail(vaultId, "49.md"),
    });
    expect(removed).toHaveBeenCalledWith({
      queryKey: fileKeys.detail(vaultId, "c.md"),
    });
    // An index that is busy does not stop the events after it.
    send({ type: "modified", path: "later.md" });
    await vi.waitFor(() => expect(refreshes()).toBe(3));
    unlisten();
    expect(stop).toHaveBeenCalled();
  });

  it("indexes created and externally modified notes before invalidating scopes", async () => {
    const indexFile = vi
      .spyOn(copper.search, "indexFile")
      .mockResolvedValue(undefined);
    const invalidate = vi
      .spyOn(queryClient, "invalidateQueries")
      .mockResolvedValue(undefined);

    await handleVaultFileSystemEvent(vaultId, {
      type: "created",
      path: "Projects/new.md",
    });
    await handleVaultFileSystemEvent(vaultId, {
      type: "modified",
      path: "Projects/new.md",
    });

    expect(indexFile).toHaveBeenCalledTimes(2);
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: vaultKeys.tree(vaultId),
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ["vault", vaultId, "notes"],
    });
  });

  it("removes deleted index entries before invalidating cached note scopes", async () => {
    const removeIndexed = vi
      .spyOn(copper.search, "removeIndexed")
      .mockResolvedValue(undefined);
    const removeQueries = vi
      .spyOn(queryClient, "removeQueries")
      .mockImplementation(() => undefined);
    const invalidate = vi
      .spyOn(queryClient, "invalidateQueries")
      .mockResolvedValue(undefined);

    await handleVaultFileSystemEvent(vaultId, {
      type: "removed",
      path: "Projects/deleted.md",
    });

    expect(removeIndexed).toHaveBeenCalledWith(vaultId, "Projects/deleted.md");
    expect(removeQueries).toHaveBeenCalledWith({
      queryKey: ["file", vaultId, "Projects/deleted.md"],
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ["vault", vaultId, "notes"],
    });
  });

  it("updates both sides of a rename before invalidating all note scopes", async () => {
    const order: string[] = [];
    vi.spyOn(copper.search, "removeIndexed").mockImplementation(async () => {
      order.push("remove");
    });
    vi.spyOn(copper.search, "indexFile").mockImplementation(async () => {
      order.push("index");
    });
    vi.spyOn(queryClient, "invalidateQueries").mockImplementation(async () => {
      order.push("invalidate");
    });

    await handleVaultFileSystemEvent(vaultId, {
      type: "renamed",
      from: "Projects/old.md",
      to: "Projects/new.md",
    });

    expect(order.slice(0, 3)).toEqual(["remove", "index", "invalidate"]);
  });

  it("invalidates the tree and note-query prefix together", async () => {
    const invalidate = vi
      .spyOn(queryClient, "invalidateQueries")
      .mockResolvedValue(undefined);

    await invalidateVaultNoteQueries(vaultId);

    expect(invalidate).toHaveBeenCalledWith({
      queryKey: vaultKeys.tree(vaultId),
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ["vault", vaultId, "notes"],
    });
  });
});
