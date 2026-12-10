# Changelog

## 1.0.0-beta.15

- New: the setup asks for your operating system (Arch, Debian, Ubuntu, Void, Windows via WSL, macOS) and whether you want a Nerd Font icon for the prompt. The setup has 8 steps now.
- New: `/guia` (or `rit --guia`) shows the installation guide for your system from `docs/es/os/`. `/guia list` lists them; `/guia arch` shows another one.
- Fix: the answer no longer leaves an empty line before its footer.
- New: in zsh, `install.sh` adds `alias rit='noglob rit'` to `~/.zshrc`, so questions like `rit ¿qué ocupa esta carpeta?` work without quotes. Existing installs: add that line by hand, then open a new terminal.
- Docs: installation guides per system are split into `docs/es/os/*.md`, and the `/setup` entries in the command tables are updated.

## 1.0.0-beta.14

- Restores the closing note in `README.md` and `README.es.md` that was lost in the previous releases.

## 1.0.0-beta.13

- Fix: deleting the folder you were working in made every command fail with "no such file or directory, uv_cwd". Runit now works from your home folder when the current folder no longer exists, and shows a one-line notice at startup.
- Fix: the command log is recreated if `~/.rit` was deleted during a session, instead of losing entries without a message.

## 1.0.0-beta.12

- Fix: the base prompt forbade Markdown (tables, headings, quotes, lists). It now allows Markdown, which the terminal renders since beta.10. Stored copies of the old prompt are replaced by the new default on load.
- Note: a line in your `RIT.md` notes that forbids Markdown overrides the default. Remove it with `/notes edit`.
- `/resume` reads Word (`.docx`) files directly and PDFs through `pdftotext` (poppler-utils). If `pdftotext` is missing, the message says which package to install.
- Scheduled tasks notify a failure with critical urgency and the name of the log file. Successful runs keep the normal notification.

## 1.0.0-beta.11

- Documentation fixes: README and installation pages show the current version and the real folder name (`rit-runit`).
- README feature lists include resumes, scheduled tasks, doctor repairs and Markdown rendering (Spanish and English).
- Contributing guide: the command table is maintained by hand (it is not generated).
- CHANGELOG is written in English and covers every release; versions beta.2 to beta.5 have no recorded entries.

## 1.0.0-beta.10

- Answers are rendered as Markdown in the terminal: headings, bold, italics, inline code, lists, quotes, rules and links.
- Tables are drawn with box borders. If a table is too wide for the screen, each row is shown as a "header: value" list.
- Framed code blocks. A block left open is closed when the answer ends.
- Works while streaming: each line appears as soon as it is complete. Tables are drawn once their block of rows is complete.
- New `markdown` setting (`/set markdown off` returns plain text, as before).

## 1.0.0-beta.9

- New `/schedule` command for scheduled tasks: `add "0 9 * * 1-5" "task"`, `list`, `run <id>`, `log <id>` and `rm <id>`. Tasks are installed as systemd user timers with `Persistent=true`, so a task that was due while the machine was off runs at the next wake-up.
- From the terminal: `rit --schedule add "0 9 * * *" "task"`.
- Unattended tasks use read-only commands only, reject every confirmation request and have a step limit (3 by default).
- Each run writes a log in `~/.rit/logs/` and, when a desktop is available, sends a notification.
- The task text is not stored in the systemd unit, only the task id.
- Requires systemd user services (Linux). On other systems, `rit --run-scheduled <id>` runs a task by hand.

## 1.0.0-beta.8

- `rit --doctor` now offers safe repairs: adding `~/.local/bin` to the PATH, adding shell autocompletion to `~/.bashrc`, and restoring a broken `home.json`.
- Each repair is described before it runs and asks for confirmation. It keeps a backup of the file it changes and does nothing if the problem is already fixed.
- `rit --doctor --dry-run` lists the repairs without changing anything.
- Anything that needs installing packages or the API key is shown as a command. Runit never uses `sudo` and never stores keys on its own.
- Repairs are recorded in `exec.log` (`/log`).

## 1.0.0-beta.7

- New `/resume <file> [focus]` command: summarizes files that do not fit in one request. It splits them into overlapping chunks, summarizes each one and merges the summaries. It asks for confirmation when there are several chunks and respects `tokenBudget`.
- Summary cache in `~/.rit/cache/resume`: a chunk that was already summarized is not sent to the API again.
- Binary files and files larger than 5 MB are rejected with a clear message.
- Pressing Ctrl+C during a summary is honored between chunks as well.

## 1.0.0-beta.6

- Runit answers questions about itself using the `docs/` folder and the README, in the interface language.
- `docs/` is included in the npm package.
- The assistant states the correct license (GPL-3.0-only) instead of MIT.
- The package is published as `rit-runit`.

## 1.0.0-beta.2 to beta.5

- No changelog entries were recorded for these versions.

## 1.0.0-beta.1

- First beta release.
- AI assistant in the terminal: answers questions, proposes commands with a preview and your permission, and can investigate in agent mode with read-only commands.
- Answer modes: auto, chat, command and agent. Undo and redo (`--undo`, `--redo`), task queue and read-only mode.
- Providers compatible with OpenAI and Anthropic, plus local models (Ollama, llama.cpp, vLLM), with retries, timeouts and fallback.
- Runit session (`rit --shell`, `rit --ia`) with bash autocompletion, command picker (`rit /`, `rit -`), configurable prompt (runit, ps1 or Starship), system summary (Runit or fastfetch) and multi-line paste.
- Start panel, themes, prompt mark and colors configurable from `home.json`.
- Code blocks are checked before they are shown, with one automatic repair attempt.
- Languages: Spanish, English and Esperanto.
- `rit --doctor` diagnoses the installation and `rit --setup` is the first-time assistant.
