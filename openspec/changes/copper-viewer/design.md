# Design

## Context

The existing window owns one Vault bridge. A downloaded file grants no folder-wide permissions.

## Goals / Non-Goals

Keep startup independent of the workspace. Preserve existing Vault save semantics. Exclude remote editing.

## Decisions

Use a separate sandboxed viewer with main-owned document handles, explicit saves and revision checks. Share the rendered document with Notes. Load diagrams on demand. Require deliberate action for folder access.

## Risks / Trade-offs

Electron cold start and large documents need measurements. Check each installer on its target OS. Keep original Markdown available on rendering errors.
