# Modelos

Runit habla con un modelo a través de un proveedor. El proveedor y el modelo se eligen con `/api`:

```sh
/api provider openai          # openai, anthropic, ollama, llamacpp o vllm
/api model gpt-4o-mini
/api key <clave>              # o define RIT_API_KEY / OPENAI_API_KEY / ANTHROPIC_API_KEY
/api url https://…/v1         # solo para un punto de acceso propio
/models                       # lista los modelos que tu clave puede usar
```

## Proveedores en la nube

| Proveedor | URL por defecto |
| --- | --- |
| `openai` | `https://api.openai.com/v1` |
| `anthropic` | La API de Anthropic |

Cualquier servidor que hable el formato de chat de OpenAI funciona con `openai` y una `/api url` propia.

## Modelos locales

Arranca un servidor local y elige su proveedor. No hace falta clave.

| Proveedor | Arrancar el servidor | URL por defecto |
| --- | --- | --- |
| `ollama` | `ollama serve` y `ollama pull llama3.2` | `http://localhost:11434/v1` (cámbiala con `OLLAMA_HOST`) |
| `llamacpp` | `llama-server -m modelo.gguf --port 8080` | `http://localhost:8080/v1` |
| `vllm` | `vllm serve <modelo>` | `http://localhost:8000/v1` |

`/local` busca un servidor local en marcha y te ofrece usarlo.

## Respaldo (fallback)

Si el proveedor principal falla tras sus reintentos, Runit puede usar un modelo local:

```sh
/set fallback ollama llama3.2
/set fallback off
```

Solo se aceptan proveedores locales como respaldo, para que tu clave nunca se envíe por error a otro servicio.

## Tiempos de espera y reintentos

- `timeoutSecs` (por defecto 60): segundos sin ningún dato antes de que una petición falle. El temporizador se reinicia con cada trozo de la respuesta.
- `retries` (por defecto 2): reintentos ante errores de red, tiempos de espera y HTTP 408, 429 o 5xx. Errores como 401 no se reintentan.
- Una respuesta vacía porque el modelo gastó todo su presupuesto razonando se reintenta una vez, con el mismo presupuesto y con el razonamiento desactivado. Si el modelo sigue sin devolver nada, Runit lo indica.

Si un modelo razona mucho tiempo sin responder, puedes desactivar el razonamiento:

```sh
/api body {"chat_template_kwargs":{"enable_thinking":false}}
```

## Tokens

```sh
/tokens
```

Muestra la última petición (tokens de entrada y salida), el total de la sesión y una estimación del contexto que se envía en cada petición: la lista de comandos, tus notas y el historial. Para recibir un aviso al crecer la sesión, define un presupuesto:

```sh
/set tokenBudget 200000    # avisa al 80 %; 0 significa sin límite
```

La lista de comandos ocupa unos mil tokens por petición. Desactívala con `/set catalog off` si necesitas ese espacio.

## Clasificación de la intención

Cuando una respuesta contiene comandos, Runit puede pedir al modelo una vez más que clasifique la petición. Tiene un límite de 4 segundos y se omite cuando la clasificación ya es clara. Desactívala con `/set llmIntent off`.
