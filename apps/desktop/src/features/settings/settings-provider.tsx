import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useState,
} from "react";
import { applyShortcuts } from "@/features/shortcuts/shortcut-store";
import { copper } from "@/lib/copper";
import { editorFont } from "@/lib/copper/editor-typography";
import {
  type CopperSettings,
  defaultSettings,
  normalizeSettings,
} from "@/lib/copper/settings";
import { type ColorThemeId, DEFAULT_LIGHT_THEME } from "@/lib/copper/themes";
import { accentVariables } from "../../../shared/accent-color";
import {
  type OwnTheme,
  ownThemeVariables,
  readOwnThemes,
} from "../../../shared/own-theme";

export type EffectiveTheme = "light" | "dark";

const ACCENT_VARIABLES = Object.keys(accentVariables("#000000", "#ffffff"));
const SYSTEM_DARK_QUERY = "(prefers-color-scheme: dark)";
const SettingsContext = createContext<CopperSettings>(defaultSettings);
const EffectiveThemeContext = createContext<EffectiveTheme>("light");
const EffectiveColorThemeContext =
  createContext<ColorThemeId>(DEFAULT_LIGHT_THEME);

function systemPrefersDark() {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia(SYSTEM_DARK_QUERY).matches
  );
}

export function resolveEffectiveTheme(
  theme: CopperSettings["theme"],
  systemDark: boolean,
): EffectiveTheme {
  if (theme === "system") {
    return systemDark ? "dark" : "light";
  }
  return theme;
}

export function resolveEffectiveColorTheme(
  settings: CopperSettings,
  effectiveTheme: EffectiveTheme,
): ColorThemeId {
  return effectiveTheme === "dark" ? settings.darkTheme : settings.lightTheme;
}

let ownVariables: string[] = [];
/** Puts the colors of a theme that the user made over a built-in one. */
function applyOwnTheme(root: HTMLElement, theme: OwnTheme | undefined) {
  for (const name of ownVariables) root.style.removeProperty(name);
  const values = theme ? ownThemeVariables(theme) : {};
  ownVariables = Object.keys(values);
  for (const [name, value] of Object.entries(values))
    root.style.setProperty(name, value);
}

/** The own theme that is on in a mode. */
export const ownThemeOf = (settings: CopperSettings, mode: EffectiveTheme) =>
  readOwnThemes(settings.ownThemes).find(
    (theme) =>
      theme.mode === mode &&
      theme.id ===
        (mode === "dark" ? settings.ownDarkTheme : settings.ownLightTheme),
  );

const between = (value: number, least: number, most: number) =>
  Math.min(most, Math.max(least, value));

/** Puts the chosen accent over the colors of the theme that is on. */
function applyAccent(root: HTMLElement, accent: string) {
  for (const name of ACCENT_VARIABLES) root.style.removeProperty(name);
  const background = getComputedStyle(root)
    .getPropertyValue("--editor-bg")
    .trim();
  if (accent && /^#[0-9a-f]{6}$/i.test(background))
    for (const [name, value] of Object.entries(
      accentVariables(accent, background),
    ))
      root.style.setProperty(name, value);
  // Drawings that hold colors follow this attribute.
  root.setAttribute("data-accent", accent);
}

export function applySettings(
  settings: CopperSettings,
  systemDark = systemPrefersDark(),
) {
  const root = document.documentElement;
  const effectiveTheme = resolveEffectiveTheme(settings.theme, systemDark);
  const effectiveColorTheme = resolveEffectiveColorTheme(
    settings,
    effectiveTheme,
  );
  root.setAttribute("data-theme", effectiveTheme);
  root.setAttribute("data-color-theme", effectiveColorTheme);
  const own = ownThemeOf(settings, effectiveTheme);
  // An accent is made for the background below it, so the old theme goes first.
  applyOwnTheme(root, undefined);
  applyAccent(root, own ? "" : settings.accentColor);
  applyOwnTheme(root, own);
  if (own) root.setAttribute("data-accent", Object.values(own).join(" "));
  root.toggleAttribute("data-justify", settings.justifyText);
  root.toggleAttribute("data-reduce-motion", settings.reduceMotion);
  root.style.setProperty(
    "--editor-text-width",
    settings.textWidth ? `${between(settings.textWidth, 400, 2000)}px` : "none",
  );
  root.style.setProperty(
    "--code-block-font-size",
    `${between(settings.codeSize, 9, 28)}px`,
  );
  root.style.setProperty("--editor-font-size", `${settings.fontSize}px`);
  root.style.setProperty(
    "--editor-font-family",
    editorFont(settings.fontFamily).family,
  );
  root.style.setProperty("--editor-line-height", String(settings.lineHeight));
  return { effectiveTheme, effectiveColorTheme };
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const query = useQuery({
    queryKey: ["settings"],
    queryFn: () => copper.settings.load(),
  });
  const client = useQueryClient();
  // Only the main window can change settings, and tells the others.
  useEffect(
    () =>
      window.copperDesktop?.on?.("settings:changed", () => {
        void client.invalidateQueries({ queryKey: ["settings"] });
      }),
    [client],
  );
  // Older app-data files can be missing newer preferences.
  const settings = query.data ? normalizeSettings(query.data) : defaultSettings;
  const [systemDark, setSystemDark] = useState(systemPrefersDark);
  const effectiveTheme = resolveEffectiveTheme(settings.theme, systemDark);
  const effectiveColorTheme = resolveEffectiveColorTheme(
    settings,
    effectiveTheme,
  );

  useEffect(() => {
    if (
      settings.theme !== "system" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }
    const media = window.matchMedia(SYSTEM_DARK_QUERY);
    const syncTheme = () => setSystemDark(media.matches);
    syncTheme();
    media.addEventListener("change", syncTheme);
    return () => media.removeEventListener("change", syncTheme);
  }, [settings.theme]);

  useEffect(() => {
    applySettings(settings, systemDark);
  }, [settings, systemDark]);
  useEffect(() => applyShortcuts(settings.shortcuts), [settings.shortcuts]);

  if (query.isPending) {
    return (
      <main className="copper-app-loading" role="status">
        Opening Copper…
      </main>
    );
  }

  return (
    <SettingsContext.Provider value={settings}>
      <EffectiveThemeContext.Provider value={effectiveTheme}>
        <EffectiveColorThemeContext.Provider value={effectiveColorTheme}>
          {children}
        </EffectiveColorThemeContext.Provider>
      </EffectiveThemeContext.Provider>
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  return useContext(SettingsContext);
}

export function useEffectiveTheme() {
  return useContext(EffectiveThemeContext);
}

export function useEffectiveColorTheme() {
  return useContext(EffectiveColorThemeContext);
}

export function useSaveSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (settings: CopperSettings) => copper.settings.save(settings),
    onMutate: async (settings) => {
      await queryClient.cancelQueries({ queryKey: ["settings"] });
      const previous = queryClient.getQueryData<CopperSettings>(["settings"]);
      queryClient.setQueryData(["settings"], normalizeSettings(settings));
      return { previous };
    },
    onError: (_error, _settings, context) => {
      queryClient.setQueryData(["settings"], context?.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["settings"] }),
  });
}
