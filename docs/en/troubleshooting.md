# Troubleshooting

Start with the diagnosis:

```sh
rit --doctor
```

It checks each part and says what to do for every problem it finds.

## `rit: command not found`

`~/.local/bin` is not in your `PATH`. Add it to your shell's startup file:

```sh
echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.bashrc
source ~/.bashrc
```

Use `~/.zshrc` if your shell is zsh.

## "No API key"

Set a key with `rit --api key <key>`, or export `RIT_API_KEY`, `OPENAI_API_KEY` or `ANTHROPIC_API_KEY`. Check the provider too: `/api provider`.

## The answer never arrives

- Check the connection, then `/api url` if you use a custom endpoint.
- For a local model, check the server is running (`ollama serve`, `llama-server`, `vllm serve`).
- If the model reasons without answering, see [Models](models.md#timeouts-and-retries).
- Raise `timeoutSecs` for a slow machine: `/set timeoutSecs 120`.

## Tab completion does nothing in bash

Check the line is in `~/.bashrc` with `rit --completion status`. Open a new terminal after adding it. Test with `complete -p rit`, which should print `complete -o default -F _rit_complete rit`.

## Fastfetch shows no colors

Fastfetch turns colors off when its output is not a terminal. Runit runs it through `script` to avoid that, so install `script` (package `util-linux`). Without it, use `fetch.source custom` with `fetch.command "script -qc fastfetch /dev/null"`.

## Starship does not appear

Install Starship and check `starship --version`. Without it, `prompt.mode starship` falls back to the `runit` prompt.

## Icons show as boxes

The icon comes from a Nerd Font. Choose a Nerd Font in your terminal's settings, or pick another mark with `/promptmark`.

## A theme or colour looks wrong

- Check the terminal supports 256 or true colors: `echo $COLORTERM`.
- Set `NO_COLOR=1` to see the plain layout.
- Check the accent with `/accent`.

## `home.json` is ignored

Run `rit --home check`. A syntax error makes Runit use the default layout and print the error.

## Something broke after an update

Keep the previous settings and check the release notes in [CHANGELOG.md](../../CHANGELOG.md). To reset the panel and prompt to their defaults, run `rit --home init force`; this overwrites `home.json`.

## Reporting a bug

Include the output of `rit --version` and `rit --doctor`, the steps to reproduce, and what you expected. Remove your API key and any private data first.
