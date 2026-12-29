// Wraps the CEF desktop bundle (release/desktop) into a Windows installer.
//
//   bun run desktop:installer            # builds the bundle first, then packages
//   bun run desktop:installer --no-build # package the existing release/desktop as-is
//
// Needs Inno Setup 6.3 or newer (`choco install innosetup`).
import { $ } from "bun";
import { existsSync } from "node:fs";
import path from "node:path";

if (process.platform !== "win32") {
  console.error("The Windows installer can only be built on Windows.");
  process.exit(1);
}

const root = path.resolve(import.meta.dir, "..");
const bundle = path.join(root, "release", "desktop");
const pkg = await Bun.file(path.join(root, "package.json")).json();

if (!process.argv.includes("--no-build")) {
  await $`bun run ${path.join(root, "scripts", "build-desktop.ts")}`;
}
if (!existsSync(path.join(bundle, "mivo-desktop.exe"))) {
  console.error(`No desktop bundle at ${bundle}. Run without --no-build.`);
  process.exit(1);
}

const compiler = [
  Bun.which("ISCC"),
  path.join(process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)", "Inno Setup 6", "ISCC.exe"),
].find((candidate) => candidate && existsSync(candidate));
if (!compiler) {
  console.error("Inno Setup was not found. Install it with `choco install innosetup`.");
  process.exit(1);
}

console.log("› Building installer…");
await $`${compiler} /Qp ${`/DAppVersion=${pkg.version}`} ${path.join(root, "desktop", "installer", "mivo.iss")}`;
console.log(`✓ Installer ready: ${path.join(root, "release", "Mivo-Setup-x86_64.exe")}`);
