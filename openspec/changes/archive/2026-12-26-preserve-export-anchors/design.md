## Context
Heading IDs and footnote IDs share a document. Exported files have no reader click handler.

## Goals / Non-Goals
Preserve section IDs and local navigation without changing source files.

## Decisions
Reserve a separate namespace for conflicting footnotes and update their forward and return links. Resolve visible names before prefixing article IDs.

## Risks / Trade-offs
Keep exact IDs ahead of name matches and check repeated citations and encoded spaces.
