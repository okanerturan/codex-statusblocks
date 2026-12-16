# codex-statusblocks

[![npm version](https://img.shields.io/npm/v/codex-statusblocks)](https://www.npmjs.com/package/codex-statusblocks)
[![license](https://img.shields.io/npm/l/codex-statusblocks)](package.json)

Block-based MCP status line provider for [OpenAI Codex CLI](https://github.com/openai/codex) (`codex` ≥ `0.171.0`). Renders bordered telemetry cards inside Codex's native `tui_extensions_statusline` footer using Codex's structured `UiTree` protocol.

**Zero runtime dependencies.** Pure Node.js built-ins only.

## Install

Requires Node.js ≥ 20 and Codex CLI ≥ 0.171.0. Works on macOS, Linux, and Windows.

```sh
npx codex-statusblocks init
# or directly from GitHub:
npx github:okanerturan/codex-statusblocks init
```

This copies the MCP provider to `~/.codex/statusblocks/` and updates `~/.codex/config.toml` to:
1. Enable `features.tui_extensions_statusline = true`
2. Register `[mcp_servers.codex-statusblocks]`
3. Select `tui.status_line_provider = { server = "codex-statusblocks", tool = "statusline" }`

Restart Codex CLI to activate (or switch providers anytime inside Codex with `/statusline`).

### Update & Uninstall

```sh
npx codex-statusblocks@latest update
npx codex-statusblocks uninstall
```

Updates happen automatically — the provider checks for new versions daily in the background. The `postinstall` hook also auto-updates when you run `npm update -g codex-statusblocks`. Set `CODEX_STATUSBLOCKS_NO_UPDATE=1` to disable the background check. Check the package version with `codex-statusblocks --version` (or `-v`).

## Cards

| Card | Shows |
|------|-------|
| **context** | Context window fill bar, percentage, used/total token count (auto-compact ceiling aware) |
| **model** | Active model name, reasoning effort (`low`/`medium`/`high`/`xhigh`/`ultra`/`max`), directory, tier, cost, CLI version |
| **usage** | Native Codex 5-hour and 7-day rate limit utilization with reset countdowns |
| **state** | Live agent run state (`● READY`, `● WORKING`, `● THINKING`, `● WAITING`) and permission mode |
| **git** | Branch, staged/modified file counts, lines added/removed (4s in-memory cache, `--no-optional-locks`) |

## Border Styles

Codex's TUI allocates up to 3 rows for the status line when footer hints are visible. Every style is sized to fit cleanly without clipping:

- `rounded` *(default)* — 3-row full box (`╭─╮` `│ │` `╰─╯`)
- `square` — 3-row full box (`┌─┐` `│ │` `└─┘`)
- `double` — 3-row full box (`╔═╗` `║ ║` `╚═╝`)
- `thick` — 3-row full box (`┏━┓` `┃ ┃` `┗━┛`)
- `ascii` — 3-row full box (`+-+` `| |` `+-+`)
- `open` — 3-row top-bordered cards with 2 content lines (`╭─ title ─╮` + 2 rows)
- `surface` — 2-row cards using Codex's native `surface` background color
- `none` — 2-row borderless padded columns

## Configure

`~/.codex-statusblocks.json` (reloads live every 2s without restarting Codex):

```json
{
  "segments": ["context", "model", "usage", "state", "git"],
  "border": "rounded"
}
```

Or via environment variables / CLI flags:

```sh
CODEX_STATUSBLOCKS_SEGMENTS=context,model,usage,git
CODEX_STATUSBLOCKS_BORDER=open
npx codex-statusblocks preview --border open
```

## Development

```sh
npm run build       # compile TypeScript
npm run dev         # watch mode
npm test            # run vitest suite
npm run preview     # render UiTree preview in terminal
```

## License

[MIT](./LICENSE)
