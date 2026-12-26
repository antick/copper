## ADDED Requirements

### Requirement: Search settings

The Settings page SHALL have a search field that finds settings by name and by common other words, and SHALL open the section and show the setting.

#### Scenario: Find by another word

- **WHEN** the user types a word that describes a setting
- **THEN** the setting is listed with its section, and Enter opens it

### Requirement: Window and tab layouts

Copper SHALL open its window at the size and place it had, when that place is on a screen that is there now. The user SHALL be able to save the open tabs and panes under a name for each Vault and open them again. Layouts SHALL follow files that get a new name and SHALL leave out files that are gone.

#### Scenario: Screen is gone

- **WHEN** the window was on a second screen that is not connected now
- **THEN** the window opens on a screen that is there, at a size that fits

#### Scenario: Open a layout

- **WHEN** the user opens a saved layout with two panes
- **THEN** both panes come back with their tabs and the same active notes

### Requirement: Reading comfort

The user SHALL be able to set the width of text, the size of code blocks, justified text and reduced motion, beside the font size and line spacing of the editor. Reading mode SHALL keep its own size, spacing and width.

#### Scenario: Reduced motion

- **WHEN** the user turns on Reduce motion
- **THEN** animations and transitions stop in the whole window

### Requirement: High contrast and own themes

Copper SHALL offer a light and a dark theme with high contrast. The user SHALL be able to make themes from four colors, see them in the whole window before saving, and change or delete them. Copper SHALL keep secondary text readable and SHALL warn when the chosen text is hard to read.

#### Scenario: Cancel

- **WHEN** the user closes the theme editor without saving
- **THEN** the earlier colors come back

### Requirement: Settings in one file

The user SHALL be able to export the settings to one file and import it on another computer. The file SHALL NOT hold notes, passwords or places of this computer. An import SHALL ignore values that Copper does not know.

#### Scenario: Wrong file

- **WHEN** the user imports a file without Copper settings
- **THEN** nothing changes and Copper says why
