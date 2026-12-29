// Sets the app version everywhere it is recorded.
//
//   bun run version:set 0.3.0
//
// The release workflow runs this with the pushed tag, so a build always reports the version it is
// published as. The updater compares the two and would otherwise offer the same update forever.
import path from "node:path";

const version = (process.argv[2] ?? "").replace(/^v/, "");
if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version)) {
  console.error("Usage: bun run version:set <major.minor.patch>");
  process.exit(1);
}

const root = path.resolve(import.meta.dir, "..");
const files: [string, RegExp][] = [
  ["package.json", /("version": ")[^"]+/],
  ["app/package.json", /("version": ")[^"]+/],
  ["server/package.json", /("version": ")[^"]+/],
  ["desktop/Cargo.toml", /(^version = ")[^"]+/m],
  ["desktop/Cargo.lock", /(name = "mivo-desktop"\r?\nversion = ")[^"]+/],
];

for (const [name, pattern] of files) {
  const file = path.join(root, name);
  const text = await Bun.file(file).text();
  if (!pattern.test(text)) throw new Error(`No version found in ${name}`);
  await Bun.write(file, text.replace(pattern, (_, prefix: string) => prefix + version));
}
console.log(`✓ Version set to ${version}`);
