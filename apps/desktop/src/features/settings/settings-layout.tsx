import { Link, Outlet, useNavigate } from "@tanstack/react-router";
import {
  ChevronLeft,
  FileText,
  Info,
  Keyboard,
  LayoutPanelLeft,
  Palette,
  Search,
  Sparkles,
  TextCursorInput,
  X,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { IconButton } from "@/components/ui/icon-button";
import { Tooltip } from "@/components/ui/tooltip";
import {
  findSettings,
  type SettingEntry,
  showSetting,
} from "@/features/settings/settings-index";
import { guessPlatform } from "@/lib/copper/platform";
import "./settings-search.css";

export const SETTINGS_NAV = [
  { to: "/settings/appearance", label: "Appearance", icon: Palette },
  { to: "/settings/editor", label: "Editor", icon: TextCursorInput },
  { to: "/settings/files", label: "Files & Links", icon: FileText },
  { to: "/settings/workspace", label: "Workspace", icon: LayoutPanelLeft },
  { to: "/settings/search", label: "Search & Indexing", icon: Search },
  { to: "/settings/assistant", label: "Assistant", icon: Sparkles },
  { to: "/settings/hotkeys", label: "Hotkeys", icon: Keyboard },
  { to: "/settings/advanced", label: "About & Diagnostics", icon: Info },
] as const;

export type SettingsPath = (typeof SETTINGS_NAV)[number]["to"];

export function SettingsLayout({
  children,
  overlay = false,
  activeTo,
  onNavigate,
  onClose,
}: {
  children?: ReactNode;
  overlay?: boolean;
  activeTo?: SettingsPath;
  onNavigate?: (to: SettingsPath) => void;
  onClose?: () => void;
}) {
  const navigate = useNavigate();
  const [find, setFind] = useState("");
  const found = findSettings(find);
  function go(entry: SettingEntry) {
    if (overlay) onNavigate?.(entry.page);
    else void navigate({ to: entry.page });
    showSetting(entry.label);
  }

  function closeSettings() {
    if (onClose) {
      onClose();
      return;
    }
    const vaultId = sessionStorage.getItem("copper:active-vault-id");
    if (vaultId) {
      void navigate({ to: "/vault/$vaultId", params: { vaultId } });
      return;
    }
    void navigate({ to: "/welcome" });
  }

  return (
    <main className="copper-settings" data-platform={guessPlatform()}>
      <aside aria-label="Settings categories">
        <div className="copper-settings-title" data-copper-drag-region>
          <div>
            <span className="copper-settings-eyebrow">Copper</span>
            <h1>Settings</h1>
          </div>
          <Tooltip content={overlay ? "Back to notes" : "Close settings"}>
            <IconButton
              label={overlay ? "Back to notes" : "Close settings"}
              onClick={closeSettings}
            >
              {overlay ? (
                <ChevronLeft size={16} strokeWidth={1.75} />
              ) : (
                <X size={16} strokeWidth={1.75} />
              )}
            </IconButton>
          </Tooltip>
        </div>
        <input
          type="search"
          className="copper-settings-find"
          aria-label="Search settings"
          placeholder="Search settings"
          value={find}
          onChange={(event) => setFind(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && found[0]) go(found[0]);
            if (event.key === "Escape" && find) {
              event.stopPropagation();
              setFind("");
            }
          }}
        />
        {find.trim() ? (
          <ul className="copper-settings-found" aria-label="Found settings">
            {found.map((entry) => (
              <li key={`${entry.page}${entry.label}`}>
                <button type="button" onClick={() => go(entry)}>
                  {entry.label}
                  <small>
                    {SETTINGS_NAV.find(({ to }) => to === entry.page)?.label}
                  </small>
                </button>
              </li>
            ))}
            {found.length ? null : <li role="status">No setting matches.</li>}
          </ul>
        ) : null}
        <nav>
          {SETTINGS_NAV.map((item) => {
            const Icon = item.icon;
            if (overlay) {
              return (
                <button
                  key={item.to}
                  type="button"
                  className="copper-settings-nav-item"
                  data-active={activeTo === item.to}
                  onClick={() => onNavigate?.(item.to)}
                >
                  <Icon size={15} strokeWidth={1.75} />
                  <span>{item.label}</span>
                </button>
              );
            }
            return (
              <Link
                key={item.to}
                to={item.to}
                className="copper-settings-nav-item"
                activeProps={{ "data-active": true }}
              >
                <Icon size={15} strokeWidth={1.75} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
        {overlay ? (
          <button
            type="button"
            className="copper-settings-vaults-link"
            onClick={() => {
              onClose?.();
              void navigate({ to: "/welcome" });
            }}
          >
            Open another Vault…
          </button>
        ) : (
          <Link to="/welcome" className="copper-settings-vaults-link">
            Open another Vault…
          </Link>
        )}
      </aside>
      <span
        className="copper-settings-drag-region"
        data-copper-drag-region
        aria-hidden="true"
      />
      <div className="copper-settings-content">{children ?? <Outlet />}</div>
    </main>
  );
}
