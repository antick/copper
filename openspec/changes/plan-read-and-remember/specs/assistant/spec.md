## ADDED Requirements

### Requirement: Work on issues from other programs

The command line and MCP SHALL list, read, create, change, comment on, claim and release issues, and SHALL be able to ask the user a question or hand work over for a check. MCP SHALL need the choice to change files for all but listing and reading. A claim SHALL succeed for one program only, and Copper SHALL record which program made each change.

#### Scenario: Two claims

- **WHEN** two programs claim the same issue at the same time
- **THEN** one gets it and the other is told who holds it

#### Scenario: Read only

- **WHEN** a program with read access claims an issue
- **THEN** Copper refuses and changes no file

#### Scenario: Finished issue

- **WHEN** a program claims an issue that is done
- **THEN** Copper refuses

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
