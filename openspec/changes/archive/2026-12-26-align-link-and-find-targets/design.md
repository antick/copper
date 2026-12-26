# Design
## Context
The index takes the first sorted match. The editor prioritizes paths. Find searches visible text.
## Goals / Non-Goals
Align destinations and preserve unrelated folds. Keep existing link syntax and Find shortcuts.
## Decisions
Share indexed path lookup across native and renderer callers. Include tree paths beyond the paged list. Rebuild version 19 indexes. Expose folded content during Find and retain only the folds opened by a match.
## Risks / Trade-offs
The first scan rebuilds cached data. Test duplicate paths and nested folds in temporary Vaults. Document controls in docs/linked-reading.md.
