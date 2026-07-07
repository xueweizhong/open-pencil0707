import { spawn } from "node:child_process";

const apps = [
  { name: "workbench", command: "npm", args: ["run", "dev:workbench"] },
  { name: "editor", command: "npm", args: ["run", "dev:editor"] },
  { name: "ai-studio", command: "npm", args: ["run", "dev:ai-studio"], env: { NEXT_PUBLIC_APP_BASE_PATH: "/ai-studio" } },
];

const children = new Set();
let shuttingDown = false;

function prefix(name, chunk) {
  const text = chunk.toString();
  for (const line of text.split(/\r?\n/)) {
    if (line.trim().length > 0) {
      process.stdout.write(`[${name}] ${line}\n`);
    }
  }
}

function stopAll(signal = "SIGTERM") {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    child.kill(signal);
  }
}

for (const app of apps) {
  const child = spawn(app.command, app.args, {
    cwd: new URL("..", import.meta.url),
    env: { ...process.env, ...app.env },
    stdio: ["ignore", "pipe", "pipe"],
  });

  children.add(child);
  child.stdout.on("data", (chunk) => prefix(app.name, chunk));
  child.stderr.on("data", (chunk) => prefix(app.name, chunk));
  child.on("exit", (code, signal) => {
    children.delete(child);
    if (!shuttingDown && code !== 0) {
      process.stderr.write(`[${app.name}] exited with code ${code ?? "null"} signal ${signal ?? "null"}\n`);
      stopAll();
      process.exitCode = code ?? 1;
    }
  });
}

process.on("SIGINT", () => stopAll("SIGINT"));
process.on("SIGTERM", () => stopAll("SIGTERM"));
