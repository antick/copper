# Design

## Capture window

- It is a second window with its own session. The main process gives it a short list of commands
  and only the Vault it was opened for, so it can add an entry but not read or change notes.
- The Vault is the one on screen, or the last one used.
- The window is hidden, not closed, so it opens at once. When it is the only window left, it is
  destroyed and Copper quits. With `--capture`, Copper starts without its main window.
- Wayland desktops may refuse shortcuts from apps. Settings then say so, and show the command to
  bind in the desktop's own key settings.
- The shortcut is off until the user sets one, because it takes the keys from every app.

## Clipping

- The main process downloads the page with the checks that link summaries already use: public
  addresses only, on every redirect, with limits on size and time.
- The renderer parses the HTML in a document that runs no scripts and loads nothing. Mozilla
  Readability (Apache-2.0) finds the article, and the converter for pasted text writes Markdown.
- The page chooses its title, author and address, so they are written as quoted YAML strings.
- Pictures are downloaded before anything is written, so canceling leaves no files. A picture that
  can't be saved stays a link, and a message says how many.
