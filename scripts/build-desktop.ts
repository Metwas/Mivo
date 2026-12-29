import { $ } from "bun";
import { existsSync } from "node:fs";
import { cp, mkdir, readdir, rm } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dir, "..");
const desktop = path.join(root, "desktop");
const output = path.join(root, "release", "desktop");
const serverName = process.platform === "win32" ? "mivo-server.exe" : "mivo-server";
const serverBinary = path.join(root, "dist-server", serverName);
const stagedResources = path.join(desktop, "resources", "mac");
const isMac = process.platform === "darwin";
const isWindows = process.platform === "win32";
const cefPath = process.env.CEF_PATH ?? path.join(homedir(), ".local", "share", "cef");
if (!process.env.CEF_PATH && existsSync(cefPath)) process.env.CEF_PATH = cefPath;


await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

console.log("› Building web client and backend…");
await $`bun run build:prod`;

if (isMac) {
  await rm(path.join(stagedResources, "dist"), { recursive: true, force: true });
  await rm(path.join(stagedResources, serverName), { force: true });
  await cp(path.join(root, "app", "dist"), path.join(stagedResources, "dist"), {
    recursive: true,
  });
  await cp(serverBinary, path.join(stagedResources, serverName));
}

console.log("› Building CEF desktop bundle…");
await $`cargo run --manifest-path ${path.join(desktop, "Cargo.toml")} --bin bundle-desktop -- ${output}`;

if (isMac) {
  await rm(path.join(stagedResources, "dist"), { recursive: true, force: true });
  await rm(path.join(stagedResources, serverName), { force: true });
  console.log(`✓ Desktop app ready: ${path.join(output, "Mivo.app")}`);
} else {
  const bundle = path.join(output);
  await cp(path.join(root, "app", "dist"), path.join(bundle, "dist"), { recursive: true });
  await cp(serverBinary, path.join(bundle, serverName));

  // CEF's "minimal" Linux build ships libcef.so with full debug info (~1.4 GB).
  // Stripping brings it to ~260 MB. Never strip mivo-server: Bun appends the
  // app payload to the executable and stripping can corrupt it.
  if (process.platform === "linux") {
    console.log("› Stripping debug symbols from libcef.so…");
    await $`strip --strip-unneeded ${path.join(bundle, "libcef.so")}`;
  }

  // Keep only the Chromium UI locales we need (en-US is CEF's required fallback).
  const localesDir = path.join(bundle, "locales");
  if (existsSync(localesDir)) {
    const keep = (process.env.MIVO_LOCALES ?? "en-US,en-GB").split(",").map((l) => l.trim());
    for (const file of await readdir(localesDir)) {
      const locale = file.replace(/\.pak(\.info)?$/, "").replace(/_(MASCULINE|FEMININE|NEUTER)$/, "");
      if (!keep.includes(locale)) await rm(path.join(localesDir, file), { force: true });
    }
  }

  console.log(`✓ Desktop app ready: ${path.join(bundle, `mivo-desktop${isWindows ? ".exe" : ""}`)}`);
}
