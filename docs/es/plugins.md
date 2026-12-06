# Plugins

Un plugin añade comandos a Runit. Es un archivo JavaScript que Runit carga al arrancar.

## Dónde van los plugins

- `plugins/` dentro de la carpeta de Runit: incluidos con el proyecto. Vienen tres ejemplos: `commit.js`, `explica.js` y `fix.js`.
- `~/.rit/plugins/`: tus propios plugins. Se conservan al actualizar.

## Formato

Un plugin exporta un comando o un array de comandos:

```js
module.exports = {
  name: 'saluda',
  desc: 'saluda',
  usage: '[nombre]',
  long: 'Muestra un saludo. /saluda maria muestra "hola maria".',
  run(arg, ctx) {
    const nombre = arg || 'mundo';
    console.log(`hola ${nombre}`);
  },
};
```

| Campo | Obligatorio | Significado |
| --- | --- | --- |
| `name` | sí | Nombre del comando, que se usa como `/nombre` en la shell. |
| `desc` | sí | Descripción corta que se muestra en los menús. |
| `usage` | no | Argumentos que se muestran tras el nombre. |
| `long` | no | Descripción más larga, que aparece en la vista previa. |
| `run(arg, ctx)` | sí | La función. `arg` es el texto que va después del comando. |

Usa `ctx.q(prompt)` para hacer una pregunta al usuario. Escribe la salida con `console.log`. El contexto también trae `cfg`, `S` (estado de la sesión), `save()` y `ui` (utilidades de pantalla).

## Comprobar

Escribe `/plugins` en la shell para ver los plugins que Runit cargó. Si uno no carga, el error aparece ahí.

## Reglas

- Los plugins se cargan después de los comandos integrados, y un plugin con el mismo nombre **reemplaza** al integrado. Elige un nombre que todavía no exista; `/help` te lo confirma.
- Mantén los plugins pequeños y lee lo que ejecutan. Un plugin tiene tus mismos permisos.
