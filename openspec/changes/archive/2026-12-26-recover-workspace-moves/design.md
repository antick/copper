## Context
Filesystem operations finish before the renderer refreshes its derived search index.

## Goals / Non-Goals
Keep workspace paths accurate and preserve user annotations without changing note contents.

## Decisions
Check destination records before moving annotations. Keep displaced records separately on this device and report conflicts with the rename result. Update paths on native success and handle scan failures independently.

## Risks / Trade-offs
Storage may be unavailable. Keep unsaved source records intact and warn. Search results may stay stale until a rescan.
