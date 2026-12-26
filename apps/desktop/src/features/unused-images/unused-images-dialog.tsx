import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { showNotice } from "@/components/shell/notice";
import { useVaultImage } from "@/features/editor/use-vault-image";
import { SettingsButton } from "@/features/settings/settings-controls";
import { SettingsDialog } from "@/features/settings/settings-dialog";
import { copper } from "@/lib/copper";
import { flushOpenDocuments } from "@/lib/copper/events";
import { fileName } from "@/lib/paths";
import type { UnusedImage } from "../../../shared/unused-image";
import "./unused-images.css";

const SHOW_EVENT = "copper:unused-images";
export const showUnusedImages = () =>
  window.dispatchEvent(new Event(SHOW_EVENT));

const countOf = (count: number) =>
  `${count} ${count === 1 ? "image" : "images"}`;
const messageOf = (cause: unknown) =>
  cause instanceof Error ? cause.message : String(cause);

export function fileSize(bytes: number) {
  if (bytes < 1000) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let size = bytes / 1000;
  let unit = 0;
  while (size >= 999.5 && unit < units.length - 1) {
    size /= 1000;
    unit++;
  }
  return `${size < 10 ? size.toFixed(1) : Math.round(size)} ${units[unit]}`;
}

/** Lists images that nothing shows, and moves chosen ones to the Trash. */
export function UnusedImagesDialog({ vaultId }: { vaultId: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(SHOW_EVENT, show);
    return () => window.removeEventListener(SHOW_EVENT, show);
  }, []);
  return (
    <SettingsDialog
      title="Unused images"
      description="Images that no note, board, sketch, Journal entry or issue in this Vault names."
      open={open}
      onOpenChange={setOpen}
    >
      {open ? (
        <UnusedImages vaultId={vaultId} onClose={() => setOpen(false)} />
      ) : null}
    </SettingsDialog>
  );
}

function UnusedImages({
  vaultId,
  onClose,
}: {
  vaultId: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["vault", vaultId, "unused-images"],
    queryFn: async () => {
      // An image that was added a moment ago is in a note that is not saved.
      await flushOpenDocuments(vaultId);
      return copper.files.unusedImages(vaultId);
    },
    gcTime: 0,
    staleTime: 0,
    retry: false,
  });
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const images = query.data ?? [];
  const chosen = images.filter(({ path }) => !left.has(path));
  const size = chosen.reduce((sum, image) => sum + image.size, 0);

  async function trash() {
    setBusy(true);
    setError(undefined);
    try {
      await flushOpenDocuments(vaultId);
      const { trashed, kept } = await copper.files.trashUnusedImages(
        vaultId,
        chosen.map(({ path }) => path),
      );
      await queryClient.invalidateQueries({ queryKey: ["vault", vaultId] });
      showNotice({
        text: `Moved ${countOf(trashed.length)} to the Trash.${
          kept.length
            ? ` ${countOf(kept.length)} ${kept.length === 1 ? "is" : "are"} in use now and stayed.`
            : ""
        }`,
      });
      onClose();
    } catch (cause) {
      setError(messageOf(cause));
      setAsking(false);
      setBusy(false);
      void query.refetch();
    }
  }

  if (query.isPending || query.isFetching)
    return (
      <p className="copper-empty" role="status">
        Looking through the Vault…
      </p>
    );
  if (query.isError)
    return (
      <p className="copper-empty" role="alert">
        Couldn’t check the images: {messageOf(query.error)}
      </p>
    );
  if (!images.length)
    return <p className="copper-empty">Every image is in use.</p>;
  return (
    <div className="copper-unused-images">
      <label className="copper-unused-all">
        <input
          type="checkbox"
          checked={!left.size}
          disabled={busy}
          onChange={() =>
            setLeft(
              left.size ? new Set() : new Set(images.map(({ path }) => path)),
            )
          }
        />
        {countOf(images.length)}
      </label>
      <ul>
        {images.map((image) => (
          <li key={image.path}>
            <label>
              <input
                type="checkbox"
                checked={!left.has(image.path)}
                disabled={busy}
                onChange={() => {
                  const next = new Set(left);
                  if (!next.delete(image.path)) next.add(image.path);
                  setLeft(next);
                  setAsking(false);
                }}
              />
              <Thumbnail vaultId={vaultId} image={image} />
              <span>
                {fileName(image.path)}
                <small>{image.path}</small>
              </span>
              <span>{fileSize(image.size)}</span>
            </label>
          </li>
        ))}
      </ul>
      {error ? <p role="alert">{error}</p> : null}
      <footer>
        <p role="status">
          {asking
            ? `Move ${countOf(chosen.length)} to the Trash? You can put them back from there.`
            : `${countOf(chosen.length)} chosen, ${fileSize(size)}`}
        </p>
        <button
          type="button"
          className="copper-text-button"
          disabled={busy}
          onClick={() => (asking ? setAsking(false) : onClose())}
        >
          Cancel
        </button>
        <SettingsButton
          type="button"
          disabled={busy || !chosen.length}
          onClick={() => (asking ? void trash() : setAsking(true))}
        >
          {busy ? "Moving…" : asking ? "Move to Trash" : "Move to Trash…"}
        </SettingsButton>
      </footer>
    </div>
  );
}

function Thumbnail({
  vaultId,
  image,
}: {
  vaultId: string;
  image: UnusedImage;
}) {
  const { url } = useVaultImage(vaultId, image.path);
  return url ? <img src={url} alt="" loading="lazy" /> : <i aria-hidden />;
}
