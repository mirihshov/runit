# Models

Runit talks to a model through a provider. The provider and model are set with `/api`:

```sh
/api provider openai          # openai, anthropic, ollama, llamacpp or vllm
/api model gpt-4o-mini
/api key <key>                # or set RIT_API_KEY / OPENAI_API_KEY / ANTHROPIC_API_KEY
/api url https://…/v1         # only for a custom endpoint
/models                       # list the models your key can use
```

## Hosted providers

| Provider | Default URL |
| --- | --- |
| `openai` | `https://api.openai.com/v1` |
| `anthropic` | Anthropic's API |

Any server that speaks the OpenAI chat format works with `openai` and a custom `/api url`.

## Local models

Start a local server, then select its provider. No key is needed.

| Provider | Start the server | Default URL |
| --- | --- | --- |
| `ollama` | `ollama serve` and `ollama pull llama3.2` | `http://localhost:11434/v1` (change it with `OLLAMA_HOST`) |
| `llamacpp` | `llama-server -m model.gguf --port 8080` | `http://localhost:8080/v1` |
| `vllm` | `vllm serve <model>` | `http://localhost:8000/v1` |

`/local` looks for a running local server and offers to use it.

## Fallback

If the main provider fails after its retries, Runit can use a local model instead:

```sh
/set fallback ollama llama3.2
/set fallback off
```

Only local providers are accepted as fallback, so your key is never sent to a second service by mistake.

## Timeouts and retries

- `timeoutSecs` (default 60): seconds without any data before a request fails. The timer restarts with each piece of the answer.
- `retries` (default 2): retries on network errors, timeouts, and HTTP 408, 429 or 5xx. Errors like 401 are not retried.
- A reply that is empty because the model spent its whole budget thinking is retried once, with the same budget and with reasoning turned off. If the model still returns nothing, Runit says so.

If a model reasons for a long time without answering, you can turn reasoning off for it:

```sh
/api body {"chat_template_kwargs":{"enable_thinking":false}}
```

## Tokens

```sh
/tokens
```

Shows the last request (input and output tokens), the session total, and an estimate of the context sent with each request: the command list, your notes and the history. To be warned as the session grows, set a budget:

```sh
/set tokenBudget 200000    # warns at 80 %; 0 means no limit
```

The command list is about a thousand tokens per request. Turn it off with `/set catalog off` if you need the room.

## Intent classification

When a reply contains commands, Runit may ask the model once more to classify the request. It has a 4-second limit and is skipped when the classification is already clear. Turn it off with `/set llmIntent off`.
