# agent-browser-automate

A worker runs queued tasks in parallel. Each task gets its own browser. Results are appended to `results.jsonl`. Limits are in [`src/config.ts`](src/config.ts).

## Docker

```bash
cp .env.example .env   # LLM_BASE_URL, LLM_API_KEY, LLM_MODEL
docker build -t agent-browser-automate .
docker run -d --name agent --env-file .env --shm-size=2g \
  -v "$PWD/storage:/storage" agent-browser-automate
docker exec agent node dist/add-task.js "Open news.ycombinator.com and tell me top 5 articles"
```

`add-task` prints the task id and returns immediately. Watch `storage/results.jsonl`. Each task writes its own log at `storage/traces/<id>.jsonl` (prompt, every LLM request and response, tool calls, and why it finished). The worker does not print those events.
