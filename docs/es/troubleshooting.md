# Solución de problemas

Empieza por el diagnóstico:

```sh
rit --doctor
```

Revisa cada parte y dice qué hacer para cada problema que encuentre.

## `rit: no se encuentra la orden`

`~/.local/bin` no está en tu `PATH`. Añádelo al archivo de inicio de tu shell:

```sh
echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.bashrc
source ~/.bashrc
```

Usa `~/.zshrc` si tu shell es zsh.

## "Sin clave de la API"

Define una clave con `rit --api key <clave>`, o exporta `RIT_API_KEY`, `OPENAI_API_KEY` o `ANTHROPIC_API_KEY`. Revisa también el proveedor: `/api provider`.

## La respuesta nunca llega

- Revisa la conexión, y `/api url` si usas un punto de acceso propio.
- Con un modelo local, comprueba que el servidor esté en marcha (`ollama serve`, `llama-server`, `vllm serve`).
- Si el modelo razona sin responder, mira [Modelos](models.md#tiempos-de-espera-y-reintentos).
- Sube `timeoutSecs` en un equipo lento: `/set timeoutSecs 120`.

## El autocompletado de bash no hace nada

Comprueba que la línea está en `~/.bashrc` con `rit --completion status`. Abre una terminal nueva después de añadirla. Prueba con `complete -p rit`, que debe mostrar `complete -o default -F _rit_complete rit`.

## fastfetch muestra sin colores

fastfetch quita el color cuando su salida no es una terminal. Runit lo ejecuta con `script` para evitarlo, así que instala `script` (paquete `util-linux`). Sin él, usa `fetch.source custom` con `fetch.command "script -qc fastfetch /dev/null"`.

## Starship no aparece

Instala Starship y comprueba `starship --version`. Sin él, `prompt.mode starship` vuelve al prompt `runit`.

## Los iconos salen como cuadros

El icono viene de una Nerd Font. Elige una Nerd Font en la configuración de tu terminal, o elige otro marcador con `/promptmark`.

## Un tema o un color se ve mal

- Comprueba que tu terminal soporte 256 o color verdadero: `echo $COLORTERM`.
- Define `NO_COLOR=1` para ver el diseño sin color.
- Revisa el acento con `/accent`.

## `home.json` se ignora

Ejecuta `rit --home check`. Un error de sintaxis hace que Runit use el diseño por defecto y muestre el error.

## Algo se rompió tras una actualización

Conserva tus ajustes anteriores y revisa las notas de versión en [CHANGELOG.md](../../CHANGELOG.md). Para devolver el panel y el prompt a sus valores por defecto, ejecuta `rit --home init force`; esto sobrescribe `home.json`.

## Reportar un error

Incluye la salida de `rit --version` y de `rit --doctor`, los pasos para reproducirlo y lo que esperabas. Quita antes tu clave de la API y cualquier dato privado.
