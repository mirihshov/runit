# Security

Runit never runs a proposed command without showing it first. This page describes every layer that protects you.

## 1. Preview

Each proposed command appears in a preview before anything runs. The preview shows:

- the command and the working folder;
- a label for what it does: *reads only*, *modifies files*, *modifies the repository*, or a warning when it is dangerous;
- whether `/undo` can revert it. If Runit cannot tell which files a command will change, it says so.

Answer `s` to run, `n` to cancel, `t` to accept all the rest, `e` to edit the command, or `r` to change it.

## 2. Dangerous commands

Commands that delete, format or otherwise destroy data are marked as dangerous. They always ask, even with `-y` or `/set confirmExec false`, and you must type `si` (yes) to run them. Pressing `s` is not enough. The cursor starts on *No*.

## 3. Read-only mode

```sh
/readonly on            # or rit -r "…" for one call
```

In read-only mode Runit refuses commands that remove files, format disks, or change system state, and `/undo` and `/redo` are not available. You can still list what `/undo` would have reverted with `/undo list` and `/undo show`.

## 4. Sandbox

With [bubblewrap](https://github.com/containers/bubblewrap) installed, read-only commands run in an isolated environment where the kernel blocks writes, not only Runit's filter.

```sh
/sandbox auto     # use bubblewrap when available (default)
/sandbox strict   # refuse to run anything read-only if bubblewrap is missing
/sandbox off      # do not isolate
/sandbox test     # check whether the sandbox works here
```

## 5. Allow and deny lists

Block or allow commands by pattern:

```sh
/policy deny add rm -rf
/policy deny rm rm -rf
/policy allowonly on     # only the allowed patterns may run
/policy test "rm -rf /tmp/x"
/policy edit
```

The lists are stored in `~/.rit/policy.json`.

## 6. Verified code

Shell blocks in a reply are checked with `bash -n` before they are shown. A block with a syntax error is not displayed, and Runit asks the model for one corrected version. The corrected version is checked too; if it fails, nothing is proposed.

## 7. Undo

Changes made by an approved action are recorded, so you can revert them:

```sh
rit --undo        # revert the last action
rit --redo        # restore it
/undo list        # what can be reverted
```

Up to `undoKeep` actions (default 30) and `undoMaxMB` megabytes (default 100) are kept.

## Keys and privacy

- The API key is read from `config.json`, or from `RIT_API_KEY`, `OPENAI_API_KEY` or `ANTHROPIC_API_KEY`. `config.json` is written with permissions `0600`, so only your user can read it. Prefer the environment variables on shared machines.
- Your questions and the command output are sent to the provider you configured. With a local provider (Ollama, llama.cpp, vLLM) they stay on your machine.
- Permanent preferences are kept in `~/.rit/RIT.md`. You can read and edit them with `/notes`.

## Reporting a problem

Open an issue at the repository's issue tracker. Do not include your API key or private output in the report.
