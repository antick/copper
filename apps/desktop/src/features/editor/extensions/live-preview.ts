import { codeFences } from "@/features/editor/extensions/code-fences";
import { headings } from "@/features/editor/extensions/headings";
import { hiddenFrontmatter } from "@/features/editor/extensions/hidden-frontmatter";
import { liveBlocks } from "@/features/editor/extensions/live-blocks";
import { livePreviewDecorations } from "@/features/editor/extensions/live-preview-decorations";
import { quietMarks } from "@/features/editor/extensions/quiet-marks";
import { quotes } from "@/features/editor/extensions/quotes";
import { tables } from "@/features/editor/extensions/tables";
import { tasks } from "@/features/editor/extensions/tasks";

export function livePreview() {
  return [
    hiddenFrontmatter,
    livePreviewDecorations,
    tasks,
    quotes,
    quietMarks,
    tables,
    liveBlocks,
    headings,
    codeFences,
  ];
}
