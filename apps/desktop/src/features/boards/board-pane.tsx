import { lazy, Suspense } from "react";

// React Flow loads with the first board.
const BoardView = lazy(() =>
  import("@/features/boards/board-view").then((module) => ({
    default: module.BoardView,
  })),
);

export function BoardPane(props: {
  vaultId: string;
  path: string;
  onOpenFile?: (path: string) => void;
}) {
  return (
    <Suspense
      fallback={
        <div className="copper-image-state" role="status">
          Opening board…
        </div>
      }
    >
      <BoardView {...props} />
    </Suspense>
  );
}
