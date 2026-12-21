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

#### Scenario: Linked timer mode
- **WHEN** a user starts from an issue or document after choosing a timer mode
- **THEN** Copper uses the selected mode for that Vault

#### Scenario: Repeating a block
- **WHEN** a user starts the next interval after completing a planned countdown
- **THEN** Copper repeats the block duration and preserves the default countdown

#### Scenario: Desktop controls
- **WHEN** the application palette changes with the floating timer open
- **THEN** the floating timer uses the new palette without gaining access to the Vault bridge

#### Scenario: Long break
- **WHEN** the fourth Pomodoro finishes
- **THEN** both break labels and the next break timer use the configured long duration

#### Scenario: Local shortcut consent
- **WHEN** Copper opens a Vault that contains another device's shortcut preference
- **THEN** the global shortcut stays disabled unless enabled locally for that Vault

### Requirement: Local history
Copper SHALL retain editable sessions, preferences, estimates and planned work per Vault and derive Today, Insights and optional Journal totals from recorded work.

#### Scenario: Completion
- **WHEN** a work interval completes
- **THEN** the recorded work contributes to daily and project totals and breaks do not

#### Scenario: Conflict
- **WHEN** another writer changed the loaded file
- **THEN** Copper reports the failure and preserves the newer file

#### Scenario: Temporary save failure
- **WHEN** a write fails without a revision conflict
- **THEN** the latest snapshot remains available to retry and Copper waits for confirmation before reporting it saved

#### Scenario: Leaving with unsaved changes
- **WHEN** a user tries to leave a Vault, close the main window or quit Copper while Focus writes are pending
- **THEN** Copper waits for queued writes, leaves automatically on success and requests confirmation only if changes remain unsaved

#### Scenario: Closing after a save failure
- **WHEN** a user closes the desktop window after a failed Focus save
- **THEN** Copper offers to keep editing or discard, with cancellation preserving the recovery options

#### Scenario: Partial-minute labels
- **WHEN** a planned block or recorded session has leftover seconds
- **THEN** its individual duration label includes those seconds

#### Scenario: Editing short blocks
- **WHEN** a user renames a planned block with a duration of 1 to 86400 whole seconds
- **THEN** saving preserves its exact duration, including partial minutes

#### Scenario: Matching start times
- **WHEN** two sessions start at the same time
- **THEN** editing or removing one leaves the other unchanged

#### Scenario: Project identity
- **WHEN** a project changes title or shares a title with another project or activity
- **THEN** Insights groups identified sessions by project ID independently of the title

## Evidence

- [Timer transitions and validation](../../../apps/desktop/shared/focus.ts)
- [Workspace integration](../../../apps/desktop/src/features/focus/provider.tsx)
- [Vault persistence tests](../../../apps/desktop/electron/native/focus.test.ts)
- [Desktop shortcut lifecycle](../../../apps/desktop/electron/main/focus.test.ts)
- [Duration and estimate editing](../../../apps/desktop/src/features/focus/workspace.test.tsx)
- [Electron smoke test](../../../apps/desktop/scripts/test-focus.mjs)
