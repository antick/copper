# Document reader

## Purpose

Read standalone files and Vault notes with the same navigation and export controls.

## Requirements

### Requirement: Standalone files
Copper SHALL open Markdown without initializing a Vault and protect external edits.

#### Scenario: Another editor saves
- **WHEN** a file changes during a local edit
- **THEN** Copper refuses stale saves and retains the draft

#### Scenario: Second launch
- **WHEN** another Markdown file opens
- **THEN** the viewer offers both documents in tabs without changing the workspace

### Requirement: Reading tools
Copper SHALL provide rendered Markdown, heading navigation, reading preferences, statistics and sharing for standalone and Vault documents.

#### Scenario: Read a note
- **WHEN** the reader jumps to a heading and exports a document
- **THEN** the original file remains unchanged

### Requirement: Find folded text
Reader Find SHALL search folded passages.

#### Scenario: A match inside nested folds
- **WHEN** the only matching passage is inside a folded child and parent
- **THEN** Find reveals the passage and leaves unrelated sections folded
