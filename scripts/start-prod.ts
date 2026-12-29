import { spawn } from "bun";
import { existsSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dir, "..");
const app = path.join(root, "app");
const extension = process.platform === "win32" ? ".exe" : "";
const binary = path.join(root, "dist-server", `mivo-server${extension}`);

if (!existsSync(binary)) {
       console.error(
              "Production server not found. Run `bun run build:prod` first.",
       );
       process.exit(1);
}

const env = {
       ...process.env,
       NODE_ENV: "production",
       MIVO_ROOT: process.env.MIVO_ROOT ?? root,
       MIVO_DIST_DIR:
              process.env.MIVO_DIST_DIR ?? path.join(root, "app", "dist"),
       MIVO_DATA_DIR:
              process.env.MIVO_DATA_DIR ??
              path.join(root, "server", "data"),
};

const child = spawn([binary], {
       cwd: root,
       env,
       stdout: "inherit",
       stderr: "inherit",
});

const web = spawn(["bun", "run", path.join(app, "server.ts")], {
       cwd: app,
       env,
       stdout: "inherit",
       stderr: "inherit",
});

let stopping = false;
const stop = (signal: NodeJS.Signals) => {
       if (stopping) return;
       stopping = true;
       child.kill(signal);
};

process.on("SIGINT", () => stop("SIGINT"));
process.on("SIGTERM", () => stop("SIGTERM"));

process.exit(await child.exited);
