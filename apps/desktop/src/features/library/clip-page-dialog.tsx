import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { attachmentPlace } from "@/features/editor/attachment-place";
import { forgetReadingPlace } from "@/features/library/reading-place";
import { SettingsButton } from "@/features/settings/settings-controls";
import { SettingsDialog } from "@/features/settings/settings-dialog";
import { useSettings } from "@/features/settings/settings-provider";
import { requestApp } from "@/lib/app-requests";
import { copper } from "@/lib/copper";
import { localDay } from "../../../shared/local-day";
import type { WebClipResult } from "../../../shared/web-clip";
import "@/features/file-tree/file-name-dialog.css";

/** People often copy an address without its start. */
const withProtocol = (address: string) =>
  /^[a-z][a-z\d+.-]*:/i.test(address) && !/^[^/]+:\d+(\/|$)/.test(address)
    ? address
    : `https://${address}`;

/** The same page has the same key, whatever a link adds to count visits. */
export function pageKey(address: string): string {
  try {
    const url = new URL(address);
    for (const name of [...url.searchParams.keys()])
      if (/^(utm_|fbclid$|gclid$|ref$|mc_)/i.test(name))
        url.searchParams.delete(name);
    url.searchParams.sort();
    return `${url.host.replace(/^www\./, "")}${url.pathname.replace(/\/+$/, "")}${url.search}`;
  } catch {
    return "";
  }
}

const STEPS = {
  page: "Downloading the page…",
  save: "Saving the note and its pictures…",
};

/** Saves the article of a web page as a note in the Library. */
export function ClipPageDialog({
  vaultId,
  onSaved,
  onClose,
}: {
  vaultId: string;
  onSaved: (result: WebClipResult) => Promise<void>;
  onClose: () => void;
}) {
  const { libraryFolder, attachmentFolder } = useSettings();
  const [address, setAddress] = useState("");
  const [pictures, setPictures] = useState(true);
  const [step, setStep] = useState<keyof typeof STEPS>();
  const [error, setError] = useState<string | null>(null);
  const request = useRef<string | null>(null);
  const field = useRef<HTMLInputElement>(null);

  const cancel = useCallback(() => {
    const id = request.current;
    request.current = null;
    if (id) void copper.library.cancelClip(id);
  }, []);
  useEffect(() => cancel, [cancel]);

  const clipped = useQuery({
    queryKey: ["vault", vaultId, "notes", ":clips"],
    queryFn: () => copper.search.records(vaultId),
  });
  const wanted = pageKey(withProtocol(address.trim()));
  const known = wanted
    ? clipped.data?.find(
        ({ properties }) => pageKey(String(properties.source ?? "")) === wanted,
      )
    : undefined;

  async function clip() {
    const id = crypto.randomUUID();
    request.current = id;
    const canceled = () => request.current !== id;
    setError(null);
    setStep("page");
    try {
      const page = await copper.library.fetchPage(
        vaultId,
        id,
        withProtocol(address.trim()),
      );
      if (canceled()) return;
      // The reader is large, so it loads when it is first needed.
      const { clipPage } = await import("@/features/library/clip-page");
      const note = clipPage(page, localDay());
      if (canceled()) return;
      setStep("save");
      const saved = await copper.library.saveClip(vaultId, id, {
        ...note,
        pictures: pictures ? note.pictures : [],
        folder: libraryFolder,
        attachmentFolder: attachmentPlace(attachmentFolder, "Web pages.md"),
      });
      // The name can be of a page that is gone, with a place in it.
      forgetReadingPlace(vaultId, saved.path);
      // It was too late to cancel, so show what was saved.
      request.current = null;
      await onSaved(saved);
      onClose();
    } catch (cause) {
      if (canceled()) return;
      request.current = null;
      setStep(undefined);
      setError(
        cause instanceof Error ? cause.message : "Couldn’t clip the page.",
      );
    }
  }

  function close() {
    cancel();
    onClose();
  }

  return (
    <SettingsDialog
      title="Clip web page"
      description={`Saves the article as a note in ${libraryFolder}, without menus and ads.`}
      open
      initialFocusRef={field}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <form
        className="copper-file-name-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (address.trim() && !step) void clip();
        }}
      >
        <div className="copper-file-name-field">
          <label htmlFor="copper-clip-address">Web address</label>
          <input
            id="copper-clip-address"
            ref={field}
            inputMode="url"
            placeholder="https://"
            spellCheck={false}
            value={address}
            readOnly={Boolean(step)}
            aria-describedby={error ? "copper-clip-error" : undefined}
            aria-invalid={error ? true : undefined}
            onChange={(event) => {
              setAddress(event.target.value);
              setError(null);
            }}
          />
        </div>
        {known && !step ? (
          <p role="status" className="copper-clip-known">
            You saved this page before, in “{known.title}”.{" "}
            <button
              type="button"
              className="copper-text-button"
              onClick={() => {
                requestApp("open-note", { path: known.path });
                close();
              }}
            >
              Open it
            </button>
          </p>
        ) : null}
        <label className="copper-clip-pictures">
          <input
            type="checkbox"
            checked={pictures}
            disabled={Boolean(step)}
            onChange={(event) => setPictures(event.target.checked)}
          />
          Save its pictures too
        </label>
        <p role="status" className="copper-clip-status">
          {step ? STEPS[step] : ""}
        </p>
        {error ? (
          <p role="alert" id="copper-clip-error">
            {error}
          </p>
        ) : null}
        <footer>
          <button type="button" className="copper-text-button" onClick={close}>
            Cancel
          </button>
          <SettingsButton
            type="submit"
            disabled={Boolean(step) || !address.trim()}
          >
            {known ? "Clip again" : "Clip page"}
          </SettingsButton>
        </footer>
      </form>
    </SettingsDialog>
  );
}
