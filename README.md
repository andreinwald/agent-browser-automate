# agent-browser-automate

A worker runs queued tasks in parallel. Each task gets its own browser. Results are appended to `results.jsonl`. Limits are in [`src/config.ts`](src/config.ts).

## Docker

```bash
cp .env.example .env   # LLM_BASE_URL, LLM_API_KEY, LLM_MODEL
docker compose up -d --build
./add-task.sh "Open news.ycombinator.com and tell me top 5 articles"
```

`docker compose stop` pauses the worker. `docker compose start` continues from `storage/`.

`./kill.sh` creates `storage/kill`. Tasks already queued or running are aborted and recorded as `killed`, so they do not start again. While the file exists, new tasks wait. Delete the file to run tasks added after the kill.

`add-task.sh` drops the text into `storage/inbox/` and returns. The worker assigns the id and appends `storage/tasks.jsonl`. Watch `storage/results.jsonl`. Each task lives in `storage/runs/<id>/`: `trace.jsonl` is the log, `snapshots/` holds each page snapshot as a file named with the date and time, and `handoff.json` is the note a restart reads so the task continues in a new browser.
