# Getting started

## 1. Configure

```sh
rit --setup
```

The assistant asks, in order: language, API key, model, theme, prompt and summary on start. Press Enter to keep any value. Everything can be changed later.

## 2. Ask

```sh
rit "what is using the most disk space here?"
```

A question gets an answer in a box. Nothing is run.

## 3. Ask for an action

```sh
rit "compress the logs older than 7 days into logs.tar.gz"
```

Runit shows a preview: the commands, what each one touches, and whether it can be undone. Answer `s` to run them, `n` to cancel, `t` to accept all, or `e` to edit.

## 4. Open the shell

```sh
rit --shell          # or: rit /shell
```

Inside the shell, type `/` to open the command menu, use `Tab` to complete, and write a plain command to run it. Anything that is not a command goes to the assistant. See [Shell](shell.md).

## Modes

The mode decides how Runit treats your input:

| Mode | Behaviour |
| --- | --- |
| `auto` (default) | Answers questions; proposes commands when you ask for an action. |
| `chat` | Only answers. Never proposes commands. |
| `cmd` | Treats the input as a command to run. |
| `agent` | Investigates with read-only commands before answering. |

Use a mode for one call with `rit -c "…"`, `rit -a "…"` or `rit -x "…"`, or change the default with `/mode`.

## Useful flags

| Flag | Effect |
| --- | --- |
| `-y` | Accept proposed commands. Dangerous ones still ask. |
| `-r` | Read-only for this call. |
| `-t` | Include what is on your terminal right now. |
| `-n` | Start without previous context. |
| `-q "…"` | Put the task in the queue. |
| `--fix` | Read the terminal and fix the last error. |
| `--undo` / `--redo` | Revert or restore the last change. |

The full list is in [Commands](commands.md).
