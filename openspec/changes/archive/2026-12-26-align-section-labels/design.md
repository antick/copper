## Context
The editor parses inline text without emoji and the native index only recognizes hash headings.

## Goals / Non-Goals
Align section navigation and attribution while leaving Markdown unchanged.

## Decisions
Share block parsing across native and renderer code. Expand emoji in the renderer before assigning IDs. Rebuild derived section metadata at index version 16.

## Risks / Trade-offs
The first open rebuilds the index. Keep native parsing block-only and retain original line numbers.
