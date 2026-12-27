export const PREVIEW_VAULT_TREE = {
  name: "demo-vault",
  path: "",
  kind: "directory",
  children: [
    {
      name: "Inbox",
      path: "Inbox",
      kind: "directory",
      children: ["copper.md", "quick-thought.md", "daily.md"].map((name) => ({
        name,
        path: `Inbox/${name}`,
        kind: "file",
      })),
    },
    {
      name: "assets",
      path: "assets",
      kind: "directory",
      children: [
        {
          name: "copper.png",
          path: "assets/copper.png",
          kind: "file",
          fileKind: "image",
          typeLabel: "PNG",
        },
      ],
    },
    {
      name: "attachments",
      path: "attachments",
      kind: "directory",
      children: [],
    },
    {
      name: "Boards",
      path: "Boards",
      kind: "directory",
      children: [
        {
          name: "Idea.excalidraw",
          path: "Boards/Idea.excalidraw",
          kind: "file",
          fileKind: "sketch",
          typeLabel: "EXCALIDRAW",
          mtimeNs: Date.UTC(2026, 11, 22) * 1_000_000,
        },
        {
          name: "Plan.canvas",
          path: "Boards/Plan.canvas",
          kind: "file",
          fileKind: "canvas",
          typeLabel: "CANVAS",
          mtimeNs: Date.UTC(2026, 11, 23) * 1_000_000,
        },
      ],
    },
    {
      name: "Library",
      path: "Library",
      kind: "directory",
      children: [
        {
          name: "Inbox",
          path: "Library/Inbox",
          kind: "directory",
          children: [
            {
              name: "How tides work.md",
              path: "Library/Inbox/How tides work.md",
              kind: "file",
              fileKind: "markdown",
              typeLabel: "MD",
            },
            {
              name: "sample.md",
              path: "Library/Inbox/sample.md",
              kind: "file",
              fileKind: "markdown",
              typeLabel: "MD",
            },
            {
              name: "sample.pdf",
              path: "Library/Inbox/sample.pdf",
              kind: "file",
              fileKind: "pdf",
              typeLabel: "PDF",
              mtimeNs: Date.UTC(2026, 11, 22) * 1_000_000,
            },
            {
              name: "Why gardens need shade.md",
              path: "Library/Inbox/Why gardens need shade.md",
              kind: "file",
              fileKind: "markdown",
              typeLabel: "MD",
            },
          ],
        },
      ],
    },
    {
      name: "Data",
      path: "Data",
      kind: "directory",
      children: (
        [
          ["Book.md", "markdown", "MD"],
          ["First chapter.md", "markdown", "MD"],
          ["Second chapter.md", "markdown", "MD"],
          ["embeds.md", "markdown", "MD"],
          ["embeds-card.md", "markdown", "MD"],
          ["writing.md", "markdown", "MD"],
          ["people.csv", "text", "CSV"],
          ["plan.yaml", "data", "YAML"],
          ["badge.svg", "image", "SVG"],
          ["tone.wav", "audio", "WAV"],
          ["report.docx", "other", "DOCX"],
          ["Flow.excalidraw.md", "sketch", "MD"],
        ] as const
      ).map(([name, fileKind, typeLabel]) => ({
        name,
        path: `Data/${name}`,
        kind: "file",
        fileKind,
        typeLabel,
      })),
    },
    {
      name: "notes",
      path: "notes",
      kind: "directory",
      children: [
        {
          name: "essays",
          path: "notes/essays",
          kind: "directory",
          children: [],
        },
      ],
    },
    {
      name: "Projects",
      path: "Projects",
      kind: "directory",
      children: [
        {
          name: "Copper",
          path: "Projects/Copper",
          kind: "directory",
          children: [
            {
              name: "drafts",
              path: "Projects/Copper/drafts",
              kind: "directory",
              children: [
                {
                  name: "outline.md",
                  path: "Projects/Copper/drafts/outline.md",
                  kind: "file",
                },
              ],
            },
            {
              name: "architecture.md",
              path: "Projects/Copper/architecture.md",
              kind: "file",
              fileKind: "markdown",
              typeLabel: "MD",
            },
            {
              name: "app.ts",
              path: "Projects/Copper/app.ts",
              kind: "file",
              fileKind: "code",
              typeLabel: "TS",
            },
            {
              name: "config.json",
              path: "Projects/Copper/config.json",
              kind: "file",
              fileKind: "data",
              typeLabel: "JSON",
            },
          ],
        },
      ],
    },
    {
      name: "README",
      path: "README",
      kind: "file",
      fileKind: "text",
      typeLabel: "TXT",
    },
  ],
};
