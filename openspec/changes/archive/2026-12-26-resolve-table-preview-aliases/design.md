# Design
## Context
The index already understands escaped separators. The editor splits at the pipe alone.
## Goals / Non-Goals
Match indexed targets without changing Markdown syntax or editing source text.
## Decisions
Use wikiLinkParts for the target and the original match for the range. Follow both note and repeated heading links through pinning and side opening. See docs/linked-reading.md.
## Risks / Trade-offs
Exercise plain aliases, embeds and Markdown links alongside escaped table aliases.
