## Context
Markdown source positions and stored annotations must survive review.
## Decisions
Share protected code ranges across rename and indexing. Use inline Markdown text for editor IDs. Read each annotation independently and report failures.
## Risks
Preserve original line endings, genuine links beside code and explicit review selection.
