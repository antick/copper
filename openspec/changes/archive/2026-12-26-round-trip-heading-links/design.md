## Context
The editor knows each section ID. The reader also exposes equation and footnote anchors.

## Goals / Non-Goals
Preserve occurrence and note identity without rewriting existing links.

## Decisions
Use the selected heading ID for the fragment. Preserve indexed note naming and use a Vault path when no suggestion exists. Prefer exact local anchors before shared heading lookup.

## Risks / Trade-offs
Test real clipboard output and clicks through folded content, including ID collisions.
