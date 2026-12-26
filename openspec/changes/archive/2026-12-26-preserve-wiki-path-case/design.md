# Design
## Context
The resolver retains one file per lowercase path. See docs/linked-reading.md for path precedence.
## Goals / Non-Goals
Keep exact paths ahead of suffixes and preserve mixed-case lookup for unique notes. Leave title matching unchanged.
## Decisions
Index original and folded spellings separately. Search original spellings first within each path priority. Increment the index version to refresh stored destinations.
## Risks / Trade-offs
Additional lookup tables consume memory. Exercise both names in memory on all platforms and verify rename and Undo on a case-sensitive disk.
