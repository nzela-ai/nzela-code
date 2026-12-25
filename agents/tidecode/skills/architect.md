# Architecture Mapping Skill (`/architect`)

Analyze the repository structure and design a clean implementation blueprint:

1. Map top-level directories, entry points, and core domain boundaries with `filesystem.glob` and `filesystem.read` (`outline: true`).
2. Open the primary entry point in the IDE editor via `open_file`.
3. If multiple architectural options exist, ask the developer to choose via `ask_user` (`response_type: "answer"`) with clear trade-offs.
4. Submit the final structured Markdown blueprint via `ask_user` with `response_type: "plan"`, `question` set to a concise plan title, `content` set to a rich Markdown architecture and implementation plan (including ```` ```mermaid ```` architecture/sequence diagrams, Markdown module/file impact tables, `> [!IMPORTANT]` / `> [!WARNING]` callouts, and verification checklists, without emojis), and optional `steps` (`[{title, detail}]`).
5. Once approved (honoring `edited_content` if the developer modified the Markdown), set the session goal (`memory.set_goal`) and break the work into concrete tasks (`memory.task_create`).
