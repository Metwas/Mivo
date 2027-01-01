# Mivo development

Building, running and deploying Mivo from source. For using the app, see the [README](../README.md).

A photo, video, and music library with **user accounts**, **SQLite**, **pluggable S3
storage**, and a **cross-platform CEF desktop app written in Rust**.

- **Web**: SolidJS frontend + Bun backend, served from one origin.
- **Desktop**: Rust shell embedding Chromium (CEF) with GPU-accelerated rendering and
  a compiled Bun backend child process.
- **Storage**: local filesystem for the demo, with an adapter interface for S3-compatible
  providers (Cloudflare R2, MinIO, Wasabi, AWS S3, B2, etc.).
- **Auth**: email/password accounts, Argon2id password hashes, 1-day sliding JWT
  bearer tokens, per-user content isolation.

## Features

- **Accounts** — register, sign in, persistent sessions, sign out. Every user gets a
  private library.
- **Media library** — photos and videos with grid/list views, search, sorting,
  favorites, pagination, and windowed rendering.
- **Page-aware imports** — Photos accepts images, Videos accepts video, Music accepts
  audio, and All media/Favorites/Collections accept both photos and videos.
- **Thumbnails** — uploads get a compact JPEG preview stored through the active
  storage adapter. Photos are decoded server-side; videos use the browser-captured
  poster frame. Grids, lists, collection covers, and video posters load the preview;
  the full-resolution file is loaded when you open the viewer.
- **Collections** — create, rename, recolor, move media, and delete collections.
- **Secure collections** — Argon2-hashed passcodes verified by the server. Items in a
  locked collection are omitted from general views and search until unlocked.
- **Music library and player** — local audio import, per-user tracks, persistent queue,
  shuffle, repeat, seek, volume, hardware media keys, and a live queue position badge.
- **Full-page visualizer** — a WebGL music visualizer with three audio-reactive shaders
  (Aurora, Ripple, Tunnel), a reactive audio-bar spectrum, song metadata, transport
  controls, and mode cycling.
- **Internet radio** — 20 curated stations spanning ambient, lo-fi, synthwave, house,
  country, and rock. Highlights include SomaFM Groove Salad, cliamp Lofi/Synthwave/NCS,
  181.FM country and classic rock, Absolute Radio 70s/90s/Classic Rock, Kerrang! Radio,
  OUR HOUSE FM, and MoveDaHouse. Includes searchable grid/list views and live playback in
  the persistent player. Streams are relayed through an allowlisted backend proxy so they
  stay same-origin, work in the CEF desktop shell, and remain analysable by the visualizer.
- **Track selection** — select tracks with checkboxes or select all, then play, bulk-edit
  artist/album/title, or delete. Editing the current track updates the player immediately.
- **Accent colors** — choose from eight presets or a custom color in Settings. The accent
  drives titles, controls, highlights, and the visualizer, with contrast-aware text.
- **Server selection** — point the app at a local or hosted Mivo backend from Settings,
  test the connection, or auto-detect a Mivo server running on this machine.
- **Playlists** — select media (or Select all) and play a fullscreen photo/video
  playlist with loop/once behavior.
- **Calendar** — month, week, day, and agenda views with event groups, repeating
  events, drag-to-create, and changes saved per account.
- **Immersive viewer** — zoom with the mouse wheel, pinch, buttons, or double-tap;
  drag to pan when zoomed; and hide the interface with the maximize button or `H`
  for an edge-to-edge view. The same controls work in fullscreen playlists.
- **Image canvas editor** — open any photo in the viewer and press `E` (or use
  Edit) for an infinite dot-grid canvas. Add images, pan and zoom, arrange,
  rotate, resize, layer, and export or save an edited copy.
- **Conversions and compression** — image copies can be converted to
  PNG/JPEG/WebP/AVIF/JXL with quality and scale controls; videos can be converted to
  MP4/WebM. Images use fast native encoding, with ffmpeg for video and AVIF/JXL
  fallback when available.
- **Desktop integration** — the same File API import path as the browser, running in a
  bundled Chromium shell with GPU compositing and accelerated canvas/WebGL rendering.
- **Themes** — OLED black (default), Dim, Light, Blue, Green, and Neon.
- **Theme, layout, and playback preferences** are stored locally on the client.
- **Sample content** — every new account is seeded with a sample library and six
  original instrumental tracks.

## Getting started

Requirements: **Bun 1.4.4+** (for the built-in `Bun.Image` pipeline), and for desktop
builds, Rust plus the CEF build toolchain and platform libraries for your OS. See
[`docs/desktop.md`](docs/desktop.md).

```bash
bun install
bun run dev
```

This starts:

- Bun API on <http://127.0.0.1:8787>
- Vite frontend on <http://localhost:5173> (proxying `/api` to Bun)

Open <http://localhost:5173>. Use **Open demo library** or the seeded credentials:

```
demo@mivo.local
demo1234
```

`SEED_DEMO=false` disables the demo account and sample-library seeding.

## Web production

```bash
bun run build:prod
bun run start:prod
```

`build:prod` creates a minified Vite client and compiles the Bun server into a
standalone, minified binary at `dist-server/mivo-server` with a bytecode
cache for faster startup. `start:prod` runs that binary in production mode and
serves both the built frontend and the API from one process.

```bash
bun run prod          # build:prod + start:prod
```

The production server defaults to `127.0.0.1:8787`. Set `MIVO_HOST=0.0.0.0`
to expose it, and put it behind a reverse proxy with TLS for a real deployment.
Static assets under `/assets/` are cached immutably; `index.html` is served with
`Cache-Control: no-cache`.

The lighter `bun run build:web && bun run start` workflow still works when you
want to run the TypeScript server directly.

## Desktop

```bash
bun run desktop:dev     # CEF window + Vite + Bun dev server
bun run desktop:build   # minified frontend + backend + CEF bundle
```

The desktop shell is a native Rust application using Chromium Embedded Framework
(CEF), not an OS webview. It starts the compiled Bun backend on a random loopback
port, waits for it to become ready, then opens a frameless CEF window at that origin.
The app's own topbar is the window chrome; Chromium's title bar, tabs, and toolbar are
hidden. The window is freely resizable, the layout reflows to the window size, and
**F11** toggles native fullscreen. The backend uses a stable loopback port, and the
CEF profile lives in the platform app-data directory, so the JWT session, accent color,
and theme survive app restarts. On exit the backend child process is terminated with the
shell.

`bun run desktop:build` writes a runnable bundle to `release/desktop`:

- **Linux / Windows** — the executable, CEF runtime files, `dist/`, and
  `mivo-server` in one directory.
- **macOS** — `Mivo.app` with the frontend and backend under
  `Contents/Resources`.

The first desktop build downloads the CEF binary distribution and compiles
`libcef_dll_wrapper`, so it takes longer than web builds. Set `CEF_PATH` to a shared
CEF directory to reuse it across builds. See [`docs/desktop.md`](docs/desktop.md) for
platform prerequisites, GPU switches, and cross-compilation notes.

## Architecture

```text
mivo/
├── app/                       # SolidJS frontend (web + CEF shell)
│   ├── src/
│   │   ├── lib/
│   │   │   ├── api.ts         # API base, bearer token, signed URLs
│   │   │   ├── auth.ts        # session state
│   │   │   ├── platform.ts    # File API picker + browser download path
│   │   │   ├── library.ts     # per-user media store
│   │   │   ├── collections.ts
│   │   │   ├── music.ts
│   │   │   ├── radio.ts       # station catalog + proxy-backed live tracks
│   │   │   └── player.ts
│   │   └── components/
│   ├── public/media/          # bundled demo photos/clips
│   ├── public/music/          # bundled demo tracks
│   └── dist/                  # production frontend build
├── dist-server/               # compiled production server (gitignored)
├── server/
│   ├── src/
│   │   ├── index.ts           # Bun HTTP API + static frontend
│   │   ├── auth.ts            # users, Argon2id, sessions
│   │   ├── db.ts              # SQLite schema
│   │   ├── seed.ts            # per-user sample library
│   │   ├── serialize.ts       # API DTOs + signed file URLs
│   │   ├── thumbnail.ts       # upload preview generation (Bun.Image)
│   │   ├── radio.ts           # curated public radio catalog + stream proxy
│   │   └── storage/           # local + S3 adapters
│   └── data/                  # SQLite + local storage (gitignored)
├── desktop/                   # Rust + CEF desktop shell
│   ├── src/main.rs            # CEF launch, GPU switches, backend lifecycle
│   ├── src/server.rs          # backend child process + app data paths
│   ├── src/shared/            # CEF app, window, and client handlers
│   ├── resources/             # mac resources + app icons
│   └── Cargo.toml
├── scripts/                   # dev, production, and desktop build helpers
├── docs/desktop.md
└── .env.example
```

## Auth and security

- Passwords are hashed with **Argon2id** via `Bun.password`.
- Sessions are HS256-signed JWT bearer tokens. They expire after **1 day of
  inactivity** and are refreshed on authenticated activity. Only a SHA-256 hash of the
  current token is stored in SQLite, and deleting the session revokes the JWT.
- All library queries are scoped by `user_id`.
- Secure collection passcodes are hashed with Argon2id server-side. Unlocks are
  session-scoped and persist until you lock the collection or sign out.
- Uploaded file links are HMAC-signed, expiring URLs. They do not rely on cookies.
- API CORS is limited to local/configured origins; bearer tokens are required for
  account and library operations.
- The demo storage adapter writes uploads to the local filesystem. For production, use
  TLS and a persistent S3-compatible bucket.

## Storage adapters

`STORAGE_DRIVER=local` (default) writes to `server/data/storage` (or the desktop app
data directory).

`STORAGE_DRIVER=s3` uses Bun's S3 client. Set:

```bash
STORAGE_DRIVER=s3
S3_BUCKET=...
S3_REGION=auto
S3_ENDPOINT=https://...
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
```

The `StorageAdapter` interface (`put`, `get` with range support, `delete`) makes it
straightforward to add another backend without changing API routes or the frontend.
Original files and generated thumbnails use the same adapter, so S3 deployments keep
both in the bucket. Demo assets remain bundled with the frontend, so the demo does not
require an S3 bucket.

## File handling

- **Web**: the app uses `<input type="file">`/File API for imports and `fetch` + `Blob`
  downloads.
- **Desktop**: imports use the webview's system file picker; downloads use the native
  save dialog and filesystem plugin. The backend still owns storage and access control.
- **Thumbnails**: `POST /api/media` writes a JPEG preview (up to 640×480,
  aspect-preserving) and stores its storage key on the media row.
  `/api/files/thumb/:id` serves it with its own signed token. Photos and video poster
  frames are decoded with Bun's built-in image pipeline, including JPEG, PNG, WebP,
  HEIC, and AVIF where the platform supports them.

## API overview

| Method | Route | Purpose |
| --- | --- | --- |
| POST | `/api/auth/register` | Create account and seed its sample library |
| POST | `/api/auth/login` | Sign in |
| POST | `/api/auth/logout` | Revoke session |
| GET | `/api/auth/me` | Session user |
| PATCH | `/api/profile` | Update display name/profile avatar |
| GET/POST | `/api/collections` | List/create collections |
| PATCH/DELETE | `/api/collections/:id` | Update/delete collection |
| POST | `/api/collections/:id/unlock` | Verify passcode |
| POST | `/api/collections/:id/lock` | Re-lock collection |
| GET/POST | `/api/media` | List/upload media |
| POST | `/api/media/bulk` | Favorite/move media |
| POST | `/api/media/delete` | Delete media + files |
| GET/POST | `/api/tracks` | List/upload music |
| DELETE | `/api/tracks/:id` | Delete track + file |
| GET | `/api/radio` | Curated internet-radio catalog |
| GET | `/api/radio/stream/:id` | Allowlisted live radio proxy |
| POST | `/api/demo/restore` | Restore missing sample content |
| GET | `/api/files/:kind/:id` | Signed, range-capable file stream |

## Configuration

Copy `.env.example` to `.env` and adjust. Bun loads `.env` automatically.

| Variable | Default |
| --- | --- |
| `MIVO_PORT` | `8787` |
| `MIVO_HOST` | `127.0.0.1` |
| `MIVO_DATA_DIR` | `./server/data` |
| `MIVO_DIST_DIR` | `./app/dist` |
| `MIVO_SECRET` | generated in the data dir |
| `WEB_ORIGINS` | local Vite and desktop origins (comma-separated; add any other app origins that connect to this API) |
| `SEED_DEMO` | `true` |
| `DEMO_EMAIL` / `DEMO_PASSWORD` | `demo@mivo.local` / `demo1234` |
| `STORAGE_DRIVER` | `local` |

## Development commands

```bash
bun run dev           # Vite + Bun API
bun run typecheck     # frontend + server
bun run build:web     # production frontend
bun run build:prod    # minified frontend + compiled production server
bun run start:prod    # run the compiled production server
bun run prod          # build:prod + start:prod
bun run build:server  # compiled Bun server binary
bun run desktop:dev   # CEF desktop shell against the Vite dev server
bun run desktop:build # minified web + backend + CEF desktop bundle
bun run start         # serve production web build + API (TypeScript server)
```

## Sample content

The bundled photos are from [Unsplash](https://unsplash.com) via
[Picsum](https://picsum.photos), with author credits in the details panel. The clips
and six instrumental tracks are generated locally.

To ship without demo content, set `SEED_DEMO=false`. Existing demo rows can be deleted
from the UI; **Restore sample library** in the empty state puts missing sample content
back.

## Data reset

- Web/server data: remove `server/data/` (SQLite, generated secret, local uploads).
- Desktop data: remove the Mivo app-data directory for your platform.
- Client preferences (theme, sidebar, page size, music volume) live in `localStorage`
  under `mivo:*`.
