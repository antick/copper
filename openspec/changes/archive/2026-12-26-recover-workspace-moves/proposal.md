## Why
A conflicting local annotation or failed search scan can leave Notes pointing at old paths after a successful filesystem operation.

## What Changes
Isolate annotation conflicts, reconcile workspace paths first and report search failures separately.

## Capabilities
### Modified Capabilities
- `notes-workspace` covers rename, trash and undo recovery.

## Impact
Local annotations, file tree, session paths and operation notices.
