## Context
The search behavior in docs/linked-reading.md depends on source ranges after rendering.
## Goals / Non-Goals
Reveal the matched cell or equation without changing the search index.
## Decisions
Compare whole phrases across the row before falling back to terms. Associate display math with its original token range during numbering.
## Risks / Trade-offs
Keep source line metadata out of exports. Test folded tables, multiple equations and ordinary fallback matches.
