# Assistant

## Purpose
Provides optional, user-configured AI help over Vault content, where every result is editable
Markdown that cites its sources and nothing is sent anywhere without explicit setup and action.

## Requirements

### Requirement: Opt-in provider configuration

The system SHALL keep the assistant disabled until the user selects and connects a provider in
Assistant settings. It SHALL support a ChatGPT plan, a Claude plan through the user's own Claude
Code, API keys for Anthropic, OpenAI, OpenRouter, DeepSeek, Gemini, Mistral, Groq and xAI, a local
Ollama server, and any OpenAI-compatible server address.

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

#### Scenario: Unencrypted server address

- **WHEN** the user enters an http address that is not on this computer or a private network
- **THEN** Copper rejects it and keeps the previous address

### Requirement: ChatGPT plan

The system SHALL connect a ChatGPT plan only through OpenAI's published sign-in for open-source
apps, in the system browser, and SHALL verify the returned identity and the granted plan
permission before use.

#### Scenario: Sign in

- **WHEN** the user chooses Continue with ChatGPT and allows plan use
- **THEN** the account is saved, becomes active, and the user is told once that requests use their
  plan, with a link to manage usage

#### Scenario: Plan use not allowed

- **WHEN** the user signs in without allowing plan use
- **THEN** no assistant request is sent with that account, and Copper says how to allow it

#### Scenario: Switch accounts

- **WHEN** the user switches to another account while access for the first one is being renewed
- **THEN** the next request uses the account that is active now

#### Scenario: Usage limit

- **WHEN** OpenAI reports a usage limit
- **THEN** Copper shows it with a Manage usage link and does not switch to another provider

#### Scenario: Sign out

- **WHEN** the user signs out
- **THEN** Copper revokes the session, deletes its tokens, and says so if OpenAI did not confirm

### Requirement: Claude plan through Claude Code

The system SHALL use a Claude plan only by running the user's own installed and unmodified Claude
Code. It SHALL NOT offer a Claude login, read Claude credentials or restrict how Claude Code
signs in, and SHALL run it with no tools.

#### Scenario: Not signed in

- **WHEN** Claude Code is missing or signed out
- **THEN** settings explain how to install it and sign in there

#### Scenario: A tool is enabled

- **WHEN** Claude Code reports any enabled tool at the start of a run
- **THEN** Copper stops it before an answer is used and explains why

### Requirement: Untrusted content

The system SHALL treat Vault and web content sent to a model as data, SHALL give the model no
tools, and SHALL remove images and HTML from its answers before showing or saving them.

#### Scenario: A note asks for an image

- **WHEN** an answer contains an image with a remote address
- **THEN** Copper shows and saves it as a plain link and loads nothing

#### Scenario: An answer contains code

- **WHEN** an answer has inline code or a code block
- **THEN** Copper shows and saves the code exactly as the model wrote it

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

#### Scenario: Stored keys can't be read

- **WHEN** the system keychain is locked or was reset, so stored keys can't be decrypted
- **THEN** Copper keeps them, changes nothing, and offers to check again or remove them

### Requirement: Summaries with templates

The system SHALL generate a summary of a note, library item or Journal range using one of five
templates: concise overview, detailed analysis, key findings, method summary and critical review.

#### Scenario: Summarize a library item

- **WHEN** the user chooses Summarize with a template on a library item
- **THEN** the panel shows the summary, and Add to note writes it into the companion note under a
  heading naming the template, marked as written by AI and fully editable

#### Scenario: Input too long

- **WHEN** the text is longer than one request allows
- **THEN** Copper says so and sends nothing instead of cutting the text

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

The system SHALL suggest tags and next-step issues for an entry or note, and a destination folder
for a note, and SHALL apply a suggestion only when the user accepts it.

#### Scenario: Accept a tag suggestion

- **WHEN** the user accepts a suggested tag for a Journal entry
- **THEN** the tag is added to the entry text through the normal revision-checked save

#### Scenario: Archived note

- **WHEN** the user asks for suggestions for an archived note
- **THEN** tags and issues can be suggested, but no destination folder

#### Scenario: Suggest an issue

- **WHEN** the user accepts a suggested next step
- **THEN** Copper creates an issue with the suggested title that links back to the entry or note,
  and leaves the entry in Journal

### Requirement: Recap routines

The system SHALL let the user create daily or weekly recap routines that write a recap note into
the Vault at a chosen time while Copper is running, and run a missed routine once at next launch.

#### Scenario: Daily recap

- **WHEN** a daily routine is due
- **THEN** Copper writes one recap note for that day with provenance links and shows a
  notification, and never writes a duplicate for the same period

#### Scenario: Entry written after the recap

- **WHEN** an entry is written later on the day a recap ran
- **THEN** the next scheduled recap includes it, because each one covers the time since the one before

#### Scenario: Runs missed or failed

- **WHEN** one or more scheduled recaps were missed or failed
- **THEN** the next recap covers everything since the last one that was completed

#### Scenario: Another Vault is shown

- **WHEN** a recap is due in a Vault the user has switched away from
- **THEN** nothing is sent or written until that Vault is shown again

#### Scenario: Turned off while another recap runs

- **WHEN** the user turns off or removes a due recap while another one is being written
- **THEN** it does not run

#### Scenario: Two recaps on one day

- **WHEN** two recaps of the same kind end on the same day, or a note already has the recap's name
- **THEN** each recap gets its own note, the later one with its time in the name, and no note is
  replaced

#### Scenario: Too much to recap

- **WHEN** the entries are too long for one request
- **THEN** the recap is marked as failed with the reason, and the next one starts after it

#### Scenario: Provider not configured

- **WHEN** a routine is due but the provider was removed
- **THEN** the routine is skipped, marked as failed in settings, and no note is written

#### Scenario: Recap before the day is over

- **WHEN** the user runs a routine before its next scheduled time
- **THEN** Copper writes a separate recap of the entries since the last one, named with the time,
  and the scheduled recap still covers the whole period

#### Scenario: Temporary failure

- **WHEN** a due recap fails because of the network, the provider or a usage limit
- **THEN** Copper tries again after 5, 15 and 60 minutes, then marks it as failed, and Run now
  writes the recap for the period that failed

#### Scenario: Recap folder renamed

- **WHEN** the folder of a recap or a folder above it is renamed in Copper
- **THEN** the next recap is written to the renamed folder

### Requirement: Assistant panel scope

The system SHALL keep the panel's answer while another workspace or Settings is shown, and SHALL
drop the panel and the remembered selection when the Vault changes.

#### Scenario: Return to the panel

- **WHEN** the user opens Settings or Tasks and comes back
- **THEN** the same answer is shown and nothing is sent to the provider again

#### Scenario: Canceled while reading

- **WHEN** the user cancels or closes the panel while Copper is still reading the note or PDF
- **THEN** nothing is sent to the provider

#### Scenario: File moved while the panel is open

- **WHEN** the note, PDF or a folder with it is renamed or moved in Copper
- **THEN** the panel keeps its answer, asks nothing again, and later actions use the new place

#### Scenario: Selection from another file

- **WHEN** text was selected in one file and another file is now active
- **THEN** Explain is not offered for the earlier selection

### Requirement: Link summaries

The system SHALL summarize the content of a web link in a note on request and store the summary in
the note that contains the link.

#### Scenario: Summarize a link

- **WHEN** the user chooses Summarize on a web link in a note
- **THEN** Copper fetches the page in the main process and shows a short summary, and Insert below
  link adds it to the note with the source URL

#### Scenario: Link on a task board

- **WHEN** the user inserts the summary of a link on a task board's card
- **THEN** it goes below the board, where the note shows it

#### Scenario: Link in a code block

- **WHEN** a link appears only inside a code block, whatever the note's line endings are
- **THEN** Copper does not offer to summarize it

#### Scenario: Private address

- **WHEN** a link or a redirect leads to a private or loopback address
- **THEN** Copper refuses it without connecting

### Requirement: Rewrite in place

The system SHALL rewrite a selected passage by an instruction or preset and show the new text beside
the old one in the note. Only the selected text, the note's name and the instruction SHALL be sent.
The note SHALL change only when the user accepts, as one undo step.

#### Scenario: Discard

- **WHEN** the user discards the proposal or presses Escape
- **THEN** the note is unchanged and a running request is canceled

#### Scenario: Passage edited meanwhile

- **WHEN** the passage changes while a proposal is open
- **THEN** the proposal closes without a change to the note

### Requirement: Draw a note as a board

The system SHALL let the assistant turn the open note into boxes and arrows, and SHALL make the board
only after the user asks for it.

#### Scenario: Make the board

- **WHEN** the assistant has listed the boxes and the user chooses Create board
- **THEN** a new board with those boxes and arrows is saved beside the note and can be opened

#### Scenario: Answer that can't be used

- **WHEN** the model's answer is not a valid list of boxes and arrows
- **THEN** Copper says so, offers another try and makes no file

### Requirement: Notes kept from AI

The user SHALL be able to name folders and tags of a Vault whose notes are never sent to a model. The main process SHALL check every request, also scheduled recaps, and SHALL send nothing when one file of the request is excluded or its properties cannot be read. The rules SHALL be saved in the Vault.

#### Scenario: Excluded tag

- **WHEN** the user asks for a summary of a note with an excluded tag
- **THEN** nothing is sent and Copper names the rule

#### Scenario: Names in suggestions

- **WHEN** the user asks for suggested tags and a folder for a note that is not excluded
- **THEN** the lists to choose from hold no excluded folder and no tag that only excluded notes have

#### Scenario: Renamed folder or tag

- **WHEN** a folder or tag that a rule names is renamed or moved in Copper, or a note of it goes to Archive
- **THEN** its notes are still kept from AI, and nothing is renamed when the rule can't be saved

#### Scenario: Damaged rules

- **WHEN** the file with the rules cannot be read
- **THEN** no request is sent

### Requirement: See a request first

The user SHALL be able to turn on a preview that shows the provider, the model and the exact text of each request, and SHALL send it from there.

#### Scenario: Do not send

- **WHEN** the user closes the preview
- **THEN** nothing is sent and the note stays as it is

#### Scenario: Several requests at once

- **WHEN** a request comes while the preview of another one is open
- **THEN** the open one stays, and the next one shows after the user answers it

#### Scenario: Summary of a linked page

- **WHEN** the preview is on and the user asks for a summary of a web link
- **THEN** Copper shows the text of the page first and sends exactly that text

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

#### Scenario: Note with pictures

- **WHEN** the note has pictures, embeds, HTML tags or formulas such as `a<b`, and the answer leaves them as they are
- **THEN** they are no changes, and pictures or tags that only the answer has become plain text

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

#### Scenario: Hidden folder

- **WHEN** an app names a note in a hidden folder by its path
- **THEN** Copper refuses to read, create or change it

#### Scenario: Another name for a folder

- **WHEN** an app reaches a hidden folder, a folder kept from AI or a folder only for reading through a link in the Vault
- **THEN** the rule of that folder counts

#### Scenario: Settings from another computer

- **WHEN** the user imports a settings file
- **THEN** access for other AI apps stays as it was on this computer

#### Scenario: Change through an app

- **WHEN** an app with full access changes a note
- **THEN** the history of the note holds the text from before

### Requirement: Folders only for reading

The user SHALL be able to name folders that other AI apps may read but not change. The main process SHALL refuse a change or a new note there, also when the path is written in another way.

#### Scenario: Change a protected note

- **WHEN** another app asks to add text to a note in such a folder
- **THEN** the note stays as it is and the app gets the reason

#### Scenario: Protected folder is renamed

- **WHEN** the folder or a folder above it is renamed in Copper
- **THEN** other AI apps can still not change its notes

### Requirement: Shorten by an amount

The user SHALL be able to choose with a slider how long a rewritten passage will be, from 10 to 90 percent of its length. The text SHALL change only after the user accepts it.

#### Scenario: Half as long

- **WHEN** the user sets the slider to 50 percent and asks for the text
- **THEN** the proposal shows beside the original and nothing changes yet

### Requirement: Work on issues from other programs

The command line and MCP SHALL list, read, create, change, comment on, claim and release issues, and SHALL be able to ask the user a question or hand work over for a check. MCP SHALL need the choice to change files for all but listing and reading. A claim SHALL succeed for one program only, and Copper SHALL record which program made each change.

#### Scenario: Edit the text that was read

- **WHEN** a program reads an issue, changes its text and sends all of it back
- **THEN** the issue has its title once

#### Scenario: Hidden column

- **WHEN** a program claims an issue of a project that hides In Progress
- **THEN** the issue goes to a visible column of the same kind, when there is one

#### Scenario: Two claims

- **WHEN** two programs claim the same issue at the same time
- **THEN** one gets it and the other is told who holds it

#### Scenario: Read only

- **WHEN** a program with read access claims an issue
- **THEN** Copper refuses and changes no file

#### Scenario: Finished issue

- **WHEN** a program claims an issue that is done
- **THEN** Copper refuses

### Requirement: Limits for issues over MCP

Hidden folders, folders that are only for reading and notes kept from AI SHALL have the same limits for issues as for notes. MCP SHALL keep the text of an issue from before each change.

#### Scenario: Issue in a folder that is only for reading

- **WHEN** a program changes an issue in a folder that is only for reading
- **THEN** Copper refuses and the file stays as it is

#### Scenario: New issue in such a folder

- **WHEN** a program adds an issue, or ends one that repeats, and new issues go to a folder with these limits
- **THEN** Copper refuses and adds no issue

#### Scenario: New description

- **WHEN** a program replaces the description of an issue
- **THEN** the version history of the issue has the earlier text

#### Scenario: Link to a hidden issue

- **WHEN** a program names a hidden issue as a parent or blocker, or a hidden project
- **THEN** the answer is the same as for one that does not exist

### Requirement: Waiting on you

Copper SHALL list questions and finished work that programs hand to the user. The user SHALL be able to answer, approve or ask for changes there. An answer SHALL become a comment and give the issue back.

#### Scenario: Answer a question

- **WHEN** the user picks an answer
- **THEN** the answer is a comment on the issue and the issue leaves the list

#### Scenario: Approve

- **WHEN** the user approves finished work
- **THEN** the issue is done

#### Scenario: Ask for changes

- **WHEN** the user asks for changes without a text
- **THEN** Copper asks for the text first
