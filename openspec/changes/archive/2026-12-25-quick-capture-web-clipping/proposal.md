# Proposal

## Why

Writing down a thought needs Copper on screen first, and keeping an article from the web needs
copying and pasting by hand. Both are common enough to deserve their own short path.

## What Changes

- **Quick capture**: a small window that opens over any app from a shortcut the user picks, the
  command palette, or `copper --capture`. It uses the Journal editor and saves a Journal entry.
- **Clip web page**: saves the article of a public web page as a note in the library folder, with
  its pictures in the attachment folder.
- The editor shows every character of a web address, also underscores.

Non-goals: a browser extension, pages behind a sign-in, pages that build their text with scripts,
link preview cards and dictation.

## Capabilities

### Modified Capabilities

- `journal`: Quick capture.
- `library`: Web page clipping.
- `settings-session`: Capture shortcut setting.
- `markdown-editor`: Whole web addresses.
