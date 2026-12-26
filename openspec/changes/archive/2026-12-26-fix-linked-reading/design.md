## Context
The linked reading release already indexes source lines and stores annotations per path.

## Decisions
Use existing editor synchronization and task review checks. Bind rendered blocks to source lines, record jumps before scrolling and preserve group membership. Keep inspection warnings visible.

## Risks
Ambiguous text must remain stale. Exercise editor, shell, reader and native regressions.
