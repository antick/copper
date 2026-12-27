import { X } from "lucide-react";
import type React from "react";
import { Fragment, useEffect, useRef, useState } from "react";
import { LockMark } from "@/features/locks/lock-bar";
import type { TabGroup } from "../../../shared/tab-group";
import { GroupMenu } from "./group-menu";

export function tabDropEdge(
  clientX: number,
  rect: { left: number; width: number },
): "before" | "after" {
  return clientX < rect.left + rect.width / 2 ? "before" : "after";
}

export interface WorkspaceTab {
  id: string;
  label: string;
  /** Folder that tells tabs with the same name apart. */
  detail?: string;
  preview?: boolean;
  locked?: boolean;
  group?: TabGroup;
  onGroup?: (path: string, group?: TabGroup, toggle?: boolean) => void;
  /** Moves the tab to a window of its own. */
  onNewWindow?: () => void;
}

export function TabStrip({
  tabs,
  activeId,
  ariaLabel = "Open notes",
  onActivate,
  onPin,
  onClose,
  onReorder,
  dragType,
  onDropTab,
  onCloseMany,
}: {
  tabs: WorkspaceTab[];
  activeId?: string;
  ariaLabel?: string;
  onActivate: (id: string) => void;
  onPin: (id: string) => void;
  onClose: (id: string) => void;
  onReorder?: (from: number, to: number) => void;
  /** Drag data type that carries a tab id between strips, e.g. editor panes. */
  dragType?: string;
  /** A tab from another strip with the same `dragType` was dropped before `index`. */
  onDropTab?: (id: string, index: number) => void;
  /** Closes the other tabs, or the ones after a tab. */
  onCloseMany?: (id: string, which: "others" | "right") => void;
}) {
  const activeRef = useRef<HTMLButtonElement>(null);
  const draggedIndex = useRef<number | null>(null);
  const [dropHint, setDropHint] = useState<{
    id: string;
    edge: "before" | "after";
  } | null>(null);
  const [dropAtEnd, setDropAtEnd] = useState(false);
  const accepts = (event: React.DragEvent) =>
    draggedIndex.current != null
      ? Boolean(onReorder)
      : Boolean(
          dragType &&
            onDropTab &&
            event.dataTransfer?.types?.includes(dragType),
        );
  // A tab that moves to another strip is removed before its dragend fires, so
  // React never sees that event, and a strip's drop handler stops the drop from
  // bubbling. Listen in the capture phase and clear on the next task, after
  // every strip's handlers for this drop or drag end have run.
  useEffect(() => {
    let timer: number | undefined;
    const clear = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        draggedIndex.current = null;
        setDropHint(null);
        setDropAtEnd(false);
      });
    };
    window.addEventListener("drop", clear, true);
    window.addEventListener("dragend", clear, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("drop", clear, true);
      window.removeEventListener("dragend", clear, true);
    };
  }, []);
  const dropForeign = (event: React.DragEvent, index: number) => {
    const id = dragType ? event.dataTransfer?.getData(dragType) : "";
    if (id && onDropTab) onDropTab(id, index);
  };
  useEffect(() => {
    if (!activeId) return;
    activeRef.current?.scrollIntoView?.({
      block: "nearest",
      inline: "nearest",
    });
  }, [activeId]);

  const groups = Array.from(
    new Map(
      tabs.flatMap((t) => (t.group ? [[t.group.name, t.group] as const] : [])),
    ).values(),
  );
  return (
    <div
      className="copper-tab-strip"
      role="tablist"
      aria-label={ariaLabel}
      data-copper-drag-region
      data-drop-end={dropAtEnd || undefined}
      onDragOver={(event) => {
        if (event.target !== event.currentTarget || !accepts(event)) return;
        event.preventDefault();
        setDropHint(null);
        setDropAtEnd(true);
      }}
      onDragLeave={(event) => {
        if (event.target === event.currentTarget) setDropAtEnd(false);
      }}
      onDrop={(event) => {
        setDropAtEnd(false);
        if (event.target !== event.currentTarget || !accepts(event)) return;
        event.preventDefault();
        if (draggedIndex.current != null) {
          onReorder?.(draggedIndex.current, tabs.length - 1);
          draggedIndex.current = null;
        } else dropForeign(event, tabs.length);
      }}
    >
      {tabs.map((tab, index) => {
        const active = tab.id === activeId;
        const group = tab.group;
        const first = group && tabs[index - 1]?.group?.name !== group.name;
        const button = (
          <button
            key={tab.id}
            ref={active ? activeRef : undefined}
            type="button"
            role="tab"
            aria-selected={active}
            aria-label={`${tab.label}${tab.detail ? ` in ${tab.detail}` : ""}${tab.locked ? ", locked" : ""}, press Delete to close`}
            className="copper-tab"
            style={
              group
                ? { boxShadow: `inset 0 -2px var(--pill-${group.color}-fg)` }
                : undefined
            }
            data-active={active}
            data-preview={tab.preview}
            tabIndex={active ? 0 : -1}
            draggable={Boolean(onReorder || onDropTab)}
            data-drop-edge={dropHint?.id === tab.id ? dropHint.edge : undefined}
            onDragStart={(event) => {
              draggedIndex.current = index;
              if (dragType && event.dataTransfer) {
                event.dataTransfer.setData(dragType, tab.id);
                event.dataTransfer.effectAllowed = "move";
              }
            }}
            onDragOver={(event) => {
              if (!accepts(event)) return;
              event.preventDefault();
              setDropAtEnd(false);
              const rect = event.currentTarget.getBoundingClientRect();
              setDropHint({
                id: tab.id,
                edge: tabDropEdge(event.clientX, rect),
              });
            }}
            onDragLeave={() => setDropHint(null)}
            onDragEnd={() => {
              draggedIndex.current = null;
              setDropHint(null);
              setDropAtEnd(false);
            }}
            onDrop={(event) => {
              if (!accepts(event)) return;
              event.preventDefault();
              event.stopPropagation();
              if (draggedIndex.current != null)
                onReorder?.(draggedIndex.current, index);
              else {
                const rect = event.currentTarget.getBoundingClientRect();
                dropForeign(
                  event,
                  tabDropEdge(event.clientX, rect) === "after"
                    ? index + 1
                    : index,
                );
              }
              draggedIndex.current = null;
              setDropHint(null);
            }}
            onClick={(event) => {
              const target = event.target as HTMLElement;
              if (target.closest("[data-tab-close]")) {
                onClose(tab.id);
              } else {
                onActivate(tab.id);
              }
            }}
            onMouseDown={(event) => {
              // The middle button would start to scroll the page.
              if (event.button === 1) event.preventDefault();
            }}
            onAuxClick={(event) => {
              if (event.button !== 1) return;
              event.preventDefault();
              onClose(tab.id);
            }}
            onDoubleClick={(event) => {
              const target = event.target as HTMLElement;
              if (!target.closest("[data-tab-close]")) {
                onPin(tab.id);
              }
            }}
            onKeyDown={(event) => {
              if (event.key === "Delete") {
                event.preventDefault();
                onClose(tab.id);
              } else if (
                event.altKey &&
                (event.key === "ArrowLeft" || event.key === "ArrowRight")
              ) {
                event.preventDefault();
                const to =
                  event.key === "ArrowLeft"
                    ? Math.max(0, index - 1)
                    : Math.min(tabs.length - 1, index + 1);
                onReorder?.(index, to);
              }
            }}
          >
            {tab.locked ? <LockMark size={11} /> : null}
            <span className="copper-tab-label">
              {tab.label}
              {tab.detail ? <small>{tab.detail}</small> : null}
            </span>
            <span
              className="copper-tab-close"
              data-tab-close
              aria-hidden="true"
              title={`Close ${tab.label}`}
            >
              <X size={12} strokeWidth={1.75} />
            </span>
          </button>
        );
        return (
          <Fragment key={tab.id}>
            {first && (
              <button
                type="button"
                className="copper-tab-group"
                aria-expanded={!group.collapsed}
                style={{
                  background: `var(--pill-${group.color}-bg)`,
                  color: `var(--pill-${group.color}-fg)`,
                }}
                onClick={() =>
                  tab.onGroup?.(
                    tab.id,
                    { ...group, collapsed: !group.collapsed },
                    true,
                  )
                }
              >
                {group.collapsed ? "▸" : "▾"} {group.name}
              </button>
            )}
            {group?.collapsed && !active ? null : tab.onGroup ? (
              <GroupMenu
                group={group}
                groups={groups}
                change={(g) => tab.onGroup?.(tab.id, g)}
                newWindow={tab.onNewWindow}
                close={
                  onCloseMany && {
                    tab: () => onClose(tab.id),
                    others:
                      tabs.length > 1
                        ? () => onCloseMany(tab.id, "others")
                        : undefined,
                    right:
                      index < tabs.length - 1
                        ? () => onCloseMany(tab.id, "right")
                        : undefined,
                  }
                }
              >
                {button}
              </GroupMenu>
            ) : (
              button
            )}
          </Fragment>
        );
      })}
    </div>
  );
}
