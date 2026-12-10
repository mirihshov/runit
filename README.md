<p align="center">
  <img src="assets/runit_Imagotipo.png" alt="Runit" width="340">
</p>

<h3 align="center">An AI assistant for your terminal.</h3>
<p align="center">Ask questions, run commands and investigate, always with your permission.</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-1.0.0--beta.15-10baba" alt="Version 1.0.0-beta.15">
  <img src="https://img.shields.io/badge/license-GPL--3.0-10baba" alt="License GPL-3.0">
  <img src="https://img.shields.io/badge/node-%3E%3D18-10baba" alt="Node 18 or later">
  <img src="https://img.shields.io/badge/dependencies-0-10baba" alt="No dependencies">
</p>

<p align="center">
  <a href="#installation">Installation</a> · <a href="#quick-start">Quick start</a> · <a href="#features">Features</a> ·
  <a href="#safety">Safety</a> · <a href="#configuration">Configuration</a> · <a href="#license">License</a>
</p>

<p align="center"><sub><b>English</b> · <a href="README.es.md">Español</a></sub></p>

<p align="center">
  <img src="assets/terminal.png" alt="Runit running in a terminal" width="760">
</p>

Runit is a command-line assistant. Type a question in natural language and it answers. Ask for a task and it proposes the commands, shows what each one will do, and runs them only after you confirm. It works with OpenAI, Anthropic or any model on your own machine.

## Installation

Requirements: **Node.js 18 or later**.

### npm (recommended)

Install Runit globally:

```sh
npm install -g rit-runit
```

Then start Runit:

```sh
rit
```

Update to the latest version:

```sh
npm update -g rit-runit
```

Package: [rit-runit on npm](https://www.npmjs.com/package/rit-runit)

### Manual installation

Download and extract the source archive:

```sh
tar -xzf rit-runit-<version>.tar.gz && cd rit-runit
./install.sh
```

The installer links the `rit` command into `~/.local/bin`, checks your `PATH`, and opens the setup assistant if you run it from an interactive terminal. Use `./install.sh --no-setup` to skip the assistant.

You can also install it globally from the project folder:

```sh
npm install -g .
```

## Quick start

```sh
rit --setup                      # language, system, API key, model, theme, prompt, Nerd Font, summary
rit "list the largest files here"
rit /                            # browse commands with arrow keys
rit --shell                      # open the Runit shell
rit --doctor                     # check the installation
```

Inside the shell, `/` opens the command menu, `Tab` completes, and anything that is not a command goes to the assistant.

## Features

- **Questions and commands.** Plain questions get an answer. Requests for actions get a command preview with a risk level. Nothing runs until you say yes.
- **Agent mode.** Runit investigates with read-only commands, reads the output, and keeps going until it can answer.
- **Undo and redo.** `rit --undo` reverts the last change it made, and `rit --redo` restores it.
- **Task queue.** `rit -q "…"` leaves a task for later.
- **Providers.** OpenAI and Anthropic, or local models through Ollama, llama.cpp or vLLM.
- **Shell.** `rit --shell` (or `rit /shell`) opens a terminal with autocompletion, live previews, a configurable prompt, and paste support for multi-line text.
- **Themes and panel.** Colors, frames, the start panel and the prompt are all editable in `~/.rit/home.json`. Nine built-in themes.
- **Summary on start.** Shows Runit's own system summary, your `fastfetch`, or any command you choose.
- **Languages.** Spanish, English and Esperanto. Change it with `/lang`.
- **Plugins.** Drop a `.js` file into `plugins/` or `~/.rit/plugins/` to add commands.
- **Large files.** `/resume <file> [focus]` summarizes text, PDF and Word files too big for one request, in chunks, with a local cache (PDF needs `pdftotext`).
- **Scheduled tasks.** `/schedule add "0 9 * * 1-5" "task"` runs read-only tasks through systemd user timers (Linux).
- **Doctor with repairs.** `rit --doctor` checks the installation and offers to fix what is safe, after your confirmation. `--dry-run` only lists the fixes.
- **Markdown.** Answers render tables, lists, quotes and framed code blocks in the terminal. Turn it off with `/set markdown off`.

## Modes

| Mode | What it does |
| --- | --- |
| `auto` (default) | Answers questions and proposes commands when you ask for an action. |
| `chat` | Answers only. Never proposes commands. |
| `cmd` | Treats the request as a command to run. |
| `agent` | Investigates with read-only commands before answering. |

Change it with `rit -c "…"`, `rit -a "…"`, `rit -x "…"` or `/mode`.

## Common flags

| Flag | Effect |
| --- | --- |
| `-y` | Accept proposed commands (dangerous ones still ask). |
| `-r` | Read-only for this call. |
| `-t` | Include what is currently on your terminal. |
| `-n` | Start without previous context. |
| `-q "…"` | Queue the task. |
| `--fix` | Read the terminal and fix the last error. |
| `--open <url>` / `--copy <text>` | Open a page or copy text. |
| `--undo` / `--redo` | Revert or restore the last change. |
| `--models` | Choose the model. |
| `--api key <key>` | Store the API key. |
| `--home`, `--doctor`, `--setup`, `--update`, `--version` | Configuration, diagnosis, setup, version check. |

Any command in the shell also works from the terminal as `rit --<command>`. Run `rit -h` for the full list.

## Safety

- **Preview before action.** Every proposed command shows what it touches and whether it can be undone.
- **Risk levels.** Commands are classified as read-only, modifying, or dangerous. Dangerous ones always ask.
- **Read-only sandbox.** In read-only mode Runit can run commands inside [bubblewrap](https://github.com/containers/bubblewrap) when it is installed, so the kernel blocks writes as well as Runit's filter. `/sandbox strict` refuses to run anything if bubblewrap is missing.
- **Verified code blocks.** Shell blocks are checked with `bash -n` before they are shown. A block with a syntax error is not displayed; Runit asks the model for one corrected version.
- **Local models.** With a local provider, your prompts and output stay on your machine.

## Configuration

Runit keeps its settings in `~/.rit/`:

- `config.json`: provider, model, language, and the rest of the `/set` values.
- `home.json`: the start panel, themes, prompt, and summary.
- `RIT.md`: preferences that the assistant follows in every request. Edit them with `/notes`.

The prompt has three modes: `runit` (default), `ps1` (a bash-style template) and `starship`.

```sh
rit --home set prompt.mode ps1
rit --home set colors.key #10baba
rit --promptmark 🚀
```

### Local models

```sh
/api provider ollama      # or llamacpp, vllm
/api model llama3.2
```

### Autocompletion (bash)

`./install.sh` adds the completion line to `~/.bashrc`. Then `rit /se` plus Tab completes to `rit /set`, and pressing Tab twice lists the matches.

## Tests

```sh
npm test
```

The suite uses `node:test` and covers verification, retries, autocompletion, the prompt, the panel, themes, actions, translations and the session itself.

## Documentation

Full documentation is in [`docs/en`](docs/en/index.md) (English) and [`docs/es`](docs/es/index.md) (Spanish).

See [CHANGELOG.md](CHANGELOG.md) for the release notes.

## License

Runit is free software, distributed under the [GNU General Public License v3.0](LICENSE) (GPL-3.0-only).


Runit supports the Palestinian people 🇵🇸
