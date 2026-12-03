# Agentloom — guide for Claude

Agentloom is an open-source (MIT) Electron desktop app for creating AI agents, connecting them into workflows and giving them tasks. Mac, Windows and Linux.

## Working rules

- **Plan before building.** Don't start a new feature until the plan, tools and design for it are agreed with the maintainer.
- **Design comes from Figma.** Screens are designed in Figma first and implemented after approval.
  Design file: https://www.figma.com/design/Tj8scU1jVp3L0OOLmnszdE (pages: Foundations, Components, Screens).
  Figma color variables carry web code syntax (`var(--bg-surface)` etc.); use the same names as CSS variables.
- Maintainer speaks Turkish. Reply in Turkish; write code, comments, commits and public docs in English.

## Git workflow (required)

- `main`: released versions only, tagged `vX.Y.Z` (SemVer). Never commit to it directly.
- `develop`: default integration branch. Changes land here through PRs.
- Branch off `develop` and PR back into `develop`:
  `feature/<kebab-name>`, `fix/…`, `docs/…`, `chore/…`, `refactor/…`, `test/…`
- `release/x.y.z` from develop → merge into `main` (tag) and back into `develop`.
- `hotfix/x.y.z` from main → merge into `main` (tag) and `develop`.
- Commit messages follow Conventional Commits (`feat:`, `fix:`, `docs:` …).
- **No AI attribution.** All commits, PRs, tags and releases are authored by the maintainer's own account. Never add `Co-Authored-By: Claude`, "Generated with Claude Code" or similar lines.

## Planned stack

| Area                    | Choice                                                                          |
| ----------------------- | ------------------------------------------------------------------------------- |
| Shell / build / package | Electron, electron-vite, electron-builder                                       |
| UI                      | React, TypeScript, Tailwind CSS v4, shadcn/ui (Radix), lucide-react             |
| Motion                  | Motion; from Magic UI only Animated Beam, Border Beam, Shimmer                  |
| Canvas                  | React Flow (@xyflow/react)                                                      |
| UI helpers              | cmdk, sonner, react-resizable-panels, react-markdown + Shiki, Geist font        |
| Data                    | SQLite (`node:sqlite`) + Drizzle, Zustand, TanStack Query, Zod, React Hook Form |
| i18n                    | i18next (English default, Turkish)                                              |
| AI                      | @anthropic-ai/sdk behind a provider interface                                   |
| Triggers                | croner (schedules), Fastify on localhost (webhooks)                             |
| Quality                 | Vitest, Playwright, ESLint, Prettier, Husky, lint-staged, commitlint, git-cliff |

## Security principles

- API keys are encrypted with Electron `safeStorage`, never stored in plain text or logged.
- File tools are confined to the agent's chosen working folder.
- Webhook server listens on localhost only and requires a secret token.
- No telemetry.
- Current Claude models reject `temperature`; agents expose `effort` instead.
- Renderer has no Node access; all main-process calls go through a typed preload bridge validated with Zod.
