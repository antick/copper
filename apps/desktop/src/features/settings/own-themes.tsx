import { Pencil, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import {
  SettingsButton,
  SettingsSection,
} from "@/features/settings/settings-controls";
import { SettingsDialog } from "@/features/settings/settings-dialog";
import {
  applySettings,
  useEffectiveTheme,
  useSaveSettings,
  useSettings,
} from "@/features/settings/settings-provider";
import type { CopperSettings } from "@/lib/copper/settings";
import { BUILT_IN_THEMES } from "@/lib/copper/themes";
import {
  type OwnTheme,
  readOwnThemes,
  readsWell,
} from "../../../shared/own-theme";
import "./own-themes.css";

const COLORS = [
  ["background", "Background"],
  ["sidebar", "Sidebar"],
  ["text", "Text"],
  ["accent", "Accent"],
] as const;

const choose = (
  settings: CopperSettings,
  mode: OwnTheme["mode"],
  id: string,
): CopperSettings =>
  mode === "dark"
    ? { ...settings, ownDarkTheme: id }
    : { ...settings, ownLightTheme: id };

/** Turns a theme off in both modes. Its mode can have changed. */
const without = (settings: CopperSettings, id: string): CopperSettings => ({
  ...settings,
  ownLightTheme: settings.ownLightTheme === id ? "" : settings.ownLightTheme,
  ownDarkTheme: settings.ownDarkTheme === id ? "" : settings.ownDarkTheme,
});

/** Themes that the user makes from four colors. */
export function OwnThemes() {
  const settings = useSettings();
  const save = useSaveSettings();
  const mode = useEffectiveTheme();
  const [editing, setEditing] = useState<OwnTheme>();
  const themes = readOwnThemes(settings.ownThemes);

  function start() {
    const base =
      BUILT_IN_THEMES.find(
        ({ id }) =>
          id === (mode === "dark" ? settings.darkTheme : settings.lightTheme),
      ) ?? BUILT_IN_THEMES[0];
    setEditing({
      id: crypto.randomUUID(),
      name: "",
      mode,
      background: base.preview.surface,
      sidebar: base.preview.background,
      text: base.preview.text,
      accent: base.preview.accent,
    });
  }
  function keep(theme: OwnTheme) {
    save.mutate({
      ...choose(without(settings, theme.id), theme.mode, theme.id),
      theme:
        settings.theme === "system" && mode === theme.mode
          ? "system"
          : theme.mode,
      ownThemes: JSON.stringify([
        ...themes.filter(({ id }) => id !== theme.id),
        theme,
      ]),
    });
    setEditing(undefined);
  }
  function remove(theme: OwnTheme) {
    save.mutate({
      ...without(settings, theme.id),
      ownThemes: JSON.stringify(themes.filter(({ id }) => id !== theme.id)),
    });
    setEditing(undefined);
  }
  return (
    <SettingsSection
      title="Your themes"
      description="Choose four colors, and Copper works out the rest. A theme of yours takes the place of the light or dark theme above."
    >
      <div className="copper-own-themes">
        {themes.map((theme) => {
          const on =
            theme.id ===
            (theme.mode === "dark"
              ? settings.ownDarkTheme
              : settings.ownLightTheme);
          return (
            <div key={theme.id} data-selected={on || undefined}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() =>
                  save.mutate(choose(settings, theme.mode, on ? "" : theme.id))
                }
              >
                <span
                  className="copper-own-theme-colors"
                  style={{
                    background: `linear-gradient(90deg, ${theme.sidebar} 34%, ${theme.background} 34%)`,
                    color: theme.text,
                  }}
                  aria-hidden="true"
                >
                  Aa <i style={{ background: theme.accent }} />
                </span>
                <span>
                  {theme.name || "Theme without a name"}
                  <small>
                    {theme.mode === "dark" ? "Dark" : "Light"}
                    {on ? " · in use" : ""}
                  </small>
                </span>
              </button>
              <button
                type="button"
                aria-label={`Edit ${theme.name || "this theme"}`}
                onClick={() => setEditing(theme)}
              >
                <Pencil size={14} strokeWidth={1.75} />
              </button>
            </div>
          );
        })}
        <button type="button" className="copper-own-theme-new" onClick={start}>
          <Plus size={14} aria-hidden /> New theme
        </button>
      </div>
      {editing ? (
        <ThemeEditor
          theme={editing}
          known={themes.some(({ id }) => id === editing.id)}
          settings={settings}
          onSave={keep}
          onRemove={remove}
          onClose={() => setEditing(undefined)}
        />
      ) : null}
    </SettingsSection>
  );
}

/** Shows the colors in the whole window while they change. */
function ThemeEditor({
  theme,
  known,
  settings,
  onSave,
  onRemove,
  onClose,
}: {
  theme: OwnTheme;
  known: boolean;
  settings: CopperSettings;
  onSave: (theme: OwnTheme) => void;
  onRemove: (theme: OwnTheme) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(theme);
  useEffect(() => {
    applySettings({
      ...choose(settings, draft.mode, draft.id),
      theme: draft.mode,
      ownThemes: JSON.stringify([draft]),
    });
    return () => {
      applySettings(settings);
    };
  }, [draft, settings]);
  return (
    <SettingsDialog
      open
      title={known ? "Edit theme" : "New theme"}
      description="The window shows the colors while you choose them."
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <form
        className="copper-file-name-form"
        onSubmit={(event) => {
          event.preventDefault();
          onSave({ ...draft, name: draft.name.trim() || "My theme" });
        }}
      >
        <label className="copper-file-name-field">
          Name
          <input
            value={draft.name}
            maxLength={40}
            onChange={({ target }) =>
              setDraft({ ...draft, name: target.value })
            }
          />
        </label>
        <fieldset className="copper-own-theme-mode">
          <legend>Use it in</legend>
          {(["light", "dark"] as const).map((mode) => (
            <label key={mode}>
              <input
                type="radio"
                name="own-theme-mode"
                checked={draft.mode === mode}
                onChange={() => setDraft({ ...draft, mode })}
              />
              {mode === "dark" ? "Dark mode" : "Light mode"}
            </label>
          ))}
        </fieldset>
        <div className="copper-own-theme-fields">
          {COLORS.map(([name, label]) => (
            <label key={name}>
              <input
                type="color"
                value={draft[name]}
                onChange={({ target }) =>
                  setDraft({ ...draft, [name]: target.value })
                }
              />
              {label}
            </label>
          ))}
        </div>
        {readsWell(draft) ? null : (
          <p role="status" className="copper-own-theme-warning">
            The text is hard to read on these colors. Make the text or the
            backgrounds darker or lighter.
          </p>
        )}
        <footer>
          {known ? (
            <button
              type="button"
              className="copper-text-button"
              onClick={() => onRemove(theme)}
            >
              Delete theme
            </button>
          ) : null}
          <button
            type="button"
            className="copper-text-button"
            onClick={onClose}
          >
            Cancel
          </button>
          <SettingsButton type="submit">Save theme</SettingsButton>
        </footer>
      </form>
    </SettingsDialog>
  );
}
