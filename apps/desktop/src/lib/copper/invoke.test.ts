import { afterEach, describe, expect, it, vi } from "vitest";
import { camelizeKeys, copperInvoke } from "@/lib/copper/invoke";

describe("camelizeKeys", () => {
  it("converts command argument names to camelCase", () => {
    expect(
      camelizeKeys({
        vault_id: "abc",
        source_path: "/tmp/img.png",
        attachment_folder: "attachments",
        path: "Inbox/note.md",
      }),
    ).toEqual({
      vaultId: "abc",
      sourcePath: "/tmp/img.png",
      attachmentFolder: "attachments",
      path: "Inbox/note.md",
    });
  });
});

describe("copperInvoke", () => {
  afterEach(() => vi.restoreAllMocks());

  it("rebuilds the error the desktop bridge sent as plain data", async () => {
    if (!window.copperDesktop) throw new Error("no bridge");
    vi.spyOn(window.copperDesktop, "invoke").mockRejectedValue({
      code: "conflict",
      message: "This file changed on disk.",
    });
    const error = await copperInvoke("save_file").catch((cause) => cause);
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({
      code: "conflict",
      message: "This file changed on disk.",
    });
  });
});
