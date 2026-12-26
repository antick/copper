## Context
The reader already numbers headings. Link rewriting and indexing share inline code handling.
## Decisions
Reuse Markdown block boundaries, preserve offsets and original newlines, and share the reader ID allocator. Count only successful writes as updated paths.
## Risks
Test valid multiline spans and duplicate names alongside ambiguous text.
