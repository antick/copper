## Context
The flows in docs/linked-reading.md share Markdown positions.
## Goals / Non-Goals
Keep original offsets without changing Vault search ranking.
## Decisions
Compare folded token prefixes and map back to source characters. Store zero-based UTF-16 columns alongside one-based lines and validate the excerpt before selecting a link.
## Risks / Trade-offs
Rebuilding index version 18 costs one scan. Check older indexes, editor selections and reader destinations.
