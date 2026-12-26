import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  SettingsButton,
  SettingsRow,
  SettingsSection,
  SettingsStatus,
} from "@/features/settings/settings-controls";
import { copper } from "@/lib/copper";

const KEY = ["terminal-command"];

/** Adds the `copper` command, for scripts and AI agents on this computer. */
export function TerminalCommandSetting() {
  const queryClient = useQueryClient();
  const state = useQuery({
    queryKey: KEY,
    queryFn: () => copper.system.terminalCommand(),
  });
  const change = useMutation({
    mutationFn: (action: "add" | "remove") =>
      copper.system.terminalCommand(action),
    onSuccess: (next) => queryClient.setQueryData(KEY, next),
  });
  if (!state.data?.supported) return null;
  const { added, name, path } = state.data;
  return (
    <SettingsSection title="Command line">
      <SettingsRow
        label={`The ${name} command`}
        description="Search, read and add notes, issues, Journal entries and boards from a terminal, a script or an AI agent on this computer. It never deletes files."
        control={
          <div className="copper-capture-setting">
            {added ? <code>{name} help</code> : null}
            <SettingsButton
              disabled={change.isPending}
              aria-label={`${added ? "Remove" : "Add"} the ${name} command`}
              onClick={() => change.mutate(added ? "remove" : "add")}
            >
              {added ? "Remove" : "Add"}
            </SettingsButton>
            {change.error ? (
              <SettingsStatus tone="error">
                {change.error.message}
              </SettingsStatus>
            ) : added && change.isSuccess ? (
              <SettingsStatus>
                Added as {path}. If your terminal can’t find it, add that folder
                to your PATH.
              </SettingsStatus>
            ) : null}
          </div>
        }
      />
    </SettingsSection>
  );
}
