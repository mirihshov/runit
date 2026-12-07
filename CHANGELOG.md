# Changelog

## 1.0.0-beta.6

- La IA responde preguntas sobre Runit con la documentación de `docs/` y el README, en el idioma de la interfaz.
- `docs/` se incluye en el paquete de npm.
- La IA indica la licencia correcta (GPL-3.0-only) en lugar de MIT.
- El paquete se publica como `rit-runit`.

## 1.0.0-beta.1

Primera versión beta.

- Asistente de IA en la terminal: responde preguntas, propone comandos con vista previa y permiso, y puede investigar en modo agente con comandos de solo lectura.
- Modos de respuesta: automático, chat, comando y agente. Deshacer y rehacer (`--undo`, `--redo`), cola de tareas y modo solo lectura.
- Proveedores compatibles con OpenAI y Anthropic, y modelos locales (Ollama, llama.cpp, vLLM), con reintentos, tiempo de espera y respaldo.
- Sesión de Runit (`rit --shell`, `rit --ia`) con autocompletado en bash, selector de comandos (`rit /`, `rit -`), prompt configurable (runit, ps1 o Starship), resumen del sistema (Runit o fastfetch) y pegado de varias líneas.
- Panel de inicio, temas, marcador del prompt y colores configurables desde `home.json`.
- Verificación de bloques de código antes de mostrarlos, con reparación automática de un intento.
- Idiomas: español, inglés y esperanto.
- `rit --doctor` para diagnosticar la instalación y `rit --setup` como asistente de primera vez.
