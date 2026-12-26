import { EditorView } from "@codemirror/view";
import { Vim, vim } from "@replit/codemirror-vim";
import { runCommand } from "@/app/commands/registry";

let ready = false;
function defineCommands() {
  if (ready) return;
  ready = true;
  Vim.defineEx("write", "w", () => runCommand("save"));
  Vim.defineEx("quit", "q", () => runCommand("close-tab"));
  Vim.defineEx("wq", "wq", () => {
    runCommand("save");
    runCommand("close-tab");
  });
}

export function vimKeys() {
  defineCommands();
  return [
    // The status line shows the mode and what is typed after a colon.
    vim({ status: true }),
    EditorView.theme({
      ".cm-vim-panel": {
        padding: "2px 14px",
        color: "var(--text-secondary)",
        fontSize: "12px",
      },
      ".cm-vim-panel input": {
        color: "var(--text-primary)",
        background: "transparent",
        border: "0",
        outline: "0",
      },
      "&.cm-focused .cm-fat-cursor": {
        background: "var(--accent)",
        color: "var(--editor-bg)",
      },
    }),
  ];
}
