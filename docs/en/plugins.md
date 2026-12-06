# Plugins

A plugin adds commands to Runit. It is a JavaScript file that Runit loads when it starts.

## Where plugins go

- `plugins/` in the Runit folder: included with the project. Three examples ship there: `commit.js`, `explica.js` and `fix.js`.
- `~/.rit/plugins/`: your own plugins. They survive updates.

## Format

A plugin exports one command or an array of them:

```js
module.exports = {
  name: 'hello',
  desc: 'says hello',
  usage: '[name]',
  long: 'Prints a greeting. /hello maria prints "hello maria".',
  run(arg, ctx) {
    const name = arg || 'world';
    console.log(`hello ${name}`);
  },
};
```

| Field | Required | Meaning |
| --- | --- | --- |
| `name` | yes | The command name, used as `/name` in the shell. |
| `desc` | yes | The short description shown in menus. |
| `usage` | no | Arguments shown after the name. |
| `long` | no | A longer description, shown in the preview. |
| `run(arg, ctx)` | yes | The function. `arg` is the text after the command. |

Use `ctx.q(prompt)` to ask the user a question. Print output with `console.log`. The context also carries `cfg`, `S` (session state), `save()` and `ui` (display helpers).

## Checking

Run `/plugins` in the shell to list the plugins Runit loaded. If one fails to load, the error is shown there.

## Rules

- Plugins load after the built-in commands, and a plugin with the same name **replaces** the built-in one. Pick a name that does not exist yet; run `/help` to check.
- Keep plugins small and read what they run. A plugin runs with your full permissions.
