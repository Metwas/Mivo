# Desktop shell (Rust + CEF)

Mivo's desktop app is a native Rust process that embeds **Chromium Embedded
Framework (CEF)**. The Bun backend is compiled to a standalone binary and started as a
child process on a random loopback port. CEF loads the production frontend from that
same origin, so the API, signed media URLs, radio proxy, Web Audio analyser, and file
downloads all behave exactly like the web build.

There is no OS webview dependency.

## Architecture

```text
mivo-desktop (Rust)
├── starts mivo-server on 127.0.0.1:<random port>
├── waits until the backend accepts connections
├── initializes CEF with GPU-oriented command-line switches
├── opens a frameless 1440×960 Views window at http://127.0.0.1:<port>
└── kills the backend when the last browser window closes
```

The backend child receives:

| Variable | Value |
| --- | --- |
| `MIVO_HOST` | `127.0.0.1` |
| `MIVO_PORT` | stable port from `<data>/desktop-port` |
| `MIVO_DATA_DIR` | platform app-data directory |
| `MIVO_DIST_DIR` | bundled `dist/` directory |
| `NODE_ENV` | `production` |

Additional desktop debugging overrides:

| Variable | Purpose |
| --- | --- |
| `MIVO_CEF_DEBUG_PORT` | Enables the CEF remote debugging port |
| `MIVO_CEF_CACHE_DIR` | Overrides the persistent CEF profile directory |
| `MIVO_DATA_DIR` | Overrides the backend data directory |
| `MIVO_PORT` | Overrides the stable backend port |
| `MIVO_SERVER_BIN` | Points at a custom backend binary |

The desktop data directory is:

- **Linux** — `~/.local/share/mivo`
- **macOS** — `~/Library/Application Support/mivo`
- **Windows** — `%LOCALAPPDATA%\mivo`

The CEF profile lives under `<data>/cef`, not the OS cache directory. The backend uses
the first free port from `<data>/desktop-port` (default `47820`) so the browser origin
remains stable across launches. A stable origin plus a persistent CEF profile is what
keeps the JWT login, accent color, and theme in `localStorage` across restarts. The JWT
expires after one day without authenticated activity and is refreshed automatically by
an `X-Mivo-Token` response header.

## Build requirements

The first desktop build downloads the CEF binary distribution and compiles
`libcef_dll_wrapper`, so it is substantially slower than a web build.

The window is frameless: Chromium's title bar, tab strip, and toolbar are not shown.
A 10px strip along the top of the client area is registered as a draggable region, so
the window can still be moved. The window is resizable and the web content reflows to
the new viewport size.

Press **F11** to toggle native fullscreen (`Ctrl+Cmd+F` on macOS). Close it with the
platform shortcut (`Alt+F4` on Windows/Linux, `Cmd+Q` on macOS).

### Linux

- Rust 1.85+ and Cargo
- CMake, Ninja, Clang/LLVM
- GTK 3, NSS, X11/XWayland, GBM, ALSA/PulseAudio development libraries

On Debian/Ubuntu, the usual set is:

```bash
sudo apt install build-essential cmake ninja-build clang lld \
  libgtk-3-dev libnss3-dev libx11-dev libxkbcommon-dev libdrm-dev \
  libgbm-dev libasound2-dev
```

### macOS

- Xcode Command Line Tools
- CMake and Ninja (for example through Homebrew)

### Windows

- Visual Studio Build Tools with the Desktop C++ workload
- CMake and Ninja
- Rust `x86_64-pc-windows-msvc` target

## Commands

```bash
bun run desktop:dev     # Vite dev server + CEF window in debug mode
bun run desktop:build   # production frontend + backend + CEF bundle
```

`desktop:dev` starts `bun run dev`, waits for `http://localhost:5173`, and launches the
CEF binary with `MIVO_URL` pointing at Vite. The Rust shell skips starting its own
backend in that mode.

`desktop:build` runs the production web/server build, compiles the CEF app, and copies
the backend and frontend into the bundle.

### Output

- **Linux / Windows** — `release/desktop/` containing the executable, CEF runtime,
  `mivo-server`, and `dist/`.
- **macOS** — `release/desktop/Mivo.app`.

The Rust shell searches for the backend and frontend next to the executable, with
macOS also checking `../Resources`. `MIVO_SERVER_BIN` and `MIVO_DIST_DIR`
can override the search for debugging.

### Packages

```bash
bun run desktop:appimage    # release/Mivo-x86_64.AppImage (on Linux)
bun run desktop:installer   # release/Mivo-Setup-x86_64.exe (on Windows, needs Inno Setup 6.3+)
```

Add `--no-build` to package the existing `release/desktop`.

## Releases

`.github/workflows/release.yml` builds both packages on GitHub Actions and publishes them, with the
`latest.json` the updater reads, as a release of [Metwas/Mivo](https://github.com/Metwas/Mivo). Push a
version tag newer than the last release to start it:

```bash
git tag v0.9.1
git push origin v0.9.1
```

The tag sets the version of the build. Run `bun run version:set 0.3.0` to record the same version
in the source. Tags such as `v0.3.0-beta.1` become pre-releases, which installed apps ignore. Use
**Run workflow** on the Actions tab for a test build without a release.

## Updates

Each launch checks the newest GitHub release once and asks before downloading anything. **Not now**
hides the prompt until the next launch; Settings → Updates has the same update on demand.

1. The backend reads `latest.json` from the release, downloads the package to `<data>/updates` and
   checks its size and SHA-256 (`server/src/desktopUpdate.ts`).
2. On restart, or when the window closes, the shell installs it (`desktop/src/update.rs`). An
   AppImage is replaced in place; on Windows the installer runs silently.
3. Downloads, web assets and Chromium caches of the old version are removed. The library, sign-in
   and settings are kept.

The repository to check is compiled in through `MIVO_UPDATE_REPO=owner/name`, which the workflow
sets to its own repository and local builds default to `Metwas/Mivo`. It must be public, because the app downloads without signing in.
Updates are off when it is set to an empty string, in development, and when Mivo isn't running from an AppImage
in a writable folder, an unpacked AppImage in a writable folder, or the Windows installer.

An unpacked AppImage is one extracted with `--appimage-extract`, as AppImage installers do on systems
without FUSE 2. It downloads the same AppImage; on quit the shell unpacks it next to the old
`squashfs-root`, swaps the two folders, and puts the old one back if the swap fails.

To try the flow against a local server, set `MIVO_UPDATE_URL` to a URL that serves
`/latest/download/latest.json` and `/download/v<version>/<file>`.

## CEF cache

The `cef` crate downloads the runtime into the Cargo build directory on first use. To
share the CEF binaries between builds and target directories:

```bash
# Linux/macOS
export CEF_PATH="$HOME/.local/share/cef"

# Windows PowerShell
$env:CEF_PATH="$env:USERPROFILE\.local\share\cef"
```

The selected CEF version is `156.2.0+156.0.14` (Chromium 156).

## GPU and runtime switches

The shell appends these Chromium switches before CEF initialization:

```text
--enable-gpu-rasterization
--enable-zero-copy
--ignore-gpu-blocklist
--enable-native-gpu-memory-buffers
--enable-accelerated-video-decode
--enable-accelerated-2d-canvas
--enable-gpu-compositing
--enable-oop-rasterization
--disable-background-timer-throttling
--disable-renderer-backgrounding
--disable-backgrounding-occluded-windows
--autoplay-policy=no-user-gesture-required
--enable-features=CanvasOopRasterization
--hide-controls
```

Additional platform-specific switches:

- **macOS** — `--force_high_performance_gpu`
- **Windows** — `--disable-features=CalculateNativeWinOcclusion`

`--ignore-gpu-blocklist` is intentional for this GPU-oriented build. If a particular
driver is unstable, remove that switch or add the vendor-specific workaround flags.

## Sandbox

The current build runs CEF with `no_sandbox` enabled so the same Cargo build works on
Linux, macOS, and Windows without platform-specific helper/bootstrap packaging. For a
hardened distribution, enable the `cef/sandbox` feature and use the generated helper
binary plus the platform bundle layout; on Linux the `chrome-sandbox` helper must have
the correct setuid permissions.

## Cross-compilation

CEF ships separate runtime binaries per platform. The most reliable workflow is to run
`bun run desktop:build` on each target OS (or in a CI matrix). Cross-compiling the Rust
shell with `cargo-xwin` to Windows is supported by `cef-rs`, but the Bun backend, the
`dist/` payload, and the CEF runtime must be built for the same target as well.

## Troubleshooting

- **Blank window / backend timeout** — run `bun run build:prod` and confirm
  `dist-server/mivo-server` and `app/dist/index.html` exist.
- **CEF library not found** — set `CEF_PATH`, or run the app from the bundle directory
  rather than from a copied executable.
- **Software rendering fallback** — check `chrome://gpu` inside the app via the CEF
  remote debugging port if enabled, and verify the GPU switches were not overridden.
- **First build takes a long time** — CEF and the C++ wrapper are large; subsequent
  builds are incremental.
