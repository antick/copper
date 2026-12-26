## Context
Search and backlinks in docs/linked-reading.md both locate passages.
## Goals / Non-Goals
Preserve exact selections without increasing visible excerpt length or changing note formats.
## Decisions
Share term extraction for SQLite and fallback matching. Store the original wiki link beside its source column and bounded preview so the editor can validate it against current text.
## Risks / Trade-offs
Version 19 rebuilds the index once and stores additional link text. Verify upgrades, repeated long aliases and mixed search queries.
