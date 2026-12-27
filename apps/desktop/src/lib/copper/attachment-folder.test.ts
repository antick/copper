import { describe, expect, it } from "vitest";
import {
  normalizeLibraryFolder,
  renameSettingFolders,
  validateAttachmentFolder,
  validateNoteFolder,
} from "./attachment-folder";

describe("attachment folder validation", () => {
  it.each([
    ["/images", "absolute paths"],
    ["../images", "parent traversal"],
    ["images/../outside", "nested parent traversal"],
    ["C:\\images", "Windows absolute paths"],
  ])("rejects %s (%s)", (folder) => {
    const result = validateAttachmentFolder(folder);
    expect(result.valid).toBe(false);
    if (!result.valid) expect(result.message).toBeTruthy();
  });

  it("keeps notes out of Archive, but not out of similar names", () => {
    for (const folder of ["Archive", "Archive/Recaps", "./archive\\PDFs"])
      expect(validateNoteFolder(folder)).toMatchObject({
        valid: false,
        message: expect.stringContaining("outside Archive"),
      });
    for (const folder of ["Archives", "Work/Archive"])
      expect(validateNoteFolder(folder)).toEqual({ valid: true, folder });
    expect(normalizeLibraryFolder("Archive")).toBe("Library/Inbox");
  });

  it("keeps nested folder names with spaces and normalizes separators", () => {
    expect(validateAttachmentFolder("Notes and Images\\Raw Uploads")).toEqual({
      valid: true,
      folder: "Notes and Images/Raw Uploads",
    });
  });

  it.each([
    "COM¹",
    "COM²",
    "COM³",
    "LPT¹",
    "LPT²",
    "LPT³",
    "images/com¹.png",
    "images/lpt³.backup",
  ])("rejects the Windows-reserved device name %s", (folder) => {
    expect(validateAttachmentFolder(folder).valid).toBe(false);
  });

  it.each(["COM0", "COM10", "COM⁴", "LPT10", "COM¹-images"])(
    "accepts the ordinary folder name %s",
    (folder) => {
      expect(validateAttachmentFolder(folder)).toEqual({ valid: true, folder });
    },
  );
});

describe("folders in settings after a rename", () => {
  const settings = {
    attachmentFolder: "Work/attachments",
    libraryFolder: "Work/Library/Inbox",
    templatesFolder: "Work/Templates",
    hiddenFolders: ["Work/Private", "Old"],
  };
  it("follows a folder above them and keeps the old name hidden", () => {
    expect(renameSettingFolders(settings, "Work", "Job")).toEqual({
      attachmentFolder: "Job/attachments",
      libraryFolder: "Job/Library/Inbox",
      templatesFolder: "Job/Templates",
      hiddenFolders: ["Work/Private", "Old", "Job/Private"],
    });
    expect(renameSettingFolders(settings, "Old", "New").hiddenFolders).toEqual([
      "Work/Private",
      "Old",
      "New",
    ]);
  });
  it("follows the Library folder itself", () => {
    expect(
      renameSettingFolders(settings, "Work/Library", "Papers").libraryFolder,
    ).toBe("Papers/Inbox");
  });
  it("follows the attachments folder itself", () => {
    expect(
      renameSettingFolders(settings, "Work/attachments", "Pictures"),
    ).toEqual({ ...settings, attachmentFolder: "Pictures" });
  });
  it("follows the folders of calendars and daily notes, and a template", () => {
    const own = {
      calendarFolder: "Calendar",
      dailyFolder: "Daily",
      dailyTemplate: "Templates/Day.md",
    };
    const renamed = (from: string, to: string) =>
      renameSettingFolders(own, from, to);
    expect(renamed("Calendar", "Planning").calendarFolder).toBe("Planning");
    expect(renamed("Daily", "Notes/Days").dailyFolder).toBe("Notes/Days");
    expect(
      renamed("Templates/Day.md", "Templates/Today.md").dailyTemplate,
    ).toBe("Templates/Today.md");
    expect(renamed("Templates", "Forms").dailyTemplate).toBe("Forms/Day.md");
    // Daily notes can be at the top of the Vault.
    const top = { ...own, dailyFolder: "" };
    expect(renameSettingFolders(top, "Work", "Job")).toBe(top);
  });
  it("saves nothing when no setting names the folder", () => {
    expect(renameSettingFolders(settings, "Wor", "Job")).toBe(settings);
    expect(renameSettingFolders(settings, "Trips/a.md", "Trips/b.md")).toBe(
      settings,
    );
  });
});
