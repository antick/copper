## Context
Rendered text includes controls and duplicate math markup. Assistant calls run sequentially.

## Goals / Non-Goals
Keep navigation consistent with the editor and skip stale requests without changing stored notes.

## Decisions
Use Markdown source ranges first, exclude controls in fallback matches and derive IDs from inline Markdown. Check the current editor or other note and annotation before each provider call.
Keep the modified Vault search shortcut available while the reader handles local Find.

## Risks / Trade-offs
Other notes may require repeated reads. Check cancellation after asynchronous reads.
