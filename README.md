# Copper

A local-first workspace for notes, tasks, projects, and a journal.

Copper brings **Notes**, **Tasks**, and **Journal** into one desktop workspace. A **Vault** is
any folder you choose. Notes, projects, issues, and journal entries are Markdown files in that
folder. There is no account and no cloud. The SQLite search index lives in app data, not inside your notes.

![Copper editor showing demo notes and properties in the Linen theme](docs/images/editor.png)

*Browse notes, edit Markdown, and manage properties in one workspace.*

![A PDF in the reader with a highlighted sentence and the list of highlights](docs/images/library.png)

*Read PDFs and keep highlights as Markdown. See [Library](docs/library.md).*

*Show notes inside notes, calculate and see your links on a map. See [Writing in notes](docs/writing.md).*

*Repeat, link, filter and review your work. See [Tasks](docs/tasks.md).*

*See events, due work and time blocks together. See [Calendar](docs/calendar.md).*

![A board with cards, a sticky note, a shape and an arrow to a note](docs/images/board.png)

*Arrange notes, cards and links on a board.*

![Copper Tasks showing the All issues list with statuses, priorities, and projects](docs/images/tasks-list.png)

*Plan work in Tasks: find issues, set priorities, and keep projects close at hand.*

![Copper project board showing demo issues organized by workflow status](docs/images/tasks-board.png)

*Switch between project overview, issue list, and board. Move cards as work progresses.*

![Appearance settings](docs/images/settings.png)

*Choose light and dark palettes, or follow your system appearance.*

## Prerequisites

- [mise](https://mise.jdx.dev/getting-started.html), which selects the project’s
  pinned Node.js 24.22.0 and pnpm 12.14.0 versions automatically.
- Platform tooling for Electron:
  - **macOS:** Xcode Command Line Tools (`xcode-select --install`)
  - **Linux:** see [docs/release/linux.md](docs/release/linux.md)
  - **Windows:** see [docs/release/windows.md](docs/release/windows.md)

Native module `better-sqlite3` is rebuilt for Electron during `mise run install`
(`electron-builder install-app-deps`).

## Mise tasks

Pinned tools: Node.js 24.22.0 and pnpm 12.14.0 (same as the release workflow and `package.json`).

| Task | Purpose |
| --- | --- |
| `install` (`setup`) | Install dependencies from the lockfile |
| `dev`, `dev:web`, `dev:landing`, `dev:all` | Start development servers |
| `build`, `build:desktop`, `build:landing`, `build:web` | Production builds |
| `test`, `typecheck`, `lint`, `format`, `check` | Tests and quality checks |
| `preview` | Preview the built landing site |

Run `mise tasks` for the full list (packaging, release helpers, and more).

## Run locally

One-time setup from the repository root:

```sh
mise trust
mise install
mise run install
```

Then start development:

```sh
mise run dev
```

`mise.toml` pins the tool versions and exposes the existing package scripts as
tasks. `mise run` selects those tools without requiring shell activation or a
manual Node/pnpm switch. Run `mise tasks` to see the available commands. The release
workflow uses the same pinned versions. Both tool releases are more than two days old.

`mise run dev` opens the native Copper Dev window (Electron + Chromium). Vite serves the
renderer on `http://localhost:1420`. On macOS, `mise run dev` copies Electron into
`apps/desktop/.copper-electron/` and stamps it with Copper Dev’s name and distinct icon. Development uses its own
app data and does not update or replace the installed Copper app. Use a separate
test Vault: opening the same folder in both apps still edits the same files. For the browser-only frontend, use
`mise run dev:web`.

Use **Open Vault** and pick any folder of Markdown files. A small demo vault
lives at `apps/desktop/tests/fixtures/demo-vault` if you want sample notes.

## Landing page and workspace layout

This is a pnpm + Turborepo monorepo:

- `apps/desktop`: the existing Electron app, renderer, native tests, and packaging.
- `apps/landing`: the Astro landing site, with Tailwind CSS and shadcn/ui.
- `docs` and `scripts`: shared documentation, screenshots, and repository security checks.

```sh
mise run dev:landing  # http://127.0.0.1:4321
mise run dev:desktop  # native Copper app (also mise run dev)
mise run dev:all      # both apps
```

`mise run build` builds both apps without packaging or publishing.
`mise run build:landing` builds only the static site into `apps/landing/dist`;
`mise run preview` serves that build locally. `mise run build:web` still builds the
browser version of the desktop renderer.

The landing page source is retained for local previews and future hosting.
Set `SITE_URL` when building for a public address to include canonical and social URLs and a sitemap entry.
Automatic Vercel deployments are disabled by `git.deploymentEnabled: false`
in `vercel.json`. There is no landing deployment workflow: pushes, pull requests,
merges, and desktop releases do not deploy it. Local landing commands remain available.

The landing page and README share the current Notes, Tasks list, project board,
and Appearance screenshots in `docs/images`. All images there show the real renderer with
demo data. To refresh them, start `mise run dev:web --host 127.0.0.1 --port 1422`,
then run `node scripts/capture-readme-screenshots.mjs` (requires Chrome).
Edit copy and links in `apps/landing/src/lib/site.ts`. The reusable shadcn Button
is rendered as static HTML through Astro’s React integration; FAQ disclosure
uses native HTML and needs no client JavaScript. Setup follows the
[shadcn Astro guide](https://ui.shadcn.com/docs/installation/astro) and
[Tailwind Astro guide](https://tailwindcss.com/docs/installation/framework-guides/astro).
New dependencies are pinned to releases at least two days old. Turbo 2.11.3
is used because 2.11.4 had not reached that age when this change was made.
TypeScript 6.0.3 is the newest supported by Astro’s checker; TypeScript 7 is not
yet compatible. Existing desktop dependency versions are preserved. Astro’s
checker validates its templates; Biome checks their frontmatter and the other
source files.

## Open a single Markdown file

Choose **Open With → Copper** for a local `.md` or `.markdown` file. On Linux,
use the installed Debian package or integrate the AppImage with your desktop.
Where the executable is on your PATH, try `copper README.md "Design notes.md"`.
Launching Copper without a file opens the workspace.

The viewer starts in reading mode. Drop files or press Ctrl/Cmd+O to add tabs.
Press Ctrl/Cmd+Shift+T to reopen a closed tab. Choose **Edit** and save with
Ctrl/Cmd+S. Changes on disk refresh clean tabs. If another app edits a file
while you have a draft, copy the draft before discarding it and reloading.
**More** can open the document in a Vault or copy a saved file to a chosen
folder without replacing an existing file. Opening a file alone never makes
its containing folder a Vault.

In Notes, select the book icon for **Reading mode**. Use **Outline** to jump
between headings or **Edit order** to move sibling sections. Moving a section
edits the document and follows the usual save behavior for that window.
**Aa** adjusts typography and focus mode. **Share** offers clipboard formats,
Markdown, HTML, PNG, PDF and printing. Select text to create an issue.
Standalone relative links and raster images must stay inside the document's
directory or its subdirectories. Remote images do not load in reading mode.

For the desktop smoke test, run `pnpm build:desktop` and then
`pnpm --dir apps/desktop exec node scripts/test-viewer.mjs` in a graphical session.
Set `COPPER_TEST_BINARY` to an absolute packaged executable path to test it.

## Quick capture and web pages

**Quick capture** opens a small window over any app and saves what you write as a Journal entry. Set
its shortcut in **Settings → Workspace**. Some Linux desktops, such as Hyprland, let only their own
settings bind keys. There, bind the command that Settings shows, for example:

```conf
bind = SUPER SHIFT, J, exec, copper --capture
```

The command also works while Copper is closed. **Clip web page…** saves an article as a note, see
[Library](docs/library.md#clip-a-web-page).

## AI assistant

The optional assistant summarizes and explains notes and PDFs, suggests tags and next steps, and
writes Journal recaps. It is off until you connect a ChatGPT or Claude plan, an API key, Ollama or
another OpenAI-compatible server. [Assistant](docs/assistant.md) explains the providers and what
is sent.

## Supported files and file safety

Copper’s full file tree intentionally opens a fixed set of local formats:

- **Markdown:** `.md`, `.markdown` (Live Preview or source)
- **Markdown/source:** `.mdx` (source only)
- **Plain text and tabular:** `.txt`, `.text`, `.log`, `.csv`, `.tsv`
- **Data and configuration:** `.json`, `.jsonc`, `.yaml`, `.yml`, `.toml`,
  `.xml`, `.ini`, `.cfg`, `.conf`
- **Web, code, and scripts:** `.js`, `.jsx`, `.mjs`, `.cjs`, `.ts`, `.tsx`,
  `.css`, `.scss`, `.less`, `.html`, `.htm`, `.py`, `.rb`, `.rs`, `.go`,
  `.java`, `.kt`, `.kts`, `.c`, `.h`, `.cpp`, `.cc`, `.cxx`, `.hpp`, `.cs`,
  `.php`, `.sh`, `.bash`, `.zsh`, `.fish`, `.sql`, `.graphql`, `.gql`, `.vue`,
  `.svelte`
- **Read-only raster images:** `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.bmp`
- **Read-only documents:** `.pdf` (highlights are saved in a companion note, see
  [Library](docs/library.md))
- **Boards:** `.canvas` ([JSON Canvas](https://jsoncanvas.org))
- **Sketches:** `.excalidraw`

Extension matching is case-insensitive. An extensionless regular file is shown
only when its complete contents are valid UTF-8, contain no NUL byte, and fit
the size limit. Supported text is validated as UTF-8 when opened; image and PDF
content must match its extension’s binary signature. Reads are limited to
**25 MiB**, or **200 MiB** for a PDF, and canonically contained inside the active
Vault. SVG, audio, video, executables, archives, office documents, non-UTF-8 text, hidden
entries, and other arbitrary binaries are not opened.

Opening, previewing, switching, or closing a supported file without an actual
CodeMirror document edit does not save, normalize, reformat, or change its
bytes or modified time. Edited UTF-8 text uses Copper’s atomic replacement
path. Images are read-only. Search, backlinks, Properties, favorites, and the
disposable SQLite index remain Markdown-only.

Choose **Editor settings…** from a note’s three-dot menu, or open **Settings →
Editor**, to change the font face, size, and line spacing for all notes. Inter,
Lora, and JetBrains Mono are bundled for offline use; system sans, Georgia, and
system mono are also available with platform fallbacks. These preferences stay
in Copper’s app data and do not change your Markdown files.

New notes start with an empty body; Copper does not insert a duplicate title
heading. Click the title above the editor to rename the file, press Enter to
save, or Escape to cancel. The file extension is preserved. Links to the note in
other notes follow the new name, and a message offers **Undo**. Existing Markdown
headings stay in your content. Right-click notes in the list or Pinned section
to open a tab, rename, archive, or move them to Trash. File and folder naming
uses app dialogs, including in the folder tree.

Type `[[` in a note to link to another note or heading, and `/` for blocks and
your templates. Templates are the notes in the `Templates` folder; they can use
`{{title}}`, `{{date}}` and `{{time}}`. A folder can have its own template. Lock
files, show notes as cards and clean CSV files: see [docs/files.md](docs/files.md). Choose **New view…** from the Folders **+**
menu to see notes as a table or board, filtered and grouped by their properties.
Paste images and formatted text straight into a note; `Ctrl+Shift+V` pastes plain
text. Click an image to change its size, or type `/` and choose **Task board** for
columns of tasks inside a note. **Quiet writing** in the three-dot menu hides everything but the note.

`Archive/` at the Vault root is reserved and hidden from the tree. **Archive**
moves a Markdown note to `Archive/<original-relative-path>` in the same Vault;
**Restore from Archive** removes that prefix. Neither operation overwrites an
existing destination. Archived Markdown is omitted from All Notes, favorites,
quick open, and ordinary search, and is available through the Archive view.

Tasks use lowercase `.copper/tasks/issues/` and `.copper/tasks/projects/` inside
the Vault. Their Markdown source stays in Git, while Copper hides it from the
Notes folder tree, All Notes, favorites, and ordinary note search. Choose
**Edit source** from an issue or project’s right-click menu, or its detail header,
to open the full Markdown in an editor tab. **Open in Tasks** returns to its task
view. Source edits update Tasks through the same file watcher and index.

Copper moves recognized legacy files from `Tasks/Issues/`, `Tasks/Projects/`,
and their archived equivalents when opening a Vault. IDs, metadata, and note
references are preserved; ordinary notes in those folders stay where they are.
Conflicting files are never overwritten. Task archives use
`.copper/tasks/archive/issues/` and `.copper/tasks/archive/projects/`. The hidden
folder holds portable task sources; the SQLite index and app preferences stay
in app data. Copper does not add `.copper` to `.gitignore`.

Tasks mode uses a compact task navigation pane and one full-width issue canvas.
It includes All issues, user-managed Pinned and Projects navigation, project
Overview, Issues, and Board tabs, searchable and filterable issue lists, and
pointer- plus keyboard-accessible kanban movement. Set statuses, priorities,
labels, and due dates; customize a project’s workflow; and keep multiple task
tabs open alongside your notes. Issue and project
forms reuse compact property controls, native date fields, and dismissible
detail sheets. Failed writes keep the current draft or restore the optimistic
board order so the user can retry. These views still read and write only the
same `type: issue` and `type: project` Markdown frontmatter described above;
saved views, dependencies, milestones, and note-checkbox ingestion remain
separately scoped in `tasks-advanced-workflows`.

**Move to Trash…** sends a confirmed file or folder to the operating system’s
Trash/Recycle Bin after an in-Vault path check. Copper never falls back to
permanent deletion when that operation fails. Recovery is handled through the
operating system.

## Tests

These are the same three steps GitHub Actions runs:

```sh
mise run test
mise run typecheck
mise run lint
```

`mise run lint` and `mise run format` use [Biome](https://biomejs.dev/). Use `mise run test` (Vitest), not a separate test runner.

Or run them together:

```sh
mise run check
```

## Production build

Download installers from [GitHub Releases](https://github.com/antick/copper/releases/latest).
See [the installation guide](docs/INSTALL.md) for macOS, Windows, and Linux.
The app version is **0.5.0**. Public macOS installers support Apple Silicon only and are Developer ID signed
and Apple-notarized, with in-app updates. Windows installers remain unsigned;
Windows and Linux updates use the latest installer. The maintainer process is in [docs/release/github.md](docs/release/github.md).

```sh
mise run install
mise run package
```

This produces local test artifacts under `apps/desktop/release/` and never publishes them.
Public releases follow the approved installer policy and checks in
[SECURITY.md](SECURITY.md) and [docs/release/github.md](docs/release/github.md).

Outstanding work and release prerequisites are tracked in
[GitHub issues](https://github.com/antick/copper/issues).

## Planning and specifications

Use the repo-local OpenSpec workflow for future changes. Start with
[the workflow guide](openspec/README.md) and
[existing-product baseline](openspec/baseline.md). Current specs capture core
contracts; the linked source inventory preserves the existing docs and tests,
including areas that still need deeper specification. Run `pnpm run specs:check`
to validate specs and `pnpm run specs list --specs` to browse capabilities.

## License

Copper is licensed under the [MIT License](LICENSE).
