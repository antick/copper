## Context
ActivityRail and AppShell currently select three modes. The shared status bar remains mounted across mode changes.

## Goals / Non-Goals
Support the approved timer, history, goals, insights and desktop controls. Avoid monitoring user activity or editing Markdown automatically.

## Decisions
Store timestamp transitions and session snapshots in .copper/focus.json, using checked atomic replacement. Derive elapsed time from wall time, excluding pauses. Associate issues by id and documents by path. Summarize by local start day. Use the shared workspace header and a persistent provider per Vault.

## Risks / Trade-offs
Renamed paths retain historical labels. A stale file must surface an error. Verify timer transitions, isolation, UI and native behavior.

## Review decisions
Persist the selected mode in the Vault. Assign missing session and block IDs when reading older files and retain them on the next checked save. Preserve historical titles for entries without a project ID because titles alone cannot identify a project. Retry temporary failures against the last confirmed revision. A conflict requires reopening the Vault and never silently adopts another writer's revision.
Global shortcut consent lives in device storage keyed by Vault ID. Ignore legacy shortcut flags on load and omit them on the next save.
