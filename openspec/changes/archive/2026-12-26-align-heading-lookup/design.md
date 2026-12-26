## Context
Raw Markdown and rendered labels differ. Plain Markdown treats a divider after math as a heading underline.

## Goals / Non-Goals
Keep navigation and citations consistent without changing note files.

## Decisions
Prefer generated IDs, then visible names, retaining raw names as a fallback. Use the reader’s TeX block rules without rendering formulas in the index.

## Risks / Trade-offs
Rebuild the derived index once to remove stale section data.
