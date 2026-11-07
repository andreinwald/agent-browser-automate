# agent-browser-automate

CLI harness that runs an autonomous LLM loop against [agent-browser](https://agent-browser.dev/). Give it a task from the terminal; it navigates the web with compact accessibility snapshots until it calls `finish_task` or hits a step/time limit.

## Setup

No Node install on the host. Docker builds Node, the app, and Chrome into the image.

```bash
cp .env.example .env        # set LLM_API_KEY and LLM_MODEL
docker build -t agent-browser-automate .
```

## Run

```bash
docker run --rm --env-file .env --shm-size=1g \
  agent-browser-automate \
  "Open https://example.com and report the main heading"
```

The browser stays headless inside the container. `--headed` needs a display and is for a local Node install only.

## Local Node (optional)

Requires Node 24+.

```bash
npm install
npx agent-browser install   # download Chrome (first time)
npm run dev -- "Open https://example.com and report the main heading"
npm run dev -- --headed "Open https://example.com and report the main heading"
```

Configure any **OpenAI-compatible** Chat Completions API:

| Variable | Description |
| -------- | ----------- |
| `LLM_BASE_URL` | API prefix (default `https://api.openai.com/v1`) |
| `LLM_API_KEY` | Bearer token |
| `LLM_MODEL` | Model id for that endpoint |
| `MAX_STEPS` | Tool-loop step cap (default `80`) |
| `MAX_RUN_MS` | Wall-clock timeout in ms (default `600000`) |

For Vercel AI Gateway, set `LLM_BASE_URL=https://ai-gateway.vercel.sh/v1` and use a `provider/model` id.
