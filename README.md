# agent-browser-automate

A worker runs queued tasks in parallel. Each task gets its own browser. Results are appended to `results.jsonl`. Limits are in [`src/config.ts`](src/config.ts).

## Docker

```bash
cp .env.example .env   # LLM_BASE_URL, LLM_API_KEY, LLM_MODEL
docker build -t agent-browser-automate .
docker run -d --name agent --env-file .env --shm-size=2g \
  -v "$PWD/state:/state" agent-browser-automate
docker exec agent node dist/add-task.js "Open https://example.com and report the heading"
```

`add-task` prints the task id and returns immediately. Watch `state/results.jsonl`.

## Local (Node 24+, npm 12.2+)

```bash
npm install && npx agent-browser install
npm run dev
npm run add-task -- "Open https://example.com and report the heading"
```

Queue files are `state/tasks.jsonl` and `state/results.jsonl`.
