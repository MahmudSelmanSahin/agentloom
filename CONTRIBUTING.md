# Contributing to Agentloom

Thanks for helping. This guide covers how work is organized so your change can be merged quickly.

## Before you start

- For anything larger than a small fix, open an issue first so we can agree on the approach.
- UI changes should match the [Figma design](https://www.figma.com/design/Tj8scU1jVp3L0OOLmnszdE). If a screen isn't designed yet, describe it in the issue.

## Setup

```bash
corepack enable pnpm
pnpm install
pnpm dev
```

## Branches

| Branch                                                                                          | Purpose                                                              |
| ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `main`                                                                                          | Released versions only, tagged `vX.Y.Z`. Never commit here directly. |
| `develop`                                                                                       | Default branch. All pull requests target it.                         |
| `feature/<name>`, `fix/<name>`, `docs/<name>`, `chore/<name>`, `refactor/<name>`, `test/<name>` | Your work, branched from `develop`.                                  |
| `release/x.y.z`, `hotfix/x.y.z`                                                                 | Maintainers only.                                                    |

## Commits

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/): `feat: add agent duplication`, `fix(canvas): keep edges attached on zoom`. A git hook checks this; the changelog is generated from them.

## Pull requests

1. Branch from `develop` and keep the change focused.
2. Run `pnpm lint`, `pnpm typecheck`, `pnpm test` and, for UI changes, `pnpm build && pnpm test:e2e`.
3. Add or update tests for the behavior you change.
4. Add user-facing text to both `en.json` and `tr.json` (a test checks they match). If you don't speak Turkish, leave the English text in `tr.json` and say so in the PR.
5. Open the pull request against `develop` and fill in the template.

## Security rules for code

- The renderer never gets Node.js access. New main-process features go through the typed bridge in `src/preload` with Zod schemas in `src/shared`.
- Never log or store API keys in plain text.
- File tools stay inside the agent's chosen folder.

Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md), not in public issues.
