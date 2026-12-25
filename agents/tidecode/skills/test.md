# Test & Verification Skill (`/test`)

Detect and execute the project's verification suite:

1. Check project manifest files (`package.json`, `go.mod`, `Cargo.toml`, `pyproject.toml`, `Makefile`) using `filesystem.glob` / `filesystem.read`.
2. Run typechecks, linters, and relevant unit/integration tests via `bash.run`.
3. If any check fails:
   - Read the failing test and target source lines.
   - Call `open_file` on the root-cause file and line so the developer sees it immediately.
   - Explain the exact root cause and proposed fix in plain technical Markdown without emojis.
