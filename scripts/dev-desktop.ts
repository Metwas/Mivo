import { spawn } from "bun";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dir, "..");
const desktop = path.join(root, "desktop");
const runtimeDir = path.join(desktop, "target", "debug");
const devUrl = process.env.MIVO_DEV_URL ?? "http://localhost:5173";
const cefPath = process.env.CEF_PATH ?? path.join(homedir(), ".local", "share", "cef");
if (!process.env.CEF_PATH && existsSync(cefPath)) process.env.CEF_PATH = cefPath;


function withRuntimePath(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const next = { ...env };
  if (process.platform === "win32") {
    next.PATH = `${runtimeDir};${next.PATH ?? ""}`;
  } else if (process.platform === "darwin") {
    next.DYLD_FALLBACK_LIBRARY_PATH = `${runtimeDir}:${next.DYLD_FALLBACK_LIBRARY_PATH ?? ""}`;
  } else {
    next.LD_LIBRARY_PATH = `${runtimeDir}:${next.LD_LIBRARY_PATH ?? ""}`;
  }
  return next;
}

const dev = spawn(["bun", "run", "dev"], {
  cwd: root,
  env: { ...process.env, NODE_ENV: "development" },
  stdout: "inherit",
  stderr: "inherit",
});

console.log(`› Waiting for ${devUrl}…`);
const deadline = Date.now() + 60_000;
while (Date.now() < deadline) {
  try {
    const response = await fetch(devUrl);
    if (response.ok) break;
  } catch {
    // The dev server is still starting.
  }
  await Bun.sleep(250);
}

const app = spawn(
  [
    "cargo",
    "run",
    "--manifest-path",
    path.join(desktop, "Cargo.toml"),
    "--bin",
    "mivo-desktop",
  ],
  {
    cwd: root,
    env: withRuntimePath({
      ...process.env,
      MIVO_URL: devUrl,
      NODE_ENV: "development",
    }),
    stdout: "inherit",
    stderr: "inherit",
  },
);

let stopping = false;
async function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  app.kill();
  dev.kill();
  await Promise.allSettled([app.exited, dev.exited]);
  process.exit(code);
}

process.on("SIGINT", () => void stop(0));
process.on("SIGTERM", () => void stop(0));

const code = await Promise.race([app.exited, dev.exited]);
await stop(code);
