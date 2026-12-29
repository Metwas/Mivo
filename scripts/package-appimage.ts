// Wraps the CEF desktop bundle (release/desktop) into a Linux AppImage.
//
//   bun run desktop:appimage            # builds the bundle first, then packages
//   bun run desktop:appimage --no-build # package the existing release/desktop as-is
//
// Uses `appimagetool` from PATH if present, otherwise downloads it once into
// .cache/tools/ (gitignored).
import { $ } from "bun";
import { existsSync } from "node:fs";
import { chmod, cp, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";

if (process.platform !== "linux") {
  console.error("AppImage packaging is only supported on Linux.");
  process.exit(1);
}

const arch = process.arch === "arm64" ? "aarch64" : "x86_64";
const root = path.resolve(import.meta.dir, "..");
const bundle = path.join(root, "release", "desktop");
const appDir = path.join(root, "release", "Mivo.AppDir");
const libDir = path.join(appDir, "usr", "lib", "mivo");
// No version in the name: updates replace the file in place, so it would go stale.
const output = path.join(root, "release", `Mivo-${arch}.AppImage`);

if (!process.argv.includes("--no-build")) {
  await $`bun run ${path.join(root, "scripts", "build-desktop.ts")}`;
}
if (!existsSync(path.join(bundle, "mivo-desktop"))) {
  console.error(`No desktop bundle at ${bundle}. Run without --no-build.`);
  process.exit(1);
}

console.log("› Assembling AppDir…");
await rm(appDir, { recursive: true, force: true });
await mkdir(libDir, { recursive: true });
await cp(bundle, libDir, { recursive: true });
// The setuid sandbox helper can't work from a read-only, user-mounted AppImage
// (the shell runs with no_sandbox unless built with the `sandbox` feature).
await rm(path.join(libDir, "chrome-sandbox"), { force: true });

await writeFile(
  path.join(appDir, "AppRun"),
  `#!/bin/sh
HERE="$(dirname "$(readlink -f "$0")")"
exec "$HERE/usr/lib/mivo/mivo-desktop" "$@"
`,
);
await chmod(path.join(appDir, "AppRun"), 0o755);

await writeFile(
  path.join(appDir, "mivo.desktop"),
  `[Desktop Entry]
Type=Application
Name=Mivo
Comment=Photo, video, and music library
Exec=mivo-desktop %U
Icon=mivo
Terminal=false
Categories=AudioVideo;Player;
StartupWMClass=mivo-desktop
Actions=BigScreen;

[Desktop Action BigScreen]
Name=Open in Big Screen
Exec=mivo-desktop --bigscreen
`,
);
await cp(path.join(root, "desktop", "resources", "mivo.png"), path.join(appDir, "mivo.png"));
await cp(path.join(appDir, "mivo.png"), path.join(appDir, ".DirIcon"));

async function findAppImageTool(): Promise<string> {
  const onPath = Bun.which("appimagetool");
  if (onPath) return onPath;

  const cached = path.join(root, ".cache", "tools", `appimagetool-${arch}.AppImage`);
  if (!existsSync(cached)) {
    const url = `https://github.com/AppImage/appimagetool/releases/download/continuous/appimagetool-${arch}.AppImage`;
    console.log(`› Downloading appimagetool from ${url}…`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to download appimagetool: ${res.status} ${res.statusText}`);
    await mkdir(path.dirname(cached), { recursive: true });
    await Bun.write(cached, res);
    await chmod(cached, 0o755);
  }
  return cached;
}

// CEF ships some dirs as 0700; AppImages must be readable by every user.
await $`chmod -R a+rX ${appDir}`;

const tool = await findAppImageTool();
console.log("› Building AppImage…");
await rm(output, { force: true });
// Extract-and-run avoids needing FUSE to execute appimagetool itself.
await $`${tool} ${appDir} ${output}`.env({ ...process.env, ARCH: arch, APPIMAGE_EXTRACT_AND_RUN: "1" });

await rm(appDir, { recursive: true, force: true });
console.log(`✓ AppImage ready: ${output}`);
