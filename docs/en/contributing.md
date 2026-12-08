# Contributing

Thank you for helping. Runit is free software under the GPL-3.0-only license.

## Project layout

| Path | What it holds |
| --- | --- |
| `rit.js` | Entry point: argument parsing and startup. |
| `lib/` | The program. `commands.js` registers every command; `repl.js` is the shell loop; `exec.js` runs and confirms commands; `api.js` talks to the providers; `prompt.js`, `home.js` and `themes.js` build the look. |
| `lib/lang/` | Translations: `en.js` and `eo.js`. Spanish is the source text. |
| `plugins/` | Example plugins shipped with the project. |
| `test/` | The test suite. |
| `docs/` | This documentation, in `en/` and `es/`. |

## Running the tests

```sh
npm test
```

The suite uses Node's built-in test runner, with no dependencies. Some tests start a small local HTTP server; others run the shell in a pseudo-terminal.

## Adding a command

1. Register it in `lib/commands.js` with `register(name, description, handler, options)`.
2. Put its description and any messages through `__t('…')`.
3. Add the translations to `lib/lang/en.js` and `lib/lang/eo.js`.
4. Add a test in `test/`.

Run `npm test`. The test `i18n.test.js` fails if a `__t('…')` string has no translation in English or Esperanto, so you will know what is missing.

## Writing text for users

- Write user-facing text with `__t('…')`, using the Spanish text as the key.
- Keep keys exact. Changing a key without updating the translations breaks the test.
- Interpolated values go after the translated text, for example `__t('marcador: ') + value`.

## Documentation

When a command or setting changes, update the matching page in `docs/en/` and `docs/es/`. The command table in `commands.md` is maintained by hand: add a row for each new command and keep the table in alphabetical order.

## Pull requests

- One change per pull request, with a short description of the reason.
- Make sure `npm test` passes.
- Do not commit API keys, personal `~/.rit` files or local `node_modules`.

## License

By contributing you agree that your contribution is released under the GPL-3.0-only license.
