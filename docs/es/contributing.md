# Contribuir

Gracias por ayudar. Runit es software libre bajo la licencia GPL-3.0-only.

## Estructura del proyecto

| Ruta | Qué contiene |
| --- | --- |
| `rit.js` | Punto de entrada: lectura de argumentos y arranque. |
| `lib/` | El programa. `commands.js` registra todos los comandos; `repl.js` es el bucle de la shell; `exec.js` ejecuta y confirma comandos; `api.js` habla con los proveedores; `prompt.js`, `home.js` y `themes.js` construyen el aspecto. |
| `lib/lang/` | Traducciones: `en.js` y `eo.js`. El texto fuente es el español. |
| `plugins/` | Plugins de ejemplo incluidos con el proyecto. |
| `test/` | La suite de pruebas. |
| `docs/` | Esta documentación, en `en/` y `es/`. |

## Ejecutar las pruebas

```sh
npm test
```

La suite usa el ejecutor de pruebas integrado de Node, sin dependencias. Algunas pruebas arrancan un pequeño servidor HTTP local; otras ejecutan la shell en un pseudo-terminal.

## Añadir un comando

1. Regístralo en `lib/commands.js` con `register(nombre, descripción, manejador, opciones)`.
2. Pasa su descripción y sus mensajes por `__t('…')`.
3. Añade las traducciones a `lib/lang/en.js` y `lib/lang/eo.js`.
4. Añade una prueba en `test/`.

Ejecuta `npm test`. La prueba `i18n.test.js` falla si una cadena `__t('…')` no tiene traducción en inglés o esperanto, así sabrás qué falta.

## Escribir textos para el usuario

- Escribe los textos visibles con `__t('…')`, usando el texto en español como clave.
- Mantén las claves exactas. Cambiar una clave sin actualizar las traducciones rompe la prueba.
- Los valores interpolados van después del texto traducido, por ejemplo `__t('marcador: ') + valor`.

## Documentación

Cuando cambie un comando o un ajuste, actualiza la página correspondiente en `docs/en/` y `docs/es/`. La tabla de comandos de `commands.md` se mantiene a mano: añade una fila por cada comando nuevo y mantén la tabla en orden alfabético.

## Pull requests

- Un cambio por pull request, con una descripción corta del motivo.
- Asegúrate de que `npm test` pase.
- No subas claves de la API, archivos personales de `~/.rit` ni `node_modules`.

## Licencia

Al contribuir aceptas que tu aporte se publique bajo la licencia GPL-3.0-only.
