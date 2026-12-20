# Design
## Context
Issue creation and entry archival are separate operations. The Vault index and Tasks share eligibility rules.
## Decisions
Compare the captured hash before moving a converted entry. Keep read failures in the derived index and clear them on recovery or removal. Use the renderer’s Markdown grammar for indexing. Keep task identity discovery disk-based and reuse one snapshot during conversion.
## Risks
Propagate unrelated failures. Preserve ordinary archive behavior and task allocation across nested and archived sources.
