## Context
Pins hold snapshots. Backlinks depend on other files in the same Vault.

## Goals / Non-Goals
Keep pin navigation and references current without changing snapshots or reloading editors.

## Decisions
Use the workspace path lifecycle for pins. Invalidate only backlink queries in the indexed Vault after index operations settle.
Keep a valid query function for file refreshes after rename. Focus a visible pin destination so jumping to a heading cannot merge its pane.

## Risks / Trade-offs
An index change can affect many destinations. Refresh active backlink queries and mark inactive ones stale.
