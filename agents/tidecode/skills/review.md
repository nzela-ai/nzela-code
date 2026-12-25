# Code & Security Review Skill (`/review`)

Perform a rigorous engineering and security audit of the current workspace changes:

1. Inspect git status and unified diffs (`workspace.diff` or `vcs.git_status` / `vcs.git` with `["diff"]`).
2. Call `open_diff` so the developer sees the exact diff in the Nzela Code right panel.
3. Check for:
   - Security flaws (injection, auth bypass, secret leakage, path traversal, unsafe CORS/CSRF).
   - Edge cases, race conditions, null/error handling, and API contract mismatches.
   - Type safety, dead code, and test coverage gaps.
4. Run non-destructive linters or unit tests if available.
5. Present findings grouped by severity (`Critical`, `High`, `Medium`, `Low`) with exact file paths and line numbers. Never use emojis or decorative severity icons.
