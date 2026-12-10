# Commands

Commands run inside the Runit shell, with the prefix `/` (you can change it with `/set prefix`). From your terminal, use the same name with `--`: `rit --set maxTokens 4096`. Commands with usage show their arguments in brackets; `|` separates the options.

The shell has a menu: type `/` and pick a command with the arrow keys. `rit /` and `rit -` do the same from the terminal.

| Command | Usage | Description |
| --- | --- | --- |
| `/accent` | `[#rrggbb | name | reset]` | accent color in HEX: logo, frames and labels (/accent #ff8800) |
| `/api` | `provider|url|key|model|body <value>` | key, url, provider and model |
| `/clear` |  | clears the screen and context |
| `/colors` |  | check your terminal's colors and shading |
| `/commit` |  | proposes a commit message for what is staged |
| `/config` |  | show configuration |
| `/copy` | `<texto>` | copy text to the clipboard |
| `/ctx` | `[full | question]` | see everything sent to the AI and how many tokens it takes |
| `/docs` | `[query]` | documentation sources · /docs <query> tests what would be retrieved |
| `/doctor` | `[--dry-run]` | installation diagnosis with repairs · --dry-run only lists them |
| `/exit` |  | exit |
| `/explica` | `<command>` | explains a command without running it |
| `/fetch` |  | system summary · /fetch runit\|fastfetch\|custom changes the source |
| `/fix` | `[pista]` | reads the terminal, explains the last error and proposes the fix |
| `/help` |  | help · /help <command> shows details |
| `/home` |  | start panel · init (creates home.json) · check · modules |
| `/lang` | `[es|en|eo]` | interface language: es \| en \| eo |
| `/local` |  | find and use a local model (Ollama, llama.cpp, vLLM) |
| `/log` |  | commands run / denied |
| `/menu` |  | command menu: pick one (↑↓, type to filter, enter) |
| `/mode` | `[auto|chat|cmd|agent]` | auto · chat · cmd · agent (how the AI responds) |
| `/models` | `[filtro|all]` | choose a model from your API |
| `/note` | `<texto>` | saves a permanent preference for the AI |
| `/notes` | `[edit]` | view or edit the permanent notes |
| `/notify` | `<Title | message | options>` | rich notification: progress, log and buttons |
| `/open` | `<url|ruta>` | open a URL, file or folder with the default application |
| `/plugins` |  | list of loaded plugins |
| `/policy` | `[deny|allow add|rm <pattern> | allowonly on|off | test <cmd> | edit]` | command blacklist and whitelist (/policy deny add rm) |
| `/prompt` | `[identidad|base|auto|chat|cmd|agent] [show|set|edit|reset]` | view or edit the AI prompt (fixed identity + base + mode) |
| `/promptmark` |  | prompt mark: ▓▒░, a Nerd Font icon or your own · /promptmark <value> |
| `/promptmode` |  | changes the prompt: runit · ps1 · starship (no reinstall needed) |
| `/queue` | `[add <text> | run [no.] | rm <no.> | move <no.> <pos> | edit <no.> <text> | clear [all]]` | pending task queue: add · run · rm · move · clear |
| `/readonly` | `[on|off]` | read-only mode: no rm, dd, mkfs… (on \| off) |
| `/rec` |  | recorded terminal: Runit can read what happened in it |
| `/redo` | `[no.]` | redo what you just undid |
| `/resume` | `<file> [focus]` | summarize a large text, PDF or Word file in chunks · /resume <file> [focus] |
| `/sandbox` | `[auto|strict|off|test]` | real isolation with bubblewrap in read-only mode (auto \| strict \| off \| test) |
| `/schedule` | `add "<when>" "<task>" | list | run <id> | log <id> | rm <id>` | scheduled tasks with systemd (read-only, unattended) |
| `/set` | `[setting value]` | change settings (/help set) |
| `/setup` |  | setup assistant: language, system, key, model, theme, prompt, Nerd Font and summary |
| `/guia` |  | installation guide for your system · /guia list · /guia arch |
| `/shell` | `[on|off]` | terminal mode on/off |
| `/splash` |  | repeat the loading screen |
| `/term` | `[on|off|auto]` | read the terminal: see what would be sent · on\|off\|auto |
| `/tokens` |  | token usage: last request, session and context size |
| `/undo` | `[no. | list | show | redo | clear]` | undo the changes of the last action (list · show · redo) |
| `/yes` | `[on|off]` | accept all: run without asking whatever isn't dangerous |

Flags for `rit` itself are listed in [Getting started](getting-started.md#useful-flags).
