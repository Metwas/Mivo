// Writes latest.json, the file installed apps read to find out about a new release.
//
//   bun run scripts/release-manifest.ts <folder with the release files>
import { existsSync } from "node:fs";
import path from "node:path";

const dir = path.resolve(process.argv[2] ?? "release");
const pkg = await Bun.file(path.resolve(import.meta.dir, "..", "package.json")).json();

// Keys match PLATFORM in server/src/desktopUpdate.ts.
const assets = {
  "appimage-x86_64": "Mivo-x86_64.AppImage",
  "windows-x86_64": "Mivo-Setup-x86_64.exe",
};

const platforms: Record<string, { name: string; size: number; sha256: string }> = {};
for (const [platform, name] of Object.entries(assets)) {
  const file = path.join(dir, name);
  if (!existsSync(file)) throw new Error(`Missing release file: ${file}`);
  const hash = new Bun.CryptoHasher("sha256");
  for await (const chunk of Bun.file(file).stream()) hash.update(chunk);
  platforms[platform] = { name, size: Bun.file(file).size, sha256: hash.digest("hex") };
}

const output = path.join(dir, "latest.json");
await Bun.write(output, `${JSON.stringify({ version: pkg.version, platforms }, null, 2)}\n`);
console.log(`✓ ${output}`);
