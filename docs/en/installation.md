# Installation

## Requirements

- Node.js 18 or later.
- Linux or macOS. The shell completion is for bash.
- No npm dependencies.

## From the release archive

```sh
tar -xzf runit-term-1.0.0-beta.5.tar.gz && cd runit
./install.sh
```

The installer:

1. Checks that Node.js is available and recent enough.
2. Links the `rit` command into `~/.local/bin`.
3. Checks that `~/.local/bin` is in your `PATH`, and tells you the line to add if it is not.
4. Adds the bash completion line to `~/.bashrc` (you can skip it, see below).
5. Opens the setup assistant if you run it from an interactive terminal.

Options:

| Option | Effect |
| --- | --- |
| `--no-setup` | Do not open the setup assistant. |
| `--shells bash` | Configure completion only for the listed shells. Bash is the only one supported. |

## With npm

From the folder of the project:

```sh
npm install -g .
```

From the registry (once published):

```sh
npm install -g runit-term@beta
```

The command is always `rit`.

## Check the installation

```sh
rit --version
rit --doctor
```

`rit --doctor` checks Node, the `PATH`, the API key, completion, the configuration file, `script`, `fastfetch` and `starship`. Each problem comes with the action that fixes it.

## Update

```sh
rit --update
```

This compares your version with the latest one published on npm. If there is no network, it says so and does not fail.

## Uninstall

Remove the link and, if you installed with npm, the package:

```sh
rm ~/.local/bin/rit
npm uninstall -g runit-term
rm -rf ~/.rit           # your settings, notes and history
```

Remove the completion line from `~/.bashrc` if you no longer want it.
