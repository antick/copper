import { commandDefinitions, shortcutLabel } from "@/app/commands/registry";
import {
  FORMATTING_SHORTCUTS,
  keyLabel,
  PASTE_PLAIN_KEY,
} from "@/features/editor/markdown-format";
import { isMacPlatform } from "@/lib/platform";

export function HotkeysSettings({ platform }: { platform?: string }) {
  return (
    <table className="copper-hotkey-table">
      <thead>
        <tr>
          <th>Command</th>
          <th>Shortcut</th>
        </tr>
      </thead>
      <tbody>
        {commandDefinitions.map((command) => (
          <tr key={command.id}>
            <td>{command.label}</td>
            <td>{shortcutLabel(command, platform)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Keys that change the text in the Markdown editor. */
export function EditorHotkeys({ platform }: { platform?: string }) {
  const mac = isMacPlatform(platform);
  return (
    <table className="copper-hotkey-table">
      <thead>
        <tr>
          <th>Formatting</th>
          <th>Shortcut</th>
        </tr>
      </thead>
      <tbody>
        {[
          ...FORMATTING_SHORTCUTS,
          { key: PASTE_PLAIN_KEY, label: "Paste as plain text" },
        ].map(({ key, label }) => (
          <tr key={key}>
            <td>{label}</td>
            <td>{keyLabel(key, mac)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
