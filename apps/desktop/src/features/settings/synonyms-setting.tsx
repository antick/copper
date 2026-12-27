import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  SettingsButton,
  SettingsRow,
} from "@/features/settings/settings-controls";
import { copper } from "@/lib/copper";
import { messageOf } from "@/lib/message-of";

const textOf = (groups: readonly string[][]) =>
  groups.map((group) => group.join(", ")).join("\n");
const groupsOf = (text: string) =>
  text.split("\n").map((line) => line.split(",").map((word) => word.trim()));

/** Words that search treats as one. They are kept in the Vault. */
export function SynonymsSetting({ vaultId }: { vaultId: string }) {
  const client = useQueryClient();
  const key = ["vault", vaultId, "synonyms"];
  const saved = useQuery({
    queryKey: key,
    queryFn: () => copper.search.synonyms(vaultId),
  });
  const [text, setText] = useState("");
  const [status, setStatus] = useState<string>();
  useEffect(() => {
    if (saved.data) setText(textOf(saved.data));
  }, [saved.data]);

  async function save() {
    try {
      const groups = await copper.search.saveSynonyms(vaultId, groupsOf(text));
      client.setQueryData(key, groups);
      await client.invalidateQueries({ queryKey: ["vault", vaultId, "notes"] });
      setText(textOf(groups));
      setStatus("Saved.");
    } catch (cause) {
      setStatus(`Couldn’t save: ${messageOf(cause)}`);
    }
  }

  return (
    <SettingsRow
      label="Words that mean the same"
      description="Write one group on each line, with commas between the words, such as car, automobile. A search for one also finds the others. The groups are saved in this Vault."
      control={
        <div className="copper-synonyms">
          <textarea
            aria-label="Words that mean the same"
            rows={4}
            value={text}
            placeholder="car, automobile"
            onChange={(event) => {
              setText(event.target.value);
              setStatus(undefined);
            }}
          />
          <span>
            <span role="status">{status}</span>
            <SettingsButton
              disabled={!saved.isSuccess || text === textOf(saved.data)}
              onClick={() => void save()}
            >
              Save words
            </SettingsButton>
          </span>
        </div>
      }
    />
  );
}
