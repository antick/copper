import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { useQueryClient } from "@tanstack/react-query";
import { Repeat2 } from "lucide-react";
import { toggleReview, useReview } from "@/features/review/queries";
import { reviewOf } from "../../../shared/note-review";

/** Puts a note in review or takes it out, in the menu of the note. */
export function ReviewItem({
  vaultId,
  path,
}: {
  vaultId: string;
  path: string;
}) {
  const client = useQueryClient();
  const { data } = useReview(vaultId);
  return (
    <DropdownMenu.Item
      className="copper-menu-item copper-menu-item-with-icon"
      onSelect={() => void toggleReview(client, vaultId, path)}
    >
      <Repeat2 size={14} strokeWidth={1.75} aria-hidden />
      {data && reviewOf(data, path) ? "Remove from review" : "Add to review"}
    </DropdownMenu.Item>
  );
}
