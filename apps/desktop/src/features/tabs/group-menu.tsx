import * as ContextMenu from "@radix-ui/react-context-menu";
import { type ReactElement, useState } from "react";
import { SettingsButton } from "@/features/settings/settings-controls";
import { SettingsDialog } from "@/features/settings/settings-dialog";
import { groupColors, type TabGroup } from "../../../shared/tab-group";

export function GroupMenu({
  group,
  groups,
  change,
  close,
  newWindow,
  children,
}: {
  group?: TabGroup;
  groups: TabGroup[];
  change: (next?: TabGroup) => void;
  close?: { tab: () => void; others?: () => void; right?: () => void };
  newWindow?: () => void;
  children: ReactElement;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [color, setColor] = useState<TabGroup["color"]>("blue");
  const taken = groups.some((g) => g.name === name.trim());
  return (
    <>
      <ContextMenu.Root>
        <ContextMenu.Trigger asChild>{children}</ContextMenu.Trigger>
        <ContextMenu.Portal>
          <ContextMenu.Content className="copper-menu">
            {close ? (
              <>
                <ContextMenu.Item
                  className="copper-menu-item"
                  onSelect={close.tab}
                >
                  Close
                </ContextMenu.Item>
                <ContextMenu.Item
                  className="copper-menu-item"
                  disabled={!close.others}
                  onSelect={close.others}
                >
                  Close others
                </ContextMenu.Item>
                <ContextMenu.Item
                  className="copper-menu-item"
                  disabled={!close.right}
                  onSelect={close.right}
                >
                  Close tabs to the right
                </ContextMenu.Item>
                <ContextMenu.Separator className="copper-menu-separator" />
              </>
            ) : null}
            {newWindow ? (
              <ContextMenu.Item
                className="copper-menu-item"
                onSelect={newWindow}
              >
                Move to a new window
              </ContextMenu.Item>
            ) : null}
            <ContextMenu.Item
              className="copper-menu-item"
              onSelect={() => {
                setName("");
                setOpen(true);
              }}
            >
              New tab group…
            </ContextMenu.Item>
            {groups
              .filter((g) => g.name !== group?.name)
              .map((g) => (
                <ContextMenu.Item
                  key={g.name}
                  className="copper-menu-item"
                  onSelect={() => change({ ...g, collapsed: false })}
                >
                  Add to {g.name}
                </ContextMenu.Item>
              ))}
            {group && (
              <ContextMenu.Item
                className="copper-menu-item"
                onSelect={() => change()}
              >
                Remove from group
              </ContextMenu.Item>
            )}
          </ContextMenu.Content>
        </ContextMenu.Portal>
      </ContextMenu.Root>
      {open && (
        <SettingsDialog
          title="New tab group"
          description="Group related tabs in this pane."
          open
          onOpenChange={setOpen}
        >
          <form
            className="copper-file-name-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim() && !taken) {
                change({ name: name.trim(), color, collapsed: false });
                setOpen(false);
              }
            }}
          >
            <label className="copper-file-name-field">
              Group name
              <input
                value={name}
                maxLength={48}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <div>
              {groupColors.map((c) => (
                <button
                  type="button"
                  key={c}
                  aria-pressed={color === c}
                  className="copper-tab-group"
                  style={{
                    color: `var(--pill-${c}-fg)`,
                    background: `var(--pill-${c}-bg)`,
                  }}
                  onClick={() => setColor(c)}
                >
                  {c}
                </button>
              ))}
            </div>
            {taken && <p role="alert">This group already exists.</p>}
            <footer>
              <button
                className="copper-text-button"
                type="button"
                onClick={() => setOpen(false)}
              >
                Cancel
              </button>
              <SettingsButton type="submit" disabled={!name.trim() || taken}>
                Create group
              </SettingsButton>
            </footer>
          </form>
        </SettingsDialog>
      )}
    </>
  );
}
