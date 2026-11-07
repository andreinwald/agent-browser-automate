# agent-browser-automate

Terminal task → LLM tool loop → [agent-browser](https://agent-browser.dev/) until `finish_task` or limits in [`src/config.ts`](src/config.ts).

## Docker (recommended)

```bash
cp .env.example .env   # LLM_BASE_URL, LLM_API_KEY, LLM_MODEL
docker build -t agent-browser-automate .
docker run --rm --env-file .env --shm-size=1g agent-browser-automate "Your task"
```

Any OpenAI-compatible Chat Completions endpoint works (`https://api.openai.com/v1` by default).

## Local (Node 24+, npm 12.2+)

```bash
npm install && npx agent-browser install
npm run dev -- "Your task"
```
