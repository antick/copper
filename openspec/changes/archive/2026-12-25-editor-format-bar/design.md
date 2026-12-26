# Design

- The setting `formatBar` is stored with the other app settings. Settings without it read as on.
- The bar takes no focus from the note when it is clicked, so the selection stays.
- The editor keeps a margin at the bottom while the bar shows, so it never covers the line being
  written. Messages move above it.
