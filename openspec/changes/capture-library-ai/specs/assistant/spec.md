# Spec Delta

## Purpose

Provides optional, user-configured AI help over Vault content, where every result is editable
Markdown that cites its sources and nothing is sent anywhere without explicit setup and action.

## ADDED Requirements

### Requirement: Opt-in provider configuration

The system SHALL keep the assistant disabled until the user selects a provider in Assistant
settings, and SHALL support an Anthropic API key or a local Ollama server.

#### Scenario: Fresh install

- **WHEN** the user has not configured a provider
- **THEN** no assistant actions appear in menus or the command palette except a link to settings,
  and Copper makes no AI network requests

#### Scenario: Test the connection

- **WHEN** the user enters a provider and chooses Test
- **THEN** Copper reports success or the provider's error message without saving a broken setup
  as active

#### Scenario: Local provider

- **WHEN** the user selects Ollama with a local URL and model
- **THEN** assistant requests go only to that URL

### Requirement: Secret storage

The system SHALL store API keys with the operating system's secure storage outside the Vault and
outside `settings.json`, and SHALL never expose a stored key to the renderer.

#### Scenario: Save a key

- **WHEN** the user saves an API key
- **THEN** settings show only that a key is stored, and the key is absent from the Vault,
  `settings.json`, logs and renderer memory

#### Scenario: Secure storage unavailable

- **WHEN** the OS has no secure storage available
- **THEN** Copper refuses to save the key and explains why instead of storing it in plain text

### Requirement: Summaries with templates

The system SHALL generate a summary of a note, library item or Journal range using one of five
templates: concise overview, detailed analysis, key findings, method summary and critical review.

#### Scenario: Summarize a library item

- **WHEN** the user chooses Summarize with a template on a library item
- **THEN** the summary is inserted into the companion note under a heading naming the template,
  marked as AI generated, and stays fully editable

#### Scenario: Request fails

- **WHEN** the provider returns an error, a refusal or the request is cancelled
- **THEN** the note is unchanged and Copper shows the reason with a retry option

### Requirement: Explain selection

The system SHALL explain selected text from a note or the PDF reader in plain language in a side
panel without modifying the source.

#### Scenario: Explain a passage

- **WHEN** the user selects text and chooses Explain
- **THEN** the panel streams an explanation and offers Insert into note, which adds it as a quote
  with the source location

### Requirement: Provenance

The system SHALL attach source links to every assistant output that draws on Vault content, linking
each claim group to the notes, entries or PDF pages used.

#### Scenario: Recap cites entries

- **WHEN** a recap note is generated from Journal entries
- **THEN** each section lists links to the entries it was built from, and following a link opens
  that entry

### Requirement: Organize suggestions

The system SHALL suggest tags, a destination folder or saved search, and next-step issues for an
entry or note, and SHALL apply a suggestion only when the user accepts it.

#### Scenario: Accept a tag suggestion

- **WHEN** the user accepts a suggested tag for a Journal entry
- **THEN** the tag is added to the entry text through the normal revision-checked save

#### Scenario: Suggest an issue

- **WHEN** the user accepts a suggested next step
- **THEN** Copper creates the issue through the existing entry-to-issue conversion with the
  suggested title and links back to the entry

### Requirement: Recap routines

The system SHALL let the user create daily or weekly recap routines that write a recap note into
the Vault at a chosen time while Copper is running, and run a missed routine once at next launch.

#### Scenario: Daily recap

- **WHEN** a daily routine is due
- **THEN** Copper writes one recap note for that day with provenance links and shows a
  notification, and never writes a duplicate for the same period

#### Scenario: Provider not configured

- **WHEN** a routine is due but the provider was removed
- **THEN** the routine is skipped, marked as failed in settings, and no note is written

### Requirement: Link summaries

The system SHALL summarize the content of a clipped page or a web link in a note on request and
store the summary in the note that contains the link.

#### Scenario: Summarize a link

- **WHEN** the user chooses Summarize on a web link in a note
- **THEN** Copper fetches the page in the main process and inserts a short summary below the link
  with the source URL
