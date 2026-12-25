import { lazy, Suspense } from "react";

// pdf.js is large, so the reader loads on the first PDF open.
const PdfReader = lazy(() =>
  import("@/features/library/pdf-reader").then((module) => ({
    default: module.PdfReader,
  })),
);

export function PdfReaderPane(props: {
  vaultId: string;
  path: string;
  onOpenNote?: (notePath: string) => void;
}) {
  return (
    <Suspense
      fallback={
        <div className="copper-image-state" role="status">
          Opening PDF reader…
        </div>
      }
    >
      <PdfReader {...props} />
    </Suspense>
  );
}
