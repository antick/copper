import { ProjectIcon } from "@/features/tasks/project-icons";
import { type FolderStyle, folderColor } from "@/lib/copper/folder-styles";

/** The icon chosen for a folder, in its color. */
export function FolderIcon({
  style,
  size,
  className,
}: {
  style: FolderStyle;
  size: number;
  className?: string;
}) {
  return (
    <span
      className={["copper-folder-icon", className].filter(Boolean).join(" ")}
      style={{ color: folderColor(style), width: size, height: size }}
      aria-hidden="true"
    >
      <ProjectIcon name={style.icon} size={size} />
    </span>
  );
}
