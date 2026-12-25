# Nzela Code

**Nzela Code** is an open-source AI coding studio and autonomous software engineering agent for **Windows**, **macOS**, and **Linux**.

Built for developers across Africa and worldwide, Nzela Code pairs a fast native Tauri v2 desktop IDE with [Nzela](https://nzela.dev) (unified AI Gateway with local Mobile Money and card billing) and runs cleanly on the open-source **[TideRT](https://github.com/tidert/tidert)** agent runtime.

- **Website & Downloads:** https://code.nzela.dev
- **Nzela Platform & AI Gateway:** https://nzela.dev
- **Agent Runtime (TideRT):** https://github.com/tidert/tidert

---

## Highlights

- **Multi-Mode Engineering Workflow (`Plan`, `Build`, `Review`)**
  - **Plan:** Read-only architecture mapping, clarifying questions, and interactive Markdown blueprints with Mermaid diagrams and step breakdowns.
  - **Build:** Surgical multi-file edits (`filesystem.edit`, `filesystem.multi_edit`), hardened shell execution (`bash.run`), LSP diagnostics, and parallel delegation to `explorer` and `verifier` sub-agents.
  - **Review:** Read-only diff inspection, security auditing, and automated test verification.
- **3-Pane Native Desktop IDE (Tauri v2)**
  - Collapsible multi-session history with live background turn indicators, conversation branching (`Edit & Resend` via `/v1/conversations/{id}/fork`), circular context budget gauge, and per-turn trace waterfall.
  - Integrated CodeMirror 6 editor, unified diff reviewer (`Accept`, `Revert`, `Commit`), embedded xterm.js PTY terminal drawer, live preview tab, and voice dictation.
  - Cryptographically signed Ed25519 desktop auto-updates across Windows (`.exe` / `.msi`), macOS (Apple Silicon & Intel `.dmg`), and Linux (`.deb` / `.AppImage` / `.tar.gz`).
- **19+ One-Click MCP Connectors & Local GitHub CLI Bridge**
  - Managed OAuth, HTTP/SSE, `stdio` (`npx` / `uvx`), and `mcp.json` import for **Linear, GitHub, Gmail, Google Drive & Docs, Slack, Atlassian (Jira & Confluence), Stripe, Supabase, Cloudflare, Vercel, Notion, Sentry, Figma, Context7, Playwright, PostgreSQL / Neon, MongoDB, Redis / Upstash, and GitLab**.
  - Automatic detection of local authenticated `gh` CLI sessions to activate both GitHub MCP tools and native `vcs.*` repository/PR tools in one click.
- **Native Nzela Account & Gateway Integration**
  - Zero API-key friction with PKCE OAuth sign-in via `id.nzela.dev`, routing model calls through `api.nzela.dev` with local currency (`XAF` / Mobile Money) developer billing, or bring-your-own OpenAI-compatible endpoint in local dev mode.

---

## Powered by TideRT

Nzela Code is a production reference application built 100% on the standard **[TideRT](https://github.com/tidert/tidert)** runtime contract, with zero custom forks or private patches to the runtime engine:

- **Declarative Agent Manifest (`agents/tidecode/app.yaml`):** Defines modes, tool grants, approval policies (`filesystem.delete`, `vcs.commit_push`, `vcs.open_pr`), specialist sub-agents (`explorer`, `verifier`), slash skills (`/architect`, `/review`, `/test`), and IDE client tools (`open_file`, `open_diff`, `open_preview`).
- **Zero-SDK HTTP + SSE Protocol (`/v1`):** Durable event-sourced turns, idempotent retries, live tool-output streaming, mid-turn steering, and context compaction handled natively by the bundled `tided` sidecar.
- **Isolated Per-User Vault:** OAuth credentials and MCP server configurations live inside TideRT's local encrypted/per-user state rather than plain workspace files.

---

## Install Desktop App

Download official signed installers for **Windows (x64)**, **macOS (Apple Silicon & Intel)**, and **Linux (x64)** at:

https://code.nzela.dev

On Linux (Ubuntu, Debian, Fedora, Arch), you can also install via the one-line installer:

```bash
curl -fsSL https://code.nzela.dev/install.sh | bash
```

---

## Development From Source

### Prerequisites

- [Bun](https://bun.sh) `>= 1.1` and Node.js `>= 20`
- [Rust](https://rustup.rs) stable toolchain (only required when building the Tauri v2 desktop shell)
- A `tided` binary from [tidert/tidert](https://github.com/tidert/tidert) placed at `.tide-bin/tided` (or pointed to via `TIDED_BIN=/path/to/tided`)

### Run Web Studio + Local Runtime Daemon

```bash
bun install

# Starts local tided on http://127.0.0.1:18920 and Vite Studio on http://localhost:5173
NZELA_ISSUER_URL=https://id.nzela.dev \
NZELA_GATEWAY_URL=https://api.nzela.dev \
NZELA_CONSOLE_URL=https://nzela.dev \
bun run stack
```

To use a custom OpenAI-compatible endpoint instead of Nzela account billing:

```bash
NZELA_BILLING=key \
TIDE_LLM_BASE_URL=https://api.nzela.dev/v1 \
TIDE_LLM_API_KEY=your_api_key \
TIDE_LLM_MODEL=deepseek/deepseek-v4.1-flash \
bun run stack
```

### Run Tauri v2 Desktop App in Dev Mode

```bash
bun run desktop:dev
```

### Production Typecheck & Web Bundle

```bash
bun run build
bun run start
```

---

## Repository Layout

```text
agents/tidecode/       TideRT declarative agent manifest (app.yaml) and built-in skills
scripts/               Local dev supervisor, PKCE/MCP loopback broker, and production server
src/                   React 19 + Tailwind CSS v4 + CodeMirror 6 + xterm.js 3-pane IDE frontend
src-tauri/             Tauri v2 Rust desktop shell, sidecar supervisor, PTY bridge, and updater
.github/workflows/     Cross-platform release pipeline (Linux, Windows, macOS + Ed25519 signing)
```

---

## License

Licensed under the [Apache License, Version 2.0](./LICENSE). See [NOTICE](./NOTICE) for trademark and attribution terms.
