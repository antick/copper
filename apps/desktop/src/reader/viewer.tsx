import "@fontsource-variable/inter";
import "@fontsource-variable/lora";
import "@fontsource-variable/jetbrains-mono";
import "@/styles/globals.css";
import "@/styles/controls.css";
import "@/styles/editor.css";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import { WorkspaceTopBar } from "@/components/shell/workspace-top-bar";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { ViewerDocument } from "../../shared/viewer";
import { buildExportDocument, noteTitle } from "./export-document";
import { Reader } from "./reader";

const Editor = lazy(() => import("./standalone-editor"));
const bridge = window.viewer;
if (!bridge) throw Error("Missing viewer bridge");
const { request, subscribe, drop } = bridge;
type Tab = ViewerDocument & {
  draft: string;
  editing?: boolean;
  conflict?: boolean;
  anchor?: string;
};
/** The file beside this one that a wiki link names. */
function wikiFile(target: string) {
  const [name, ...heading] = target.split("#");
  const file = /\.[a-z\d]{1,8}$/i.test(name) ? name : `${name}.md`;
  return [encodeURI(file), ...heading.map(encodeURIComponent)].join("#");
}
function Viewer() {
  const [tabs, set] = useState<Tab[]>([]);
  const [id, activate] = useState("");
  const [error, report] = useState("");
  const [theme, choose] = useState(
    () => localStorage.getItem("viewer-theme") ?? "system",
  );
  const closed = useRef<Tab[]>([]);
  const tab = tabs.find((t) => t.id === id) ?? tabs[0];
  const dirty = tabs.some((t) => t.draft !== t.text);
  function patch(target: string, values: Partial<Tab>) {
    set((list) => list.map((t) => (t.id === target ? { ...t, ...values } : t)));
  }
  const fail = useCallback((e: unknown) => {
    report(String(e));
  }, []);
  function close(target: string) {
    const item = tabs.find((t) => t.id === target);
    if (
      !item ||
      (item.draft !== item.text && !confirm("Discard unsaved changes?"))
    )
      return;
    closed.current.unshift({ ...item, draft: item.text, editing: false });
    const old = closed.current.length > 8 ? closed.current.pop() : undefined;
    if (old) void request("close", old.id);
    set(tabs.filter((t) => t !== item));
  }
  function reopen() {
    const item = closed.current.shift();
    if (item) {
      set((list) => [...list, item]);
      activate(item.id);
      void reload(item);
    }
  }
  async function reload(item: Tab) {
    try {
      const file = JSON.parse(
        (await request("reload", item.id)) ?? "",
      ) as ViewerDocument;
      patch(item.id, {
        ...file,
        draft: file.text,
        conflict: false,
        editing: false,
      });
      report("");
    } catch (e) {
      fail(e);
    }
  }
  async function save() {
    if (!tab || tab.draft === tab.text) return;
    try {
      const hash = await request("save", tab.id, tab.draft, tab.hash);
      if (hash) patch(tab.id, { text: tab.draft, hash, conflict: false });
      report("");
    } catch (e) {
      fail(e);
    }
  }
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      document.documentElement.dataset.colorTheme =
        theme === "system" ? (media.matches ? "graphite" : "linen") : theme;
    };
    apply();
    media.addEventListener("change", apply);
    localStorage.setItem("viewer-theme", theme);
    return () => media.removeEventListener("change", apply);
  }, [theme]);
  useEffect(() => {
    const off = subscribe((event) => {
      if ("error" in event) return report(event.error);
      const { file, refresh, anchor } = event;
      const previous = closed.current.find((t) => t.id === file.id);
      if (previous && refresh) {
        Object.assign(previous, file, { draft: file.text });
        return;
      }
      closed.current = closed.current.filter((t) => t.id !== file.id);
      if (!refresh) activate(file.id);
      set((list) => {
        const old = list.find((t) => t.id === file.id);
        if (!old) return [...list, { ...file, draft: file.text, anchor }];
        return list.map((t) => {
          if (t !== old) return t;
          if (t.draft !== t.text)
            return { ...t, conflict: t.hash !== file.hash };
          return { ...t, ...file, draft: file.text, anchor };
        });
      });
    });
    void request("ready").catch(fail);
    function dropped(e: DragEvent) {
      e.preventDefault();
      for (const f of Array.from(e.dataTransfer?.files ?? []))
        void drop(f).catch(fail);
    }
    function over(e: DragEvent) {
      e.preventDefault();
    }
    window.addEventListener("drop", dropped);
    window.addEventListener("dragover", over);
    return () => {
      off();
      window.removeEventListener("drop", dropped);
      window.removeEventListener("dragover", over);
    };
  }, [fail]);
  useEffect(() => {
    document.title = tab ? `${tab.name} · Copper` : "Copper";
    function prevent(e: BeforeUnloadEvent) {
      if (dirty) {
        e.preventDefault();
        e.returnValue = true;
      }
    }
    function keys(e: KeyboardEvent) {
      if (!(e.metaKey || e.ctrlKey)) return;
      switch (e.key.toLowerCase()) {
        case "o":
          void request("pick").catch(fail);
          break;
        case "s":
          void save();
          break;
        case "w":
          if (tab) close(tab.id);
          else window.close();
          break;
        case "t":
          if (e.shiftKey) reopen();
          else return;
          break;
        default:
          return;
      }
      e.preventDefault();
    }
    window.addEventListener("beforeunload", prevent);
    window.addEventListener("keydown", keys);
    return () => {
      window.removeEventListener("beforeunload", prevent);
      window.removeEventListener("keydown", keys);
    };
  });
  const pos = tab ? tabs.indexOf(tab) : -1;
  return (
    <main className="viewer copper-pane-editor">
      <WorkspaceTopBar
        tabs={tabs.map((t) => ({
          id: t.id,
          label: t.name + (t.text !== t.draft ? " •" : ""),
        }))}
        tabListLabel="Markdown files"
        activeId={tab?.id}
        onActivateTab={activate}
        onPinTab={activate}
        onCloseTab={close}
        onReorderTab={(a, b) => {
          const next = [...tabs];
          next.splice(b, 0, ...next.splice(a, 1));
          set(next);
        }}
        canGoBack={pos > 0}
        canGoForward={pos >= 0 && pos < tabs.length - 1}
        onBack={() => activate(tabs[pos - 1].id)}
        onForward={() => activate(tabs[pos + 1].id)}
        actions={
          <>
            <button
              type="button"
              onClick={() => void request("pick").catch(fail)}
            >
              Open…
            </button>
            <select
              aria-label="Document actions"
              value=""
              onChange={(e) => {
                const action = e.target.value;
                if (action === "reopen") reopen();
                else if (["linen", "graphite", "system"].includes(action))
                  choose(action);
                else void request(action, tab?.id).catch(fail);
              }}
            >
              <option value="" disabled>
                More
              </option>
              <option value="reopen">Reopen closed tab</option>
              {tab && (
                <>
                  <option value="workspace">Open in workspace</option>
                  <option disabled={tab.draft !== tab.text} value="copy">
                    Copy file to Vault…
                  </option>
                  <option value="reveal">Show in folder</option>
                </>
              )}
              <optgroup label="Appearance">
                <option value="system">System</option>
                <option value="linen">Light</option>
                <option value="graphite">Dark</option>
              </optgroup>
            </select>
          </>
        }
      />
      {error && (
        <div role="alert">
          {error}{" "}
          <button type="button" onClick={() => report("")}>
            Dismiss
          </button>
        </div>
      )}
      {tab?.conflict && (
        <div role="alert">
          Changed on disk. Your draft is kept.{" "}
          <button
            type="button"
            onClick={() => {
              if (confirm("Discard draft and reload?")) void reload(tab);
            }}
          >
            Reload
          </button>
        </div>
      )}
      {tab ? (
        tab.editing ? (
          <>
            <div className="read-tools">
              <button
                type="button"
                onClick={() => patch(tab.id, { editing: false })}
              >
                Read
              </button>
              <button
                type="button"
                disabled={tab.draft === tab.text}
                onClick={() => void save()}
              >
                Save
              </button>
              {tab.draft !== tab.text ? "Unsaved changes" : "Saved"}
            </div>
            <Suspense fallback="Opening editor…">
              <Editor
                key={tab.id}
                tab={tab}
                changed={(draft) => patch(tab.id, { draft })}
              />
            </Suspense>
          </>
        ) : (
          <Reader
            key={tab.id}
            identity={tab.id}
            name={tab.name}
            source={tab.draft}
            reorder={(draft) => patch(tab.id, { draft })}
            anchor={tab.anchor}
            edit={() => patch(tab.id, { editing: true })}
            exportDocument={async (format) => {
              const html = await buildExportDocument({
                title: noteTitle(tab.name),
                source: tab.draft,
                image: async (path) =>
                  (await request("image", tab.id, path)) ?? undefined,
              });
              const result = await request("export", tab.id, html, format);
              return result === "saved"
                ? `${format === "pdf" ? "PDF" : "HTML"} export saved`
                : "Export canceled";
            }}
            image={(path) => request("image", tab.id, path)}
            link={(path) => void request("link", tab.id, path).catch(fail)}
            wiki={(target) =>
              void request("link", tab.id, wikiFile(target)).catch(fail)
            }
            showProperties
            issue={(text) => void request("issue", tab.id, text).catch(fail)}
          />
        )
      ) : (
        <button
          type="button"
          className="copper-empty"
          onClick={() => void request("pick")}
        >
          Open or drop a Markdown file
        </button>
      )}
    </main>
  );
}
const root = document.getElementById("root");
if (root)
  createRoot(root).render(
    <TooltipProvider>
      <Viewer />
    </TooltipProvider>,
  );
