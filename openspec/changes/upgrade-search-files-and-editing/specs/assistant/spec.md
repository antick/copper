## ADDED Requirements

### Requirement: Notes kept from AI

The user SHALL be able to name folders and tags of a Vault whose notes are never sent to a model. The main process SHALL check every request, also scheduled recaps, and SHALL send nothing when one file of the request is excluded or its properties cannot be read. The rules SHALL be saved in the Vault.

#### Scenario: Excluded tag

- **WHEN** the user asks for a summary of a note with an excluded tag
- **THEN** nothing is sent and Copper names the rule

#### Scenario: Damaged rules

- **WHEN** the file with the rules cannot be read
- **THEN** no request is sent

### Requirement: See a request first

The user SHALL be able to turn on a preview that shows the provider, the model and the exact text of each request, and SHALL send it from there.

#### Scenario: Do not send

- **WHEN** the user closes the preview
- **THEN** nothing is sent and the note stays as it is

### Requirement: Questions about notes

The assistant SHALL answer a question from notes that the user chose, and SHALL link to the notes that each part of the answer uses. It SHALL send no note that the user did not choose.

#### Scenario: Leave a note out

- **WHEN** the user clears one of the suggested notes and asks
- **THEN** the request holds only the other notes

### Requirement: Edit a note with AI in steps

The assistant SHALL suggest changes to a whole note and SHALL show each one with the text before and after. Only accepted changes SHALL go into the note. When the note changed since the answer, Copper SHALL change nothing and say so.

#### Scenario: Accept one change

- **WHEN** the user accepts the first of two changes
- **THEN** the note holds that change and not the other one

### Requirement: Drafts, ideas and style

The assistant SHALL write drafts and list questions, gaps and next steps for a note, and SHALL translate or change the tone of selected text. Rewrites and drafts SHALL follow the style note of the Vault when there is one.

#### Scenario: Style note is excluded

- **WHEN** the style note is in a folder that is kept from AI
- **THEN** requests go out without it

### Requirement: Access for other AI apps

Copper SHALL let other apps on the computer read notes over MCP only after the user turns it on, and change notes only with a separate choice. Turning it off SHALL work at once. Excluded and hidden files SHALL stay out of reach. Copper SHALL keep the version from before each change, and models inside Copper SHALL NOT get tools.

#### Scenario: Read only

- **WHEN** an app with read access asks to create a note
- **THEN** Copper refuses and no file is written

#### Scenario: Change through an app

- **WHEN** an app with full access changes a note
- **THEN** the history of the note holds the text from before

### Requirement: Folders only for reading

The user SHALL be able to name folders that other AI apps may read but not change. The main process SHALL refuse a change or a new note there, also when the path is written in another way.

#### Scenario: Change a protected note

- **WHEN** another app asks to add text to a note in such a folder
- **THEN** the note stays as it is and the app gets the reason

### Requirement: Shorten by an amount

The user SHALL be able to choose with a slider how long a rewritten passage will be, from 10 to 90 percent of its length. The text SHALL change only after the user accepts it.

#### Scenario: Half as long

- **WHEN** the user sets the slider to 50 percent and asks for the text
- **THEN** the proposal shows beside the original and nothing changes yet
