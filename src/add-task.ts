import "dotenv/config";
import { appendTask } from "./queue.js";

const prompt = process.argv.slice(2).join(" ").trim();
if (!prompt) {
  console.error('Usage: npm run add-task -- "<task description>"');
  process.exit(1);
}

const task = await appendTask(prompt);
console.log(task.id);
