## Context
The editor loads bounded previews and exposes a live document. Search and backlinks open paths. Native rename follows indexed links. The Assistant already requests selected text rewrites.

## Goals / Non-Goals
Preserve plain Markdown and local Vault boundaries. Avoid changes to unrelated workspaces.

## Decisions
Use existing editor, tab, search, export and provider services. Keep transient UI out of note files. Revalidate references and reviews against current content. Handle errors visibly and avoid silently saving stale proposals. Keep navigation and fold state local to the reading surface.

## Risks / Trade-offs
External edits can invalidate recorded locations. Avoid replacing ambiguous text. Verify focused workflows plus desktop regression tests and builds.
