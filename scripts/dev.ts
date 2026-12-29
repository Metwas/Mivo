import { spawn } from "bun";

const env = {
       ...process.env,
       NODE_ENV: process.env.NODE_ENV ?? "development",
};

const server = spawn(["bun", "--watch", "server/src/index.ts"], {
       cwd: process.cwd(),
       env,
       stdout: "inherit",
       stderr: "inherit",
});

const web = spawn(["bun", "run", "--cwd", "app", "dev"], {
       cwd: process.cwd(),
       env,
       stdout: "inherit",
       stderr: "inherit",
});

let stopping = false;

async function stop(code = 0) {
       if (stopping) return;
       stopping = true;
       server.kill();
       web.kill();
       await Promise.allSettled([server.exited, web.exited]);
       process.exit(code);
}

process.on("SIGINT", () => void stop(0));
process.on("SIGTERM", () => void stop(0));

const exitCode = await Promise.race([server.exited, web.exited]);
await stop(exitCode);
