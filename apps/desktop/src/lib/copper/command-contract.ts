import { defaultPreferences } from "../../../shared/preferences";
import { OFFERED_LANGUAGES } from "../../../shared/speech";

// The bridge accepts data, never executable callbacks or renderer trust flags.
type Rule = (value: unknown) => boolean;
const text: Rule = (value) => typeof value === "string";
const number: Rule = (value) =>
  typeof value === "number" && Number.isFinite(value);
const boolean: Rule = (value) => typeof value === "boolean";
const record: Rule = (value) =>
  value !== null &&
  typeof value === "object" &&
  (Object.getPrototypeOf(value) === Object.prototype ||
    Object.getPrototypeOf(value) === null);
const strings: Rule = (value) => Array.isArray(value) && value.every(text);
const nullable =
  (rule: Rule): Rule =>
  (value) =>
    value === null || rule(value);
const optional =
  (rule: Rule): Rule =>
  (value) =>
    value === undefined || rule(value);
const object =
  (fields: Record<string, Rule>): Rule =>
  (value) =>
    record(value) &&
    Object.keys(value as object).every((key) => Object.hasOwn(fields, key)) &&
    Object.entries(fields).every(([key, rule]) =>
      rule((value as Record<string, unknown>)[key]),
    );
const list =
  (rule: Rule): Rule =>
  (value) =>
    Array.isArray(value) && value.every(rule);
const workflow = list(
  object({ id: text, label: text, category: text, hidden: optional(boolean) }),
);
const sha256: Rule = (value) =>
  typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const spokenLanguage: Rule = (value) =>
  typeof value === "string" && OFFERED_LANGUAGES.includes(value);
const vault = { vaultId: sha256 };
const file = { ...vault, path: text };
const entity = { ...vault, id: text };
const draft = object({
  title: text,
  start: text,
  end: text,
  repeat: nullable(text),
  place: text,
  notes: text,
  remind: nullable(number),
});
const issueFields = {
  title: optional(text),
  status: optional(text),
  priority: optional(text),
  project: optional(nullable(text)),
  labels: optional(strings),
  due: optional(nullable(text)),
  parent: optional(nullable(text)),
  blockedBy: optional(strings),
  planned: optional(nullable(text)),
  repeat: optional(nullable(text)),
  estimate: optional(nullable(number)),
  rank: optional(text),
  body: optional(text),
};
const projectFields = {
  title: optional(text),
  status: optional(text),
  labels: optional(strings),
  start: optional(nullable(text)),
  target: optional(nullable(text)),
  icon: optional(text),
  workflow: optional(workflow),
  review: optional(nullable(text)),
  reviewed: optional(nullable(text)),
  body: optional(text),
};
const preferences = Object.fromEntries(
  Object.entries(defaultPreferences).map(([name, value]) => [
    name,
    optional(
      typeof value === "boolean"
        ? boolean
        : typeof value === "number"
          ? number
          : text,
    ),
  ]),
);
const settings = object({
  theme: text,
  lightTheme: text,
  darkTheme: text,
  fontFamily: optional(text),
  fontSize: number,
  lineHeight: number,
  tabSize: number,
  wrapping: boolean,
  formatBar: optional(boolean),
  calculations: optional(boolean),
  spellCheck: optional(boolean),
  currencyRates: optional(boolean),
  accentColor: optional(text),
  attachmentFolder: text,
  libraryFolder: optional(text),
  templatesFolder: optional(text),
  hiddenFolders: optional(strings),
  navigationLayout: text,
  issueIdPrefix: text,
  captureShortcut: optional(text),
  captureCopiedText: optional(boolean),
  ...preferences,
});
const sessionTabs = list(
  object({
    path: text,
    preview: boolean,
    group: optional(object({ name: text, color: text, collapsed: boolean })),
  }),
);
const session = object({
  tabs: sessionTabs,
  activePath: nullable(text),
  notesSplit: optional(
    nullable(
      object({
        panes: list(object({ tabs: sessionTabs, activePath: nullable(text) })),
        focusedIndex: number,
        sizes: nullable(list(number)),
      }),
    ),
  ),
  leftCollapsed: boolean,
  rightCollapsed: boolean,
  favorites: strings,
  workspaceMode: text,
  tasksView: text,
  tasksProject: nullable(text),
  tasksDestination: text,
  tasksProjectView: text,
  tasksTabs: list(record),
  activeTasksTabId: nullable(text),
  tasksProjectOrder: strings,
  tasksPinnedProjects: strings,
  tasksViews: optional(list(record)),
  tasksListColumnWidths: record,
  journalView: optional(record),
  savedSearches: optional(
    list(
      object({
        id: text,
        name: text,
        query: text,
        view: optional(text),
        groupBy: optional(text),
        sortBy: optional(text),
        descending: optional(boolean),
        columns: optional(strings),
        filters: optional(
          list(object({ property: text, test: text, value: text })),
        ),
      }),
    ),
  ),
  folderStyles: optional(record),
  folderTemplates: optional(record),
  journalCalendar: optional(boolean),
  todaySections: optional(object({ order: strings, hidden: strings })),
  layouts: optional(
    list(
      object({
        name: text,
        panes: list(object({ paths: strings, active: optional(text) })),
        focus: number,
      }),
    ),
  ),
  pinnedSearches: optional(strings),
});

const assistantRequest: Record<string, Rule> = {
  ...vault,
  requestId: text,
  /** Files that the text comes from, which main checks. */
  origin: strings,
  task: (value) =>
    [
      "summary",
      "explain",
      "organize",
      "diagram",
      "rewrite",
      "formula",
      "ask",
      "ideas",
      "draft",
      "question",
    ].includes(value as string),
  template: optional(text),
  instruction: optional(text),
  sources: list(
    object({
      title: text,
      path: text,
      page: optional(number),
      text,
    }),
  ),
  folders: optional(strings),
  tags: optional(strings),
};

const commands: Record<string, Record<string, Rule>> = {
  export_note: {
    format: (value) => value === "pdf" || value === "html",
    name: text,
    html: text,
  },
  export_job: {},
  finish_export: { error: optional(text) },
  export_file: {
    format: (value) => value === "docx" || value === "epub",
    name: text,
    /** Base64, because commands only carry plain data. */
    data: text,
  },
  export_site: { name: text, pages: list(object({ path: text, html: text })) },
  viewer: {
    action: text,
    id: optional(text),
    value: optional(text),
    hash: optional(text),
  },
  app_info: {},
  open_note_window: { ...file, float: boolean },
  note_window: {
    action: text,
    path: optional(text),
    text: optional(text),
    seconds: optional(number),
  },
  floating_shortcut: {},
  stay_on_top: { on: optional(boolean) },
  edit_selection: {
    action: (value) =>
      ["cut", "copy", "paste", "paste-plain"].includes(value as string),
  },
  add_spelling_word: { word: text },
  currency_rates: {},
  list_recent_vaults: {},
  pick_vault_folder: {},
  open_vault: { path: text },
  close_vault: vault,
  vault_tree: vault,
  resolve_path: file,
  read_file: { ...file, encoding: optional(text) },
  convert_to_utf8: { ...file, encoding: text, expectedHash: sha256 },
  list_note_versions: file,
  note_version_text: { ...file, version: number, encoding: optional(text) },
  binary_file_metadata: file,
  read_binary_file: file,
  save_file: { ...file, contents: text, expectedHash: optional(text) },
  create_file: { ...file, contents: optional(text) },
  create_folder: file,
  preview_rename: { ...vault, from: text, to: text },
  rename_path: {
    ...vault,
    from: text,
    to: text,
    review: optional(text),
    after: optional(text),
    undo: optional(text),
  },
  archive_file: file,
  restore_file: file,
  trash_path: file,
  duplicate_file: file,
  list_locks: vault,
  set_lock: { ...file, locked: boolean },
  file_facts: file,
  show_in_folder: file,
  open_in_app: file,
  import_attachment: { ...vault, sourcePath: text, attachmentFolder: text },
  save_pasted_image: {
    ...vault,
    attachmentFolder: text,
    name: text,
    data: text,
  },
  add_pdf_to_library: { ...vault, libraryFolder: text },
  clip_web_page: { ...vault, requestId: text, url: text },
  save_web_clip: {
    ...vault,
    requestId: text,
    clip: object({
      title: text,
      folder: text,
      attachmentFolder: text,
      contents: text,
      pictures: list(object({ url: text, target: text })),
    }),
  },
  cancel_web_clip: { requestId: text },
  capture_note: { ...vault, body: text },
  open_capture: {},
  terminal_command: {
    action: optional((value) => value === "add" || value === "remove"),
  },
  capture_shortcut: {},
  capture_state: {},
  capture_close: {},
  capture_copied_text: { start: boolean },
  capture_open_main: {},
  create_library_note: file,
  find_library_note: file,
  reading_list: vault,
  open_pdf_externally: file,
  rebuild_vault_index: vault,
  index_open_vault: vault,
  index_file_path: file,
  index_file_paths: { ...vault, paths: strings },
  remove_indexed_file: file,
  search_vault: { ...vault, query: text, folder: optional(text) },
  search_passages: {
    ...vault,
    query: text,
    matchCase: optional(boolean),
    wholeWord: optional(boolean),
    pattern: optional(boolean),
    path: optional(text),
    any: optional(boolean),
  },
  load_synonyms: vault,
  save_synonyms: { ...vault, groups: list(strings) },
  suggest_links: { ...vault, query: text, path: text },
  suggest_paragraphs: { ...vault, query: text, path: text },
  link_map: vault,
  rename_property: { ...vault, from: text, to: text },
  undo_property_rename: { ...vault, token: text },
  list_tags: vault,
  rename_tag: { ...vault, from: text, to: text },
  undo_tag_rename: { ...vault, token: text },
  unused_images: vault,
  trash_unused_images: { ...vault, paths: strings },
  list_note_records: { ...vault, query: optional(text), self: optional(text) },
  note_path_by_title: { ...vault, title: text },
  list_notes: { ...vault, folder: optional(text) },
  read_properties: file,
  update_properties: {
    ...file,
    values: record,
  },
  move_note_property: {
    ...file,
    name: text,
    value: (value) => text(value) || number(value) || boolean(value),
  },
  list_backlinks: file,
  list_mentions: file,
  link_mentions: { ...file, sources: strings },
  list_note_todos: vault,
  change_note_todo: {
    ...file,
    line: number,
    raw: text,
    change: object({
      done: optional(boolean),
      due: optional(nullable(text)),
      priority: optional(nullable(text)),
      repeat: optional(nullable(text)),
      undo: optional(object({ raw: text, next: text })),
    }),
  },
  calendar_events: { ...vault, from: text, to: text },
  create_calendar_event: { ...vault, file: optional(text), event: draft },
  update_calendar_event: {
    ...vault,
    before: object({
      file: text,
      uid: text,
      occurrence: nullable(text),
      start: text,
    }),
    event: draft,
    only: boolean,
  },
  delete_calendar_event: {
    ...file,
    uid: text,
    occurrence: nullable(text),
    only: boolean,
  },
  import_calendar: vault,
  export_calendars: vault,
  note_todo_to_issue: { ...file, line: number, raw: text },
  check_vault: vault,
  has_other_settings: vault,
  start_recording: {
    ...vault,
    attachmentFolder: text,
    name: text,
    data: text,
  },
  append_recording: { ...file, data: text },
  end_recording: { ...file, keep: boolean },
  read_sound: file,
  speech_model: {},
  download_speech_model: {},
  cancel_speech_download: {},
  remove_speech_model: {},
  stop_speech: {},
  write_speech: { sound: text, language: optional(spokenLanguage) },
  note_opened: file,
  load_settings: {},
  export_settings: {},
  import_settings: {},
  save_settings: { settings },
  load_sketch_library: {},
  save_sketch_library: { items: list(record) },
  load_session: vault,
  focus_desktop: {
    theme: text,
    running: boolean,
    active: boolean,
    shortcut: boolean,
    label: text,
    clock: text,
    event: text,
    body: optional(text),
  },
  load_focus: vault,
  save_focus: { ...vault, raw: text, revision: sha256 },
  load_review: vault,
  save_review: { ...vault, raw: text, revision: sha256 },
  load_habits: vault,
  save_habits: { ...vault, raw: text, revision: sha256 },
  save_session: { ...vault, session },
  list_issues: { ...vault, includeArchived: optional(boolean) },
  get_issue: entity,
  create_issue: {
    journalSource: optional(text),
    ...vault,
    ...issueFields,
    title: text,
    afterId: optional(nullable(text)),
  },
  update_issue: { ...entity, ...issueFields, undo: optional(boolean) },
  move_issue: {
    ...entity,
    status: optional(text),
    afterId: optional(nullable(text)),
    beforeId: optional(nullable(text)),
  },
  add_issue_comment: { ...entity, body: text },
  update_issue_comment: { ...entity, commentId: text, body: text },
  delete_issue_comment: { ...entity, commentId: text },
  issue_activity: entity,
  release_issue: entity,
  answer_issue: {
    ...entity,
    action: (value) =>
      ["answer", "approve", "changes"].includes(value as string),
    text: optional(text),
  },
  list_projects: vault,
  get_project: entity,
  create_project: { ...vault, ...projectFields, name: text },
  update_project: { ...entity, ...projectFields },
  update_project_workflow: {
    ...entity,
    workflow,
    archivedStatusId: optional(text),
    fallbackStatusId: optional(text),
  },
  archive_project: entity,
  delete_project: entity,
  list_journal_entries: { ...vault, includeArchived: optional(boolean) },
  list_journal_problems: vault,
  create_journal_entry: { ...vault, body: text },
  update_journal_entry: {
    ...file,
    body: optional(text),
    pinned: optional(boolean),
    expectedHash: sha256,
  },
  archive_journal_entry: { ...file, expectedHash: optional(text) },
  restore_journal_entry: file,
  delete_journal_entry: file,
  git_status: vault,
  git_diff: file,
  git_history: file,
  git_version: { ...file, commit: text, from: optional(text) },
  git_publish: { ...vault, commitMessage: optional(text) },
  git_enable: vault,
  assistant_state: {},
  assistant_save_config: { config: record },
  assistant_save_key: { provider: text, key: text },
  assistant_reset_secrets: {},
  assistant_models: { provider: text },
  assistant_test: { provider: text },
  assistant_claude_status: {},
  assistant_chatgpt: { action: text, clientId: optional(text) },
  load_vault_assistant: vault,
  save_vault_assistant: {
    ...vault,
    rules: object({
      folders: strings,
      readOnly: strings,
      tags: strings,
      styleNote: text,
    }),
  },
  load_note_marks: vault,
  save_note_marks: { ...file, marks: text },
  mcp_setup: { vaultId: optional(text) },
  assistant_preview: assistantRequest,
  assistant_preview_link: { ...file, requestId: text, url: text },
  assistant_run: assistantRequest,
  assistant_summarize_link: { ...file, requestId: text, url: text },
  assistant_cancel: { requestId: text },
  assistant_run_routine: { id: text },
  check_for_update: {},
  download_update: {},
  install_update: {},
};

export const MAX_COMMAND_BYTES = 32 * 1024 * 1024;
const MAX_DATA_DEPTH = 32;
function dataOnly(value: unknown, depth = 0): boolean {
  if (depth > MAX_DATA_DEPTH) return false;
  if (
    value === null ||
    value === undefined ||
    text(value) ||
    boolean(value) ||
    number(value)
  )
    return true;
  if (Array.isArray(value))
    return value.every((item) => dataOnly(item, depth + 1));
  return (
    record(value) &&
    Object.entries(value as object).every(
      ([key, item]) =>
        !["__proto__", "prototype", "constructor"].includes(key) &&
        dataOnly(item, depth + 1),
    )
  );
}

export function validateInvocation(
  command: unknown,
  args: unknown,
): Record<string, unknown> {
  const payload = args === undefined ? {} : args;
  if (
    typeof command !== "string" ||
    !Object.hasOwn(commands, command) ||
    !dataOnly(payload) ||
    !object(commands[command])(payload) ||
    JSON.stringify(payload).length > MAX_COMMAND_BYTES
  ) {
    throw new Error("Invalid Copper command or arguments");
  }
  return payload as Record<string, unknown>;
}
