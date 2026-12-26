import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { fileKeys } from "@/features/editor/file-keys";
import { copper } from "@/lib/copper";
import { fileStem } from "@/lib/paths";
import { safeExternalUrl } from "@/lib/safe-url";
import { cardFacts, parseFactCard } from "../../../shared/fact-card";
import "./fact-card.css";

/** The properties of a person, a place or a thing, with a picture. */
export function FactCardView({
  vaultId,
  path,
  source,
  resolve,
  image,
  onOpen,
}: {
  vaultId: string;
  /** The note with the block. */
  path: string;
  source: string;
  resolve: (name: string) => Promise<string | null | undefined>;
  image: (note: string, ref: string) => Promise<string>;
  onOpen: (path: string) => void;
}) {
  const card = useMemo(() => parseFactCard(source), [source]);
  const target = useQuery({
    queryKey: ["vault", vaultId, "notes", ":card", card.note],
    queryFn: async () => (await resolve(card.note)) ?? null,
    enabled: Boolean(card.note),
  });
  const note = card.note ? target.data : path;
  const properties = useQuery({
    queryKey: [...fileKeys.properties(vaultId, note ?? ""), "card"],
    queryFn: () => copper.properties.read(vaultId, note ?? ""),
    enabled: Boolean(note),
  });
  const { picture, rows } = useMemo(
    () => cardFacts(card, properties.data?.values ?? {}),
    [card, properties.data],
  );
  const [shown, setShown] = useState("");
  const load = image;
  // biome-ignore lint/correctness/useExhaustiveDependencies: only another picture needs loading
  useEffect(() => {
    if (!note || !picture) return setShown("");
    const web = safeExternalUrl(picture);
    if (web?.startsWith("https:")) return setShown(web);
    let live = true;
    let url = "";
    load(note, picture).then(
      (next) => {
        url = next;
        if (live) setShown(next);
        else if (next.startsWith("blob:")) URL.revokeObjectURL(next);
      },
      () => live && setShown(""),
    );
    return () => {
      live = false;
      if (url.startsWith("blob:")) URL.revokeObjectURL(url);
    };
  }, [note, picture]);
  const title = fileStem(note ?? card.note);
  return (
    <aside className="copper-fact-card" aria-label={`Facts about ${title}`}>
      {shown ? <img src={shown} alt={title} /> : null}
      {card.note && note ? (
        <button type="button" onClick={() => onOpen(note)}>
          {title}
        </button>
      ) : (
        <strong>{title}</strong>
      )}
      {card.note && target.isSuccess && !note ? (
        <p>There is no note with this name.</p>
      ) : properties.isSuccess && !rows.length ? (
        <p>Add properties to the note, and they show here.</p>
      ) : (
        <dl>
          {rows.map(({ name, value }) => (
            <div key={name}>
              <dt>{name.replace(/[-_]/g, " ")}</dt>
              <dd>
                {value.replace(
                  /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g,
                  (_, to, as) => as ?? to,
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </aside>
  );
}
