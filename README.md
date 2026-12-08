# Agentloom

Agentloom is an open-source desktop app for creating AI agents, connecting them into flows and giving them tasks. It runs on macOS, Windows and Linux, keeps your data on your computer, and sends no telemetry.

> **Status:** early development. You can create agents, give them tools, test them and connect them into flows. Running flows and triggers are coming next. See the [roadmap](#roadmap).

## What it will do

- **Agents:** give each agent a role, instructions, a model and tools (web search, reading URLs, files in a folder you choose), and test it in a chat before using it.
- **Flows:** connect agents on a canvas. They can run one after another, in parallel, through a router, or under a manager agent.
- **Live runs:** watch each step, the output as it streams, and the token count and cost.
- **Triggers:** run a flow by hand, on a schedule, or when another app calls a local webhook.

Agents run on Claude with an API key or on local models with [Ollama](https://ollama.com). Other providers are planned behind the same interface.

With a Claude subscription you can also use your agents from Claude Desktop, Claude Code and other MCP clients, without an API key. Set it up in **Settings → Use Agentloom from Claude**. On Linux, use the `.deb` package for this: an AppImage runs from a different temporary folder each time, so the saved command stops working.

## Privacy and security

- Your API key is encrypted with the operating system keychain and never written in plain text.
- File tools can only touch the folder you pick for each agent.
- Webhooks listen on `localhost` only and need a secret token.
- No telemetry. Requests go straight from your computer to the model provider.

## Development

Requirements: Node.js 24 and pnpm (`corepack enable pnpm`).

```bash
pnpm install
pnpm dev
```

| Command                        | What it does                                                                |
| ------------------------------ | --------------------------------------------------------------------------- |
| `pnpm dev`                     | Start the app with hot reload                                               |
| `pnpm build`                   | Build main, preload and renderer into `out/`                                |
| `pnpm lint` / `pnpm typecheck` | ESLint and TypeScript checks                                                |
| `pnpm test`                    | Unit tests (Vitest)                                                         |
| `pnpm test:e2e`                | End-to-end tests against the built app (Playwright, run `pnpm build` first) |
| `pnpm package`                 | Build installers for your platform into `release/`                          |

Project layout:

```text
src/main       Electron main process (windows, IPC handlers)
src/preload    Typed bridge exposed to the UI as window.agentloom
src/shared     Types and Zod schemas used on both sides of the bridge
src/renderer   React UI (Tailwind CSS v4, shadcn/ui, TanStack Router, i18next)
e2e            Playwright tests for the packaged app
```

The design lives in [Figma](https://www.figma.com/design/Tj8scU1jVp3L0OOLmnszdE). Colors in `src/renderer/src/styles/tokens.css` come from its variables.

## Roadmap

- [x] App shell, theming, English and Turkish
- [x] Agents: create, edit, test chat
- [x] Tools: web search, URL reading, file access
- [x] Flow canvas and connection types
- [ ] Run engine, live view and history
- [ ] Triggers: schedules, webhooks, menu bar
- [ ] 0.1.0 release

## Contributing

Contributions are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) first. This project follows a [code of conduct](CODE_OF_CONDUCT.md).

## License

[MIT](LICENSE)
