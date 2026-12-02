# Security Policy

## Supported versions

Until 1.0, only the latest release receives security fixes.

## Reporting a vulnerability

Please **do not** open a public issue. Report it privately with GitHub's
[private vulnerability reporting](https://github.com/MahmudSelmanSahin/agentloom/security/advisories/new).

Include what you found, how to reproduce it, and the impact you expect. You'll get a reply within 7 days. Once a fix is released, we'll credit you in the release notes unless you prefer otherwise.

## Scope

Of particular interest: anything that lets web content or a model's output reach Node.js APIs, read files outside an agent's folder, leak API keys, or call the local webhook server without its token.
