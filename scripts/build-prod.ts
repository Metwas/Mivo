import { $ } from "bun";
import { existsSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dir, "..");
const extension = process.platform === "win32" ? ".exe" : "";
const outfile = path.join(root, "dist-server", `mivo-server${extension}`);

process.env.NODE_ENV = "production";

console.log("› Building minified web client…");
await $`bun run --cwd app build`;

await $`bun run scripts/build-server.ts`;

if (!existsSync(outfile)) {
  throw new Error("The production server binary was not created.");
}

console.log(`✓ Production build ready: ${path.relative(root, outfile)}`);
