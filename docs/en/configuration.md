# Configuration

Runit keeps its files in `~/.rit/`:

| File | What it holds |
| --- | --- |
| `config.json` | Provider, model, language, and every `/set` setting. |
| `home.json` | The start panel, themes, prompt, and summary on start. |
| `RIT.md` | Permanent preferences that the assistant follows in every request. Edit them with `/notes`. |
| `history` | Command history of the shell. |
| `policy.json` | Allow and deny lists of commands. See [Security](security.md#5-allow-and-deny-lists). |

## Settings with `/set`

Change a setting from the shell, or from your terminal with `rit --set <name> <value>`. Settings that take a list show the options when you omit the value.

| Setting | Default | Meaning |
| --- | --- | --- |
| `provider` | `openai` | `openai`, `anthropic`, `ollama`, `llamacpp` or `vllm`. |
| `model` | `gpt-4o-mini` | Model name for the provider. |
| `temperature` | `0.4` | Randomness of the answers. |
| `maxTokens` | `2048` | Output budget per answer. |
| `mode` | `auto` | `auto`, `chat`, `cmd` or `agent`. |
| `lang` | `es` | Interface language: `es`, `en` or `eo`. |
| `sandbox` | `auto` | `auto`, `strict` or `off`. See [Security](security.md). |
| `readOnly` | `false` | Read-only mode for the whole session. |
| `confirmExec` | `true` | Ask before running proposed commands. |
| `startShell` | `true` | Open the shell when `rit` runs without arguments. |
| `splash` | `true` | Show the loading screen. |
| `splashSecs` | `5` | Seconds the loading screen takes. |
| `banner` | `true` | Show the welcome box in the shell. |
| `hints` | `true` | Show the live suggestion box while you type `/`. |
| `markdown` | `true` | Render Markdown in answers: tables, lists, quotes and framed code blocks. `false` shows plain text. |
| `prefix` | `/` | The symbol that starts internal commands. |
| `timeoutSecs` | `60` | Seconds without a response before a request fails. |
| `retries` | `2` | Retries on temporary errors (network, timeout, 429, 5xx). |
| `fallback` | (none) | Local model to use if the main provider fails. See [Models](models.md). |
| `tokenBudget` | `0` | Warn at 80 % of this many tokens in the session. `0` means no limit. |
| `catalog` | `true` | Send the list of commands to the model in every request. |
| `llmIntent` | `true` | Use the model to classify ambiguous requests. |
| `autoRepair` | `true` | Ask the model once for a corrected command when it has a syntax error. |

Run `/set` alone to see every current value, and `/config` for the full list.

## `home.json`

`home.json` controls the start panel (`rit -h`), the themes, the prompt, and the summary. Create it with:

```sh
rit --home init
```

Its main keys:

- `title`, `width`, `shadow`, `logo`: panel title and size. `logo` is `full`, `text`, `icon`, `none` or `custom`.
- `layout`: a list of blocks. Types: `columns`, `info`, `text`, `section`, `logo`, `sep`, `blank`, `warnings` and `commands`.
- `theme` and `style`: the active theme and loose overrides. See below.
- `themes`: the built-in themes and your own.
- `prompt`: `mode`, `template`, `ps1`, `mark` and `marks`. See [Shell](shell.md#prompt).
- `fetch`: `show` (`start` or `off`), `source` (`runit`, `fastfetch` or `custom`) and `command`.
- `modules`: your own panel modules, each with a `label` and either `exec` (a shell command, cached with `ttl`) or `text`.

Inside any text, `{module}` is replaced with that module's value, and `{name}` with the command name. Run `rit --home modules` to list the modules and their current values.

Check the file with:

```sh
rit --home check
```

## Themes

A theme sets the frame, shadow, section style, separator and colors. Nine are built in: `default`, `square`, `double`, `heavy`, `neon`, `autumn`, `minimal`, `ascii` and `mono`.

```sh
rit --home themes                  # list them
rit --home theme neon              # apply one (clears loose overrides)
rit --home set frame double        # change one value
rit --home set colors.key #ff4fd8  # color of one role
rit --home style                   # show the effective theme
```

Color roles: `accent`, `key`, `value`, `title`, `border` and `dim`. The accent is shared by the whole program and is changed with `/accent`; a theme can only turn it off with `none`.

Your own theme goes in `themes` inside `home.json`. Keys you do not set come from the default theme:

```json
"themes": {
  "mine": { "desc": "my theme", "frame": "square", "shadow": false, "colors": { "key": "#00ff00" } }
}
```

## Summary on start

`fetch.source` chooses what is shown when the shell opens (if `fetch.show` is `start`):

- `runit`: Runit's own modules with the logo.
- `fastfetch`: the output of your `fastfetch`. Without `script`, fastfetch loses its colors.
- `custom`: the output of `fetch.command`, a shell command you write. It runs each time the shell opens, with a 4-second limit.

```sh
rit --home set fetch.show start
rit --home set fetch.source fastfetch
```

## Environment variables

- `OLLAMA_HOST`: address of the Ollama server (default `localhost:11434`).
- `RIT_ACCENT`: overrides the accent color for one run.
- `NO_COLOR`: disables colors.
