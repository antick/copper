import { Moon, Sun } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { Tooltip } from "@/components/ui/tooltip";
import { useNoteCount } from "@/features/editor/note-count";
import { streak, useWritten } from "@/features/editor/word-goal";
import { FocusStatus } from "@/features/focus/links";
import { GitStatusControl } from "@/features/git/git-status-control";
import {
  useEffectiveTheme,
  useSaveSettings,
  useSettings,
} from "@/features/settings/settings-provider";
import { UpdateStatusControl } from "@/features/updates/update-status";
import { localDay } from "../../../shared/local-day";

function WordGoal({ vaultId, goal }: { vaultId: string; goal: number }) {
  const days = useWritten(vaultId);
  const today = days[localDay()] ?? 0;
  const run = streak(days, goal);
  return (
    <span
      className="copper-note-count"
      title={`${today.toLocaleString()} of ${goal.toLocaleString()} words added today`}
    >
      {today >= goal ? "✓ " : ""}
      {today.toLocaleString()} / {goal.toLocaleString()} today
      {run > 1 ? ` · ${run} days in a row` : ""}
    </span>
  );
}

export function StatusBar({ vaultId }: { vaultId?: string }) {
  const settings = useSettings();
  const effectiveTheme = useEffectiveTheme();
  const save = useSaveSettings();
  const count = useNoteCount();
  const dark = effectiveTheme === "dark";

  return (
    <footer className="copper-status-bar">
      <GitStatusControl vaultId={vaultId} />
      <UpdateStatusControl />
      <span className="copper-header-spacer" data-copper-drag-region />
      {settings.wordGoal > 0 && vaultId ? (
        <WordGoal vaultId={vaultId} goal={settings.wordGoal} />
      ) : null}
      {count ? <span className="copper-note-count">{count}</span> : null}
      <FocusStatus />
      <Tooltip content={dark ? "Light theme" : "Dark theme"}>
        <IconButton
          label="Toggle theme"
          onClick={() =>
            save.mutate({
              ...settings,
              theme: dark ? "light" : "dark",
            })
          }
        >
          {dark ? (
            <Sun size={14} strokeWidth={1.75} />
          ) : (
            <Moon size={14} strokeWidth={1.75} />
          )}
        </IconButton>
      </Tooltip>
    </footer>
  );
}
