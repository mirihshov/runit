# Shell

`rit --shell` (or `rit /shell`) opens the Runit shell. It is a terminal where:

- a line that is a command runs as a command (`ls`, `git status`…);
- a line that is not a command goes to the assistant;
- `/` starts an internal command.

`rit --ia` opens the same shell in assistant mode, where every line goes to the assistant.

## The command menu

Type `/` and a list appears under the prompt with the commands and their descriptions. Type more letters to filter. When only one command matches, its usage and full description show as a preview. `Tab` completes the highlighted command.

From your terminal, `rit /` opens the same menu, and `rit -` opens the flags. `rit /set` (an exact name) runs the command directly.

## Completion in bash

`./install.sh` adds this line to `~/.bashrc`:

```sh
eval "$(rit --completion bash)"
```

Then `rit /se` plus `Tab` completes to `rit /set`, and pressing `Tab` twice lists the matches. The completion calls `rit` each time, so it always matches the commands you have.

Remove it with `rit --completion bash --uninstall`. Check it with `rit --completion status`.

## Pasting several lines

When you paste more than one line, they are shown as a block under one prompt and wait for `Enter`. Pressing `Enter` runs them in order, each with its output. If you type something before `Enter`, it runs after the paste.

A line you type by hand without `Enter` is not sent.

## Prompt

The prompt has three modes, set in `home.json` under `prompt.mode` or with `/promptmode`:

| Mode | Look |
| --- | --- |
| `runit` (default) | A frame with the time, the exit code, the host and the path, and a mark on the second line. |
| `ps1` | A bash-style template (`user@host:path$`) in the accent color. Edit it in `prompt.ps1`. |
| `starship` | The output of `starship prompt`. If `starship` is not installed, it falls back to `runit`. |

The mark on the second line is `▓▒░` by default. Change it with `/promptmark`: pick a Nerd Font icon from the list or type your own, up to eight characters. Icons from Nerd Font only show if your terminal uses such a font.

Use `prompt.marks` to pick a mark by project type. Runit looks at the files in the current folder (`.git`, `package.json`, `pyproject.toml`, `Cargo.toml`, `go.mod`, `Dockerfile`) and uses the first match:

```json
"prompt": {
  "marks": { "node": "\ue718", "git": "\ue0a0", "default": "▓▒░" }
}
```

The template language, with the escapes it supports, is described in the comments of `lib/prompt.js`.

## Summary on start

With `fetch.show` set to `start`, the shell shows a summary when it opens. Type `/fetch` to show it again, or `/fetch runit`, `/fetch fastfetch` or `/fetch custom` to show it from a given source. See [Configuration](configuration.md#summary-on-start).

## Leaving

Type `exit`, `quit` or `/quit`. `Ctrl+C` twice also leaves.
