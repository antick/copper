import { useEffect, useState } from "react";
import { loadVaultImage } from "@/features/editor/load-vault-image";
import { PictureStage } from "@/features/media/picture-stage";

interface ImageState {
  url?: string;
  mimeType?: string;
  error?: string;
}

export function ImageViewer({
  vaultId,
  path,
  pictures = [],
  onOpen,
}: {
  vaultId: string;
  path: string;
  /** Pictures in the same folder, in order. */
  pictures?: readonly string[];
  onOpen?: (path: string) => void;
}) {
  const at = pictures.indexOf(path);
  const [state, setState] = useState<ImageState>({});
  const [dimensions, setDimensions] = useState<string>();
  const filename = path.split("/").at(-1) ?? path;

  useEffect(() => {
    let disposed = false;
    let objectUrl: string | undefined;
    setState({});
    setDimensions(undefined);
    void loadVaultImage(vaultId, path)
      .then(({ url, mimeType }) => {
        if (disposed) {
          URL.revokeObjectURL(url);
          return;
        }
        objectUrl = url;
        setState({ url, mimeType });
      })
      .catch((error: unknown) => {
        if (!disposed) {
          setState({
            error:
              error instanceof Error
                ? error.message
                : "The image could not be opened safely.",
          });
        }
      });
    return () => {
      disposed = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [path, vaultId]);

  if (state.error) {
    return (
      <div className="copper-image-state" role="alert">
        <strong>Couldn’t open {filename}</strong>
        <span>{state.error}</span>
      </div>
    );
  }
  if (!state.url) {
    return (
      <div className="copper-image-state" role="status">
        Opening {filename}…
      </div>
    );
  }
  return (
    <figure className="copper-image-viewer">
      <PictureStage
        url={state.url}
        label={filename}
        onSize={(width, height) => setDimensions(`${width} × ${height}`)}
        onPrevious={
          onOpen && at > 0 ? () => onOpen(pictures[at - 1]) : undefined
        }
        onNext={
          onOpen && at >= 0 && at < pictures.length - 1
            ? () => onOpen(pictures[at + 1])
            : undefined
        }
      />
      <figcaption>
        <strong>{filename}</strong>
        <span>{dimensions ?? state.mimeType}</span>
        <span>Read-only</span>
      </figcaption>
    </figure>
  );
}
