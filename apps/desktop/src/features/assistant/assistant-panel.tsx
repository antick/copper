import {
  keepPreviousData,
  type QueryClient,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Check, LoaderCircle, Plus, Sparkles, X } from "lucide-react";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { IconButton } from "@/components/ui/icon-button";
import { Tooltip } from "@/components/ui/tooltip";
import {
  type AssistantTarget,
  closeAssistant,
  useAssistant,
} from "@/features/assistant/assistant-store";
import {
  appendBlock,
  explanationBlock,
  insertBelowLink,
  sourceLinks,
  summaryBlock,
  webLinks,
  withoutFrontmatter,
  withTag,
} from "@/features/assistant/note-insertions";
import { useAssistantState } from "@/features/assistant/queries";
import { useAssistantRun } from "@/features/assistant/use-assistant-run";
import { createDiagramBoard } from "@/features/boards/create-diagram-board";
import { MarkdownBlock } from "@/features/boards/markdown-block";
import { withDocumentWriteLock } from "@/features/editor/document-write-lock";
import { fileKeys } from "@/features/editor/file-keys";
import { useVaultTree } from "@/features/file-tree/queries";
import {
  type FileTreeNode,
  withoutHiddenFolders,
} from "@/features/file-tree/types";
import { journalNotePath } from "@/features/journal/journal-notes";
import { changeNote } from "@/features/library/change-note";
import { companionNote } from "@/features/library/companion-note";
import { useSettings } from "@/features/settings/settings-provider";
import { vaultKeys } from "@/features/vault/queries";
import { copper } from "@/lib/copper";
import { flushOpenDocuments } from "@/lib/copper/events";
import { indexSavedFile } from "@/lib/copper/index-saved";
import type { JournalEntry } from "@/lib/copper/journal";
import type { SearchHit } from "@/lib/copper/search";
import { fileName } from "@/lib/paths";
import {
  type AssistantRequest,
  type AssistantResult,
  type AssistantSource,
  assistantProvider,
  CHATGPT_USAGE_URL,
  type OrganizeSuggestions,
  parseSuggestions,
  resolveCitations,
  SUMMARY_TEMPLATES,
  type SummaryTemplate,
} from "../../../shared/assistant";
import { type Diagram, parseDiagram } from "../../../shared/diagram";
import {
  isArchivedPath,
  isHiddenTaskContent,
} from "../../../shared/task-paths";
import {
  isArchivedNote,
  linkTarget,
  relativePath,
} from "../../../shared/vault-links";
import "./assistant.css";

const isPdf = (path: string) => /\.pdf$/i.test(path);

interface PanelProps {
  vaultId: string;
  /** Opens any Vault file, or a Journal entry in Journal. */
  onOpenPath: (path: string) => void;
  onMoveNote: (from: string, to: string) => Promise<void>;
  onOpenSettings: () => void;
}

export function AssistantPanel({
  hidden = false,
  ...props
}: PanelProps & { hidden?: boolean }) {
  const { target, request } = useAssistant();
  const heading = useRef<HTMLHeadingElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: each request moves focus to its panel
  useEffect(() => heading.current?.focus(), [request]);
  if (!target) return null;
  const titles: Record<AssistantTarget["kind"], string> = {
    summary: "Summarize",
    entries: "Summarize",
    explain: "Explain",
    organize: "Organize",
    entry: "Organize",
    links: "Summarize links",
    diagram: "Draw as board",
  };
  const subject =
    target.kind === "entry"
      ? "Journal entry"
      : target.kind === "entries"
        ? target.title
        : fileName(target.path);
  return (
    <aside
      className="copper-assistant"
      aria-label="Assistant"
      hidden={hidden}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.defaultPrevented) closeAssistant();
      }}
    >
      <header>
        <Sparkles size={15} strokeWidth={1.75} aria-hidden />
        <h2 ref={heading} tabIndex={-1}>
          {titles[target.kind]}
        </h2>
        <span className="copper-assistant-subject">{subject}</span>
        <Tooltip content="Close assistant">
          <IconButton label="Close assistant" onClick={closeAssistant}>
            <X size={15} strokeWidth={1.75} />
          </IconButton>
        </Tooltip>
      </header>
      <div className="copper-scroll copper-assistant-body">
        <TargetView key={request} target={target} {...props} />
      </div>
      <ProviderFooter onOpenSettings={props.onOpenSettings} />
    </aside>
  );
}

function TargetView({
  target,
  ...props
}: PanelProps & { target: AssistantTarget }) {
  switch (target.kind) {
    case "explain":
      return <ExplainView target={target} {...props} />;
    case "summary":
      return <SummaryView path={target.path} {...props} />;
    case "entries":
      return (
        <SummaryView entries={target.entries} title={target.title} {...props} />
      );
    case "links":
      return <LinksView path={target.path} {...props} />;
    case "organize":
      return <OrganizeView path={target.path} {...props} />;
    case "diagram":
      return <DiagramView path={target.path} {...props} />;
    case "entry":
      return <OrganizeView entry={target.entry} {...props} />;
  }
}

function ProviderFooter({ onOpenSettings }: { onOpenSettings: () => void }) {
  const state = useAssistantState().data;
  const provider = assistantProvider(state?.config.provider);
  if (!state || !provider) return null;
  const model = state.config.models[provider.id] ?? provider.defaultModel;
  return (
    <footer>
      <span>
        {provider.id === "chatgpt" ? "Using ChatGPT plan" : provider.label}
        {model ? ` · ${model}` : ""}
      </span>
      {provider.id === "chatgpt" ? (
        <a href={CHATGPT_USAGE_URL}>Manage usage</a>
      ) : (
        <button type="button" onClick={onOpenSettings}>
          Settings
        </button>
      )}
    </footer>
  );
}

function RunError({
  message,
  code,
  onRetry,
  onOpenSettings,
}: {
  message: string;
  code?: string;
  onRetry: () => void;
  onOpenSettings: () => void;
}) {
  const settings = ["auth", "setup", "signed_out", "plan"].some(
    (item) => code === `assistant_${item}`,
  );
  return (
    <div className="copper-assistant-error" role="alert">
      <p>{message}</p>
      <div className="copper-assistant-actions">
        {code === "assistant_plan_limit" ? (
          <a className="copper-settings-action" href={CHATGPT_USAGE_URL}>
            Manage usage
          </a>
        ) : null}
        <button
          type="button"
          className="copper-settings-action"
          onClick={onRetry}
        >
          Try again
        </button>
        {settings ? (
          <button
            type="button"
            className="copper-settings-action"
            onClick={onOpenSettings}
          >
            Open settings
          </button>
        ) : null}
      </div>
    </div>
  );
}

function Running({ label, onCancel }: { label: string; onCancel: () => void }) {
  return (
    <div className="copper-assistant-actions" role="status">
      <LoaderCircle
        className="copper-assistant-spinner"
        size={14}
        aria-hidden
      />
      <span>{label}</span>
      <button
        type="button"
        className="copper-settings-action"
        onClick={onCancel}
      >
        Cancel
      </button>
    </div>
  );
}

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** A write the user asked for, with its outcome. */
function useWrite() {
  const [state, setState] = useState<{
    busy?: boolean;
    error?: string;
    path?: string;
  }>({});
  const run = useCallback(async (write: () => Promise<string>) => {
    setState({ busy: true });
    try {
      setState({ path: await write() });
    } catch (error) {
      setState({ error: errorText(error) });
    }
  }, []);
  const reset = useCallback(() => setState({}), []);
  return { ...state, run, reset };
}

function WriteButton({
  write,
  label,
  done = "Added to",
  onWrite,
  onOpenPath,
}: {
  write: ReturnType<typeof useWrite>;
  label: string;
  /** What the note says before the name of the file. */
  done?: string;
  onWrite: () => Promise<string>;
  onOpenPath: (path: string) => void;
}) {
  const { path } = write;
  return (
    <>
      {path ? (
        <div className="copper-assistant-actions" role="status">
          <Check size={14} aria-hidden />
          <span>
            {done} {fileName(path)}
          </span>
          <button
            type="button"
            className="copper-settings-action"
            onClick={() => onOpenPath(path)}
          >
            Open
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="copper-settings-action copper-assistant-primary"
          disabled={write.busy}
          onClick={() => void write.run(onWrite)}
        >
          {label}
        </button>
      )}
      {write.error ? (
        <p className="copper-assistant-error" role="alert">
          Couldn’t save: {write.error}
        </p>
      ) : null}
    </>
  );
}

/** The note an answer about a file belongs in: the note, or a PDF's note. */
async function noteFor(
  queryClient: QueryClient,
  vaultId: string,
  path: string,
): Promise<string> {
  if (!isPdf(path)) return path;
  return companionNote(queryClient, vaultId, path);
}

async function readNote(vaultId: string, path: string): Promise<string> {
  await flushOpenDocuments(vaultId);
  const [contents] = await copper.files.read(vaultId, path);
  return contents;
}

async function readSources(
  vaultId: string,
  path: string,
): Promise<AssistantSource[]> {
  if (isPdf(path)) {
    const { pdfSources } = await import("@/features/assistant/pdf-text");
    return pdfSources(vaultId, path);
  }
  return [
    {
      title: fileName(path),
      path,
      text: withoutFrontmatter(await readNote(vaultId, path)),
    },
  ];
}

function entrySource(entry: JournalEntry): AssistantSource {
  return {
    title: new Date(entry.created).toLocaleString(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }),
    path: entry.path,
    text: entry.body,
  };
}

function SummaryView({
  vaultId,
  path,
  entries,
  title = "",
  onOpenPath,
  onOpenSettings,
}: PanelProps & { path?: string; entries?: JournalEntry[]; title?: string }) {
  const queryClient = useQueryClient();
  const [template, setTemplate] = useState<SummaryTemplate>("overview");
  const run = useAssistantRun<
    AssistantResult & { sources: AssistantSource[]; template: SummaryTemplate }
  >();
  const write = useWrite();
  // The file can move after its text was read.
  const sourcesNow = (sources: AssistantSource[]) =>
    path ? sources.map((source) => ({ ...source, path })) : sources;
  // Preview links start from the likely note; saving makes its own.
  const home = path?.replace(/\.pdf$/i, ".md") ?? "Journal summary.md";

  function start() {
    write.reset();
    void run.start(async (requestId, signal) => {
      const sources = path
        ? await readSources(vaultId, path)
        : [...(entries ?? [])].reverse().map(entrySource);
      signal.throwIfAborted();
      const result = await copper.assistant.run({
        requestId,
        task: "summary",
        template,
        sources,
      });
      return { ...result, sources, template };
    });
  }

  async function save(): Promise<string> {
    const { result } = run;
    if (!result) throw new Error("There is no summary to save.");
    const block = (note: string) =>
      summaryBlock(
        result.template,
        resolveCitations(
          result.text,
          sourceLinks(sourcesNow(result.sources), note),
        ),
        result.model,
      );
    if (path) {
      const note = await noteFor(queryClient, vaultId, path);
      await changeNote(queryClient, vaultId, note, (contents) =>
        appendBlock(contents, block(note)),
      );
      return note;
    }
    const tree = await copper.files.tree(vaultId);
    const note = journalNotePath(
      `Journal summary ${title}`,
      new Set(allPaths(tree)),
    );
    await copper.files.createFile(
      vaultId,
      note,
      `# Journal summary: ${title}\n\n${block(note)}\n`,
    );
    await indexSavedFile(vaultId, note);
    await queryClient.invalidateQueries({ queryKey: ["vault", vaultId] });
    return note;
  }

  const running = run.status === "running";
  return (
    <>
      <fieldset className="copper-assistant-templates" disabled={running}>
        <legend>Template</legend>
        {SUMMARY_TEMPLATES.map((item) => (
          <label key={item.id}>
            <input
              type="radio"
              name="summary-template"
              checked={template === item.id}
              onChange={() => setTemplate(item.id)}
            />
            {item.label}
          </label>
        ))}
      </fieldset>
      {entries ? (
        <p className="copper-assistant-note">
          {entries.length} {entries.length === 1 ? "entry" : "entries"} will be
          sent.
        </p>
      ) : null}
      {running ? (
        <Running
          label={run.text ? "Writing…" : "Reading…"}
          onCancel={run.cancel}
        />
      ) : (
        <button
          type="button"
          className="copper-settings-action copper-assistant-primary"
          disabled={entries?.length === 0}
          onClick={start}
        >
          {run.status === "done" ? "Summarize again" : "Summarize"}
        </button>
      )}
      {run.error ? (
        <RunError
          message={run.error}
          code={run.code}
          onRetry={start}
          onOpenSettings={onOpenSettings}
        />
      ) : null}
      {run.text ? (
        <MarkdownBlock
          className="copper-assistant-answer"
          source={
            run.result
              ? resolveCitations(
                  run.text,
                  sourceLinks(sourcesNow(run.result.sources), home),
                )
              : run.text
          }
          path={home}
          vaultId={vaultId}
          onOpenPath={onOpenPath}
        />
      ) : null}
      {run.result ? (
        <WriteButton
          write={write}
          label={path ? "Add to note" : "Save as note"}
          onWrite={save}
          onOpenPath={onOpenPath}
        />
      ) : null}
    </>
  );
}

function ExplainView({
  target,
  vaultId,
  onOpenPath,
  onOpenSettings,
}: PanelProps & { target: Extract<AssistantTarget, { kind: "explain" }> }) {
  const queryClient = useQueryClient();
  const { status, text, result, error, code, start, cancel } =
    useAssistantRun<AssistantResult>();
  const write = useWrite();
  const { path, quote } = target;
  const explain = useCallback(
    () =>
      void start((requestId) =>
        copper.assistant.run({
          requestId,
          task: "explain",
          sources: [{ title: fileName(path), path, text: quote }],
        }),
      ),
    [start, path, quote],
  );
  // Runs once, not again when the file moves.
  const firstRun = useRef(explain);
  useEffect(() => firstRun.current(), []);

  async function insert(): Promise<string> {
    if (!result) throw new Error("There is no explanation to save.");
    const note = await noteFor(queryClient, vaultId, target.path);
    const [link] = sourceLinks(
      [{ title: "", path: target.path, page: target.page, text: "" }],
      note,
    );
    await changeNote(queryClient, vaultId, note, (contents) =>
      appendBlock(
        contents,
        explanationBlock(target.quote, result.text, result.model, link ?? null),
      ),
    );
    return note;
  }

  return (
    <>
      <blockquote className="copper-assistant-quote">{target.quote}</blockquote>
      {text ? (
        <MarkdownBlock
          className="copper-assistant-answer"
          source={text}
          path={target.path}
          vaultId={vaultId}
          onOpenPath={onOpenPath}
        />
      ) : null}
      {status === "running" ? (
        <Running label={text ? "Writing…" : "Thinking…"} onCancel={cancel} />
      ) : null}
      {status === "canceled" ? (
        <button
          type="button"
          className="copper-settings-action"
          onClick={explain}
        >
          Explain again
        </button>
      ) : null}
      {error ? (
        <RunError
          message={error}
          code={code}
          onRetry={explain}
          onOpenSettings={onOpenSettings}
        />
      ) : null}
      {result ? (
        <WriteButton
          write={write}
          label="Insert into note"
          onWrite={insert}
          onOpenPath={onOpenPath}
        />
      ) : null}
    </>
  );
}

const count = (amount: number, word: string) =>
  `${amount} ${word}${amount === 1 ? "" : "s"}`;

function DiagramView({
  path,
  vaultId,
  onOpenPath,
  onOpenSettings,
}: PanelProps & { path: string }) {
  const queryClient = useQueryClient();
  const { status, result, error, code, start, cancel } =
    useAssistantRun<AssistantResult>();
  const write = useWrite();
  const { reset } = write;
  const draw = useCallback(() => {
    reset();
    void start(async (requestId, signal) => {
      const sources = await readSources(vaultId, path);
      signal.throwIfAborted();
      return copper.assistant.run({ requestId, task: "diagram", sources });
    });
  }, [path, reset, start, vaultId]);
  // Runs once, not again when the file moves.
  const firstRun = useRef(draw);
  useEffect(() => firstRun.current(), []);

  const parsed = useMemo<{ value?: Diagram; error?: string }>(() => {
    if (!result) return {};
    try {
      return { value: parseDiagram(result.text) };
    } catch {
      return { error: "The model’s answer could not be read. Try again." };
    }
  }, [result]);
  const { value } = parsed;
  return (
    <>
      <p className="copper-assistant-note">
        Nothing is saved until you create the board.
      </p>
      {status === "running" ? (
        <Running label="Finding boxes and arrows…" onCancel={cancel} />
      ) : (
        <button type="button" className="copper-settings-action" onClick={draw}>
          Draw again
        </button>
      )}
      {error || parsed.error ? (
        <RunError
          message={error ?? parsed.error ?? ""}
          code={code}
          onRetry={draw}
          onOpenSettings={onOpenSettings}
        />
      ) : null}
      {value ? (
        <>
          <section>
            <h3>
              {count(value.nodes.length, "card")},{" "}
              {count(value.edges.length, "arrow")}
            </h3>
            <ul className="copper-assistant-list">
              {value.nodes.map(({ id, text }) => (
                <li key={id}>{text}</li>
              ))}
            </ul>
          </section>
          <WriteButton
            write={write}
            label="Create board"
            done="Saved as"
            onWrite={() =>
              createDiagramBoard(queryClient, vaultId, path, value)
            }
            onOpenPath={onOpenPath}
          />
        </>
      ) : null}
    </>
  );
}

function LinksView({ path, ...props }: PanelProps & { path: string }) {
  const links = useQuery({
    queryKey: ["assistant-links", props.vaultId, path],
    queryFn: async () => webLinks(await readNote(props.vaultId, path)),
    gcTime: 0,
    // Keeps the summaries on screen when the note moves.
    placeholderData: keepPreviousData,
  });
  if (links.isPending)
    return <p className="copper-assistant-note">Finding links…</p>;
  if (links.error)
    return (
      <p className="copper-assistant-error" role="alert">
        {errorText(links.error)}
      </p>
    );
  if (!links.data.length)
    return <p className="copper-assistant-note">This note has no web links.</p>;
  return (
    <>
      <p className="copper-assistant-note">
        Copper opens the page you choose and sends its text to the model.
      </p>
      <ul className="copper-assistant-list">
        {links.data.map((url) => (
          <LinkRow key={url} url={url} path={path} {...props} />
        ))}
      </ul>
    </>
  );
}

function LinkRow({
  url,
  path,
  vaultId,
  onOpenPath,
  onOpenSettings,
}: PanelProps & { url: string; path: string }) {
  const queryClient = useQueryClient();
  const run = useAssistantRun<AssistantResult & { title: string }>();
  const write = useWrite();
  const start = () =>
    void run.start((requestId) =>
      copper.assistant.summarizeLink(requestId, url),
    );
  async function insert(): Promise<string> {
    const { result } = run;
    if (!result) throw new Error("There is no summary to save.");
    await changeNote(queryClient, vaultId, path, (contents) => {
      const next = insertBelowLink(contents, url, result.title, result.text);
      if (next === null) throw new Error("The link is no longer in the note.");
      return next;
    });
    return path;
  }
  return (
    <li>
      <span className="copper-assistant-url">{url}</span>
      {run.text ? <p>{run.text}</p> : null}
      {run.status === "running" ? (
        <Running
          label={run.text ? "Writing…" : "Opening page…"}
          onCancel={run.cancel}
        />
      ) : !run.result && !run.error ? (
        <button
          type="button"
          className="copper-settings-action"
          aria-label={`Summarize ${url}`}
          onClick={start}
        >
          Summarize
        </button>
      ) : null}
      {run.error ? (
        <RunError
          message={run.error}
          code={run.code}
          onRetry={start}
          onOpenSettings={onOpenSettings}
        />
      ) : null}
      {run.result ? (
        <WriteButton
          write={write}
          label="Insert below link"
          onWrite={insert}
          onOpenPath={onOpenPath}
        />
      ) : null}
    </li>
  );
}

function allPaths(node?: FileTreeNode): string[] {
  return [
    ...(node?.path ? [node.path] : []),
    ...(node?.children ?? []).flatMap(allPaths),
  ];
}

function folderPaths(node?: FileTreeNode): string[] {
  if (node?.kind !== "directory") return [];
  if (
    node.path &&
    (isArchivedPath(node.path) || isHiddenTaskContent(node.path))
  )
    return [];
  return [
    ...(node.path ? [node.path] : []),
    ...(node.children ?? []).flatMap(folderPaths),
  ];
}

function OrganizeView({
  vaultId,
  path,
  entry: firstEntry,
  onMoveNote,
  onOpenSettings,
}: PanelProps & { path?: string; entry?: JournalEntry }) {
  const queryClient = useQueryClient();
  const tree = useVaultTree(vaultId);
  // Accepting a tag changes the entry, so later suggestions use the new one.
  const [entry, setEntry] = useState(firstEntry);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<ReadonlySet<string>>(new Set());
  const [failure, setFailure] = useState<string>();
  const { status, text, result, error, code, start, cancel } = useAssistantRun<
    AssistantResult & { folders: string[] }
  >();
  const { hiddenFolders } = useSettings();
  // The names of hidden folders are not for a model, or a place to move to.
  const treeData = useMemo(
    () => tree.data && withoutHiddenFolders(tree.data, hiddenFolders ?? []),
    [tree.data, hiddenFolders],
  );
  const treeReady = !tree.isPending;

  const suggest = useCallback(() => {
    setDone(new Set());
    setFailure(undefined);
    void start(async (requestId, signal) => {
      const current = path?.split("/").slice(0, -1).join("/");
      // A note leaves Archive only through Restore, never by a move.
      const folders =
        path && !isArchivedNote(path)
          ? folderPaths(treeData).filter((folder) => folder !== current)
          : [];
      const tags =
        queryClient
          .getQueryData<SearchHit[]>(vaultKeys.notes(vaultId, "all"))
          ?.flatMap((note) => note.tags) ?? [];
      const request: AssistantRequest = {
        requestId,
        task: "organize",
        sources: entry
          ? [entrySource(entry)]
          : await readSources(vaultId, path ?? ""),
        folders,
        tags: [...new Set(tags)],
      };
      signal.throwIfAborted();
      return { ...(await copper.assistant.run(request)), folders };
    });
  }, [entry, path, queryClient, start, treeData, vaultId]);
  // Runs once when the folder list is there, not again when a move changes it.
  const firstRun = useRef(suggest);
  firstRun.current = suggest;
  useEffect(() => {
    if (treeReady) firstRun.current();
  }, [treeReady]);

  const parsed = useMemo<{
    value?: OrganizeSuggestions;
    error?: string;
  }>(() => {
    if (!result) return {};
    try {
      return { value: parseSuggestions(result.text, result.folders) };
    } catch (reason) {
      return { error: errorText(reason) };
    }
  }, [result]);

  async function accept(key: string, apply: () => Promise<void>) {
    setBusy(true);
    setFailure(undefined);
    try {
      await apply();
      setDone((current) => new Set(current).add(key));
    } catch (reason) {
      setFailure(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  async function addTag(tag: string) {
    if (entry) {
      const next = await copper.journal.updateEntry(vaultId, entry.path, {
        body: withTag(entry.body, tag),
        expectedHash: entry.hash,
      });
      setEntry(next);
      await queryClient.invalidateQueries({
        queryKey: ["vault", vaultId, "journal"],
      });
      return;
    }
    if (!path) return;
    await withDocumentWriteLock(vaultId, path, async () => {
      await flushOpenDocuments(vaultId);
      const { values } = await copper.properties.read(vaultId, path);
      const current = [values.tags ?? []].flat().map(String);
      const payload = await copper.properties.update(vaultId, path, {
        tags: [...new Set([...current, tag])],
      });
      queryClient.setQueryData(fileKeys.detail(vaultId, path), payload);
      return payload;
    });
    await indexSavedFile(vaultId, path);
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: fileKeys.properties(vaultId, path),
      }),
      queryClient.invalidateQueries({ queryKey: ["vault", vaultId, "notes"] }),
    ]);
  }

  async function move(folder: string) {
    if (!path) return;
    await onMoveNote(path, `${folder}/${fileName(path)}`);
  }

  async function createIssue(title: string) {
    const source = entry?.path ?? path ?? "";
    const label = entry ? entrySource(entry).title : fileName(source);
    await copper.tasks.createIssue(vaultId, {
      title,
      // Issues live in .copper/tasks/issues, so the link starts there.
      body: `From [${label}](${linkTarget(relativePath(".copper/tasks/issues/x.md", source))})`,
    });
    await queryClient.invalidateQueries({
      queryKey: ["vault", vaultId, "tasks"],
    });
  }

  const row = (key: string, label: ReactNode, apply: () => Promise<void>) => (
    <li key={key}>
      <span>{label}</span>
      {done.has(key) ? (
        <span className="copper-assistant-done">
          <Check size={13} aria-hidden /> Added
        </span>
      ) : (
        <button
          type="button"
          className="copper-settings-action"
          disabled={busy}
          aria-label={`Accept ${typeof label === "string" ? label : key}`}
          onClick={() => void accept(key, apply)}
        >
          <Plus size={13} aria-hidden /> Accept
        </button>
      )}
    </li>
  );

  const value = parsed.value;
  const empty =
    value && !value.tags.length && !value.folder && !value.steps.length;
  return (
    <>
      <p className="copper-assistant-note">
        Nothing changes until you accept a suggestion.
      </p>
      {status === "running" || status === "idle" ? (
        <Running
          label={text ? "Finishing…" : "Looking for suggestions…"}
          onCancel={cancel}
        />
      ) : (
        <button
          type="button"
          className="copper-settings-action"
          onClick={suggest}
        >
          Suggest again
        </button>
      )}
      {error || parsed.error ? (
        <RunError
          message={error ?? parsed.error ?? ""}
          code={code}
          onRetry={suggest}
          onOpenSettings={onOpenSettings}
        />
      ) : null}
      {value?.tags.length ? (
        <section>
          <h3>Tags</h3>
          <ul className="copper-assistant-list copper-assistant-suggestions">
            {value.tags.map((tag) =>
              row(`tag:${tag}`, `#${tag}`, () => addTag(tag)),
            )}
          </ul>
        </section>
      ) : null}
      {value?.folder ? (
        <section>
          <h3>Move to</h3>
          <ul className="copper-assistant-list copper-assistant-suggestions">
            {row("folder", value.folder, () => move(value.folder ?? ""))}
          </ul>
        </section>
      ) : null}
      {value?.steps.length ? (
        <section>
          <h3>Create issues</h3>
          <ul className="copper-assistant-list copper-assistant-suggestions">
            {value.steps.map((step) =>
              row(`step:${step}`, step, () => createIssue(step)),
            )}
          </ul>
        </section>
      ) : null}
      {empty ? (
        <p className="copper-assistant-note">No suggestions for this one.</p>
      ) : null}
      {failure ? (
        <p className="copper-assistant-error" role="alert">
          Couldn’t apply it: {failure}
        </p>
      ) : null}
    </>
  );
}
