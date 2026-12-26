import { Tags, Waypoints, X } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { Tooltip } from "@/components/ui/tooltip";
import { BacklinksSection } from "@/features/backlinks/backlinks-section";
import { toggleNoteMap } from "@/features/link-map/note-map";
import { PropertiesPanel } from "@/features/properties/properties-panel";

export function PropertiesPane({
  onClose,
  vaultId,
  path,
  onOpen,
  onDocumentInteraction,
  onAllProperties,
}: {
  onClose: () => void;
  vaultId?: string;
  path?: string;
  onOpen?: (path: string) => void;
  onDocumentInteraction?: () => void;
  onAllProperties?: () => void;
}) {
  return (
    <aside
      className="copper-pane copper-pane-properties"
      aria-label="Properties"
    >
      <div
        className="copper-header-row copper-sidebar-header"
        data-copper-drag-region
      >
        <span className="copper-pane-title">Properties</span>
        {onAllProperties ? (
          <Tooltip content="All properties">
            <IconButton label="All properties" onClick={onAllProperties}>
              <Tags size={15} strokeWidth={1.75} />
            </IconButton>
          </Tooltip>
        ) : null}
        <Tooltip content="Map of this note">
          <IconButton label="Map of this note" onClick={toggleNoteMap}>
            <Waypoints size={15} strokeWidth={1.75} />
          </IconButton>
        </Tooltip>
        <Tooltip content="Hide properties">
          <IconButton label="Close properties" onClick={onClose}>
            <X size={16} strokeWidth={1.75} />
          </IconButton>
        </Tooltip>
      </div>
      <div className="copper-scroll">
        <PropertiesPanel
          vaultId={vaultId}
          path={path}
          onInteraction={onDocumentInteraction}
        />
        <BacklinksSection vaultId={vaultId} path={path} onOpen={onOpen} />
      </div>
    </aside>
  );
}
