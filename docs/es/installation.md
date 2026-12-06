# Instalación

## Requisitos

- Node.js 18 o superior.
- Linux o macOS. El autocompletado es para bash.
- Sin dependencias de npm.

## Desde el archivo de la versión

```sh
tar -xzf runit-term-1.0.0-beta.5.tar.gz && cd runit
./install.sh
```

El instalador:

1. Comprueba que Node.js esté disponible y sea lo bastante reciente.
2. Enlaza el comando `rit` en `~/.local/bin`.
3. Revisa que `~/.local/bin` esté en tu `PATH`, y te indica la línea que debes añadir si no lo está.
4. Añade la línea de autocompletado de bash a `~/.bashrc` (puedes omitirlo, ver abajo).
5. Abre el asistente de configuración si lo ejecutas desde una terminal interactiva.

Opciones:

| Opción | Efecto |
| --- | --- |
| `--no-setup` | No abre el asistente de configuración. |
| `--shells bash` | Configura el autocompletado solo para las shells indicadas. Bash es la única soportada. |

## Con npm

Desde la carpeta del proyecto:

```sh
npm install -g .
```

Desde el registro de npm (cuando esté publicado):

```sh
npm install -g runit-term@beta
```

El comando siempre es `rit`.

## Comprobar la instalación

```sh
rit --version
rit --doctor
```

`rit --doctor` revisa Node, el `PATH`, la clave de la API, el autocompletado, el archivo de configuración, `script`, `fastfetch` y `starship`. Cada problema viene con la acción para arreglarlo.

## Actualizar

```sh
rit --update
```

Compara tu versión con la última publicada en npm. Sin red, lo indica y no falla.

## Desinstalar

Quita el enlace y, si lo instalaste con npm, el paquete:

```sh
rm ~/.local/bin/rit
npm uninstall -g runit-term
rm -rf ~/.rit           # tus ajustes, notas e historial
```

Quita la línea de autocompletado de `~/.bashrc` si ya no la quieres.
