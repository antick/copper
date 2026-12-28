# Assistant

The assistant is optional and off until you choose a provider in **Settings → Assistant**. With it
off, Copper shows no AI actions and makes no AI requests.

## What it can do

- **Summarize** a note, a PDF or the Journal entries in view, with five templates. PDF summaries
  cite pages, and Journal summaries cite entries.
- **Explain** text you select in a note or PDF.
- **Rewrite** text you select in a note, such as making it shorter or fixing its spelling. The new
  text shows next to the old one, and your note changes only when you accept.
- **Suggest** tags, a folder and next-step issues. Nothing changes until you accept a suggestion.
- **Summarize web links** in a note. Copper downloads the page you pick, never one you didn't.
- **Recap** your Journal daily or weekly. Recaps run while Copper and the Vault are open, and a
  missed one runs the next time you open the Vault. If a recap fails for a temporary reason, Copper
  tries again up to three times, and **Run now** writes the recap that failed.
  Each recap covers the entries since the previous one, also after days when Copper was closed.

Everything it writes is plain Markdown marked as AI text, except a rewrite, which replaces your own
words without a mark. A result is added to a note only when you
choose to, except recaps, which create a new note at the time you set.

## Providers

| Provider | How you connect |
| --- | --- |
| ChatGPT plan | Sign in with ChatGPT in your browser |
| Claude plan | Install Claude Code and sign in there |
| Anthropic, OpenAI, OpenRouter, DeepSeek, Gemini, Mistral, Groq, xAI | Your own API key |
| Ollama | A server on your computer or network |
| Other | Any OpenAI-compatible server address, with an optional key |

### ChatGPT plan

Copper uses OpenAI's [sign-in for open-source apps](https://developers.openai.com/siwc/token-sharing-open-source).
You sign in on OpenAI's page, and Copper asks only for permission to use your plan. It can't read
your ChatGPT conversations. You can set a limit for Copper or disconnect it in
[ChatGPT settings](https://chatgpt.com/settings/usage).

### Claude plan

Anthropic [doesn't let other apps](https://code.claude.com/docs/en/legal-and-compliance) offer a
Claude login or handle its credentials, so Copper does neither. It runs the unmodified Claude Code
you installed and signed in to, with every tool turned off, and Claude Code talks to Anthropic
itself. If Claude Code is set up with an API key instead, that key is billed. If you'd rather not
rely on Claude Code, use an Anthropic API key.

## Privacy

- **What is sent:** only the text needed for the action you choose, such as the note, the PDF's
  text or the entries in view. Properties are left out. Suggestions also send your folder names
  and existing tags, but no names of hidden folders and none that you keep from AI. A question in a calculation sends only
  that question, the lines above it in its block and the values of the names in the note. A rewrite
  sends only the selected text, the note's name and your instruction. If you turn on questions in
  **To review**, the text of each due note is sent when its card opens. This is off at first.
- **Where it goes:** straight from your computer to the provider you chose. Copper has no server in
  between. The provider's own terms and retention apply.
- **Keys and sign-ins** are encrypted with your system's secure storage, outside your Vaults, and
  are never shown again. If there is no secure storage, Copper refuses to save them. If your
  keychain is locked, Copper keeps what is stored and asks you to unlock it.
- **Text inside your notes can't give the assistant orders:** it has no tools, can't open links or
  change files, and images and HTML are removed from its answers.

## Keep notes from AI

In **Settings → Assistant → This Vault**, name folders and tags that AI never gets. Copper checks every request, also scheduled recaps. When one file of a request is on the list, nothing is sent. A note with properties that can't be read is also kept back. Names of these folders, and tags that only such notes have, are not sent either.

**Show each request first** opens the exact text before it goes out.

A **writing style note** says how you write. Rewrites and drafts follow it, so its text goes to the model with them.

## Other AI apps

Copper can let another AI app on your computer search and read your notes through the Model Context Protocol (MCP). It is off until you turn it on in **Settings → Assistant**.

1. Choose **Read** or **Read and change**.
2. Copy the setup text into the MCP settings of the other app.

- Notes that you keep from AI and hidden folders stay out of reach.
- Folders under **Only for reading** can't be changed.
- The app can also list and read issues. With **Read and change** it can add, change and claim them, ask you a question and hand over finished work. See [Tasks](tasks.md#ai-tools). Issues with a label that matches a tag you keep from AI stay out of reach.
- Before each change, Copper keeps the version from before in the history of the note. The history of an issue names the app. The other app can add and change text. It can't delete or move notes.
- What the other app sends to its model is up to that app.
- Turning it off works at once.
