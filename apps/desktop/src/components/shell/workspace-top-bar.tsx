import { PanelLeft } from "lucide-react";
import type { ReactNode } from "react";
import { WindowNavControls } from "@/components/shell/window-nav-controls";
import { IconButton } from "@/components/ui/icon-button";
import { Tooltip } from "@/components/ui/tooltip";
import { TabStrip, type WorkspaceTab } from "@/features/tabs/tab-strip";

type WorkspaceTabProps = {
  tabs: WorkspaceTab[];
  activeId?: string;
  tabListLabel: string;
  onActivateTab: (id: string) => void;
  onPinTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onReorderTab?: (from: number, to: number) => void;
  tabDragType?: string;
  onDropTab?: (id: string, index: number) => void;
  onCloseMany?: (id: string, which: "others" | "right") => void;
  title?: never;
};

/** A module without tabs shows its current view as a single title. */
type WorkspaceTitleProps = {
  title: string;
  tabs?: never;
  activeId?: never;
  tabListLabel?: never;
  onActivateTab?: never;
  onPinTab?: never;
  onCloseTab?: never;
  onReorderTab?: never;
  tabDragType?: never;
  onDropTab?: never;
  onCloseMany?: never;
};

export function WorkspaceTopBar(
  props: (WorkspaceTabProps | WorkspaceTitleProps) & {
    firstVisible?: boolean;
    onRestoreSidebar?: () => void;
    canGoBack?: boolean;
    canGoForward?: boolean;
    onBack?: () => void;
    onForward?: () => void;
    onSearch?: () => void;
    searchLabel?: string;
    navigationVisible?: boolean;
    navigationName?: string;
    onToggleNavigation?: () => void;
    /** Hide sidebar restore and history controls, e.g. on a second editor pane. */
    navigationControls?: boolean;
    actions?: ReactNode;
  },
) {
  const {
    firstVisible = false,
    onRestoreSidebar,
    canGoBack,
    canGoForward,
    onBack,
    onForward,
    onSearch,
    searchLabel,
    navigationVisible,
    navigationName,
    onToggleNavigation,
    navigationControls = true,
    actions,
  } = props;
  return (
    <div
      className="copper-header-row copper-workspace-top-bar"
      data-copper-drag-region
      data-first-visible-pane={firstVisible || undefined}
    >
      {navigationControls && onRestoreSidebar ? (
        <Tooltip content="Show left sidebar">
          <IconButton label="Show left sidebar" onClick={onRestoreSidebar}>
            <PanelLeft size={16} strokeWidth={1.75} />
          </IconButton>
        </Tooltip>
      ) : null}
      {navigationControls ? (
        <WindowNavControls
          canGoBack={canGoBack}
          canGoForward={canGoForward}
          onBack={onBack}
          onForward={onForward}
          onSearch={onSearch}
          searchLabel={searchLabel}
          navigationVisible={navigationVisible}
          navigationName={navigationName}
          onToggleNavigation={onToggleNavigation}
        />
      ) : null}
      {props.title !== undefined ? (
        <h2 className="copper-workspace-title" data-copper-drag-region>
          {props.title}
        </h2>
      ) : (
        <TabStrip
          tabs={props.tabs}
          activeId={props.activeId}
          ariaLabel={props.tabListLabel}
          onActivate={props.onActivateTab}
          onPin={props.onPinTab}
          onClose={props.onCloseTab}
          onReorder={props.onReorderTab}
          dragType={props.tabDragType}
          onDropTab={props.onDropTab}
          onCloseMany={props.onCloseMany}
        />
      )}
      {actions ? <div className="copper-header-actions">{actions}</div> : null}
    </div>
  );
}
