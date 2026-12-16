# codex-statusblocks

Block-based MCP status line provider for OpenAI Codex CLI (`codex` ≥ 0.171.0).

## Commands

- `npm run build` — clean `dist/` and compile TypeScript (`tsc`)
- `npm test` — run Vitest suite
- `npm run preview` — preview the rendered `UiTree` in ANSI at 140/120/90 columns
- `node dist/cli.js init` — install into `~/.codex/statusblocks` and wire `~/.codex/config.toml`
- `node dist/cli.js update` — update installed files with downgrade guard
- `node dist/cli.js uninstall` — remove MCP server entry and restore `status_line_provider = "default"`

## Architecture

- **Protocol (`src/mcp.ts`, `src/index.ts`)**: Persistent newline-delimited JSON-RPC 2.0 stdio MCP server advertising tool `statusline` with `_meta["openai/ui"].entrypoints = [{ type: "statusline", resourceUri: "ui://codex-statusblocks/footer" }]`. On `resources/read`, reads `params._meta["com.openai/codex-statusline-state"]`, builds a bounded Codex `UiTree` JSON payload, and returns it as `application/json`.
- **UI Tree & Constraints (`src/ui.ts`, `src/render.ts`)**: Mirrors `openai/codex`'s `ui_tree/decode.rs` validator (≤ 64 KiB JSON, ≤ 256 non-null nodes, depth ≤ 16, ≤ 16 KiB text, strict color/prop validation). Codex's `composer_layout.rs` caps the status surface at 3 rows when hints are visible, so full-bordered cards render in 3 rows (1 dense content line) and `open`/`surface`/`none` render 2 content lines within 2–3 rows.
- **TOML Wiring (`src/toml.ts`)**: Surgical, zero-dependency updater for `~/.codex/config.toml` preserving all existing tables, sub-tables, and comments.
- **Git Segment (`src/segments/git.ts`)**: Uses `execFileSync('git', ['--no-optional-locks', ...])` with a 4s in-memory cache and a strict 1.2s shared time budget so `resources/read` never approaches Codex's 5s deadline.
