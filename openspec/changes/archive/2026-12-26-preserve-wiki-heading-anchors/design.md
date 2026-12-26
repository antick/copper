## Context
The local links in docs/linked-reading.md depend on IDs assigned before export shortens wiki names.
## Goals / Non-Goals
Keep the reader's destinations without changing the visible export text or introducing scripts.
## Decisions
Use original Markdown heading labels when allocating IDs, before footnote and equation collision handling and article prefixing.
## Risks / Trade-offs
Test aliases and folder paths alongside plain duplicate labels, including repeated articles in HTML and PDF.
