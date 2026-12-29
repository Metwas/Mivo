import { $ } from "bun";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dir, "..");
const outDir = path.join(root, "dist-server");
const extension = process.platform === "win32" ? ".exe" : "";
const outfile = path.join(outDir, `mivo-server${extension}`);

process.env.NODE_ENV = "production";
await mkdir(outDir, { recursive: true });

// Desktop builds look for updates in this GitHub repository (owner/name). CI sets it to its own
// repository; set it to an empty string to compile the updater out.
const updateRepo = process.env.MIVO_UPDATE_REPO ?? "Metwas/Mivo";
if (updateRepo && !/^[\w.-]+\/[\w.-]+$/.test(updateRepo)) {
  throw new Error(`MIVO_UPDATE_REPO must look like owner/name, got "${updateRepo}"`);
}
const define = `process.env.MIVO_UPDATE_REPO=${JSON.stringify(updateRepo)}`;

console.log("› Compiling minified server binary…");
await $`bun build server/src/index.ts --compile --minify --bytecode --format=esm --target=bun --define ${define} --outfile ${outfile}`;
console.log(`✓ Server ready: ${path.relative(root, outfile)}`);
