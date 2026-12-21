# Focus

## Purpose

Track intentional work across Copper workspaces while keeping session history and settings in the active Vault.

## Requirements

### Requirement: Focus sessions
Copper SHALL support a Pomodoro, stopwatch and countdown, with controls available across workspaces.

#### Scenario: Switching views
- **WHEN** a user starts timing an issue or document and changes workspace
- **THEN** the same timer remains available and excludes paused time

#### Scenario: Recovery
- **WHEN** the Vault reopens with a timed interval in progress
- **THEN** elapsed time is restored up to the interval limit

### Requirement: Local history
Copper SHALL retain editable sessions, preferences, estimates and planned work per Vault and derive Today, Insights and optional Journal totals from recorded work.

#### Scenario: Completion
- **WHEN** a work interval completes
- **THEN** the recorded work contributes to daily and project totals and breaks do not

#### Scenario: Conflict
- **WHEN** another writer changed the loaded file
- **THEN** Copper reports the failure and preserves the newer file

## Evidence

- [Timer transitions and validation](../../../apps/desktop/shared/focus.ts)
- [Workspace integration](../../../apps/desktop/src/features/focus/provider.tsx)
- [Vault persistence tests](../../../apps/desktop/electron/native/focus.test.ts)
- [Electron smoke test](../../../apps/desktop/scripts/test-focus.mjs)
