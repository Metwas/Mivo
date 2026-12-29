import { Database } from "bun:sqlite";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { config, paths } from "./config";

await mkdir(path.dirname(paths.database), { recursive: true });
await mkdir(paths.storage, { recursive: true });

export const db = new Database(paths.database, { create: true });

db.run("PRAGMA journal_mode = WAL;");
db.run("PRAGMA foreign_keys = ON;");
db.run("PRAGMA busy_timeout = 5000;");

db.run(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    avatar TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);
  CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

  CREATE TABLE IF NOT EXISTS collections (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    color TEXT NOT NULL,
    secure INTEGER NOT NULL DEFAULT 0,
    passcode_hash TEXT,
    system INTEGER NOT NULL DEFAULT 0,
    slug TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_collections_user ON collections(user_id);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_collections_slug ON collections(user_id, slug)
    WHERE slug IS NOT NULL;

  CREATE TABLE IF NOT EXISTS collection_unlocks (
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    PRIMARY KEY(session_id, collection_id)
  );

  CREATE TABLE IF NOT EXISTS media (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    collection_id TEXT REFERENCES collections(id) ON DELETE SET NULL,
    kind TEXT NOT NULL,
    name TEXT NOT NULL,
    mime TEXT NOT NULL,
    storage_key TEXT,
    thumb_key TEXT,
    demo_path TEXT,
    demo_poster TEXT,
    poster TEXT,
    width INTEGER NOT NULL DEFAULT 0,
    height INTEGER NOT NULL DEFAULT 0,
    duration REAL,
    bytes INTEGER NOT NULL DEFAULT 0,
    favorite INTEGER NOT NULL DEFAULT 0,
    exif TEXT,
    credit TEXT,
    demo INTEGER NOT NULL DEFAULT 0,
    demo_key TEXT,
    processing INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_media_user ON media(user_id);
  CREATE INDEX IF NOT EXISTS idx_media_collection ON media(collection_id);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_media_demo_key ON media(user_id, demo_key)
    WHERE demo_key IS NOT NULL;

  CREATE TABLE IF NOT EXISTS tracks (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    artist TEXT NOT NULL,
    album TEXT NOT NULL,
    mime TEXT NOT NULL,
    storage_key TEXT,
    demo_path TEXT,
    duration REAL NOT NULL DEFAULT 0,
    bytes INTEGER NOT NULL DEFAULT 0,
    color TEXT NOT NULL,
    demo INTEGER NOT NULL DEFAULT 0,
    demo_key TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_tracks_user ON tracks(user_id);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_tracks_demo_key ON tracks(user_id, demo_key)
    WHERE demo_key IS NOT NULL;

  CREATE TABLE IF NOT EXISTS calendar_groups (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    id TEXT NOT NULL,
    name TEXT NOT NULL,
    color TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    position INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY(user_id, id)
  );

  CREATE INDEX IF NOT EXISTS idx_calendar_groups_user ON calendar_groups(user_id);
  CREATE INDEX IF NOT EXISTS idx_calendar_groups_order ON calendar_groups(user_id, position);

  CREATE TABLE IF NOT EXISTS calendar_events (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    id TEXT NOT NULL,
    title TEXT NOT NULL,
    date_key TEXT NOT NULL,
    end_date TEXT NOT NULL,
    all_day INTEGER NOT NULL DEFAULT 0,
    start_time TEXT NOT NULL DEFAULT '',
    end_time TEXT NOT NULL DEFAULT '',
    group_id TEXT NOT NULL DEFAULT '',
    repeat_rule TEXT NOT NULL DEFAULT 'none',
    position INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY(user_id, id)
  );

  CREATE INDEX IF NOT EXISTS idx_calendar_events_user ON calendar_events(user_id);
  CREATE INDEX IF NOT EXISTS idx_calendar_events_order ON calendar_events(user_id, position);
`);

// Small migrations for databases created before profile avatars and thumbnails.
const userColumns = db.query<{ name: string }, []>("PRAGMA table_info(users)").all();
if (!userColumns.some((column) => column.name === "avatar")) {
       db.run("ALTER TABLE users ADD COLUMN avatar TEXT");
}

const mediaColumns = db.query<{ name: string }, []>("PRAGMA table_info(media)").all();
if (!mediaColumns.some((column) => column.name === "thumb_key")) {
       db.run("ALTER TABLE media ADD COLUMN thumb_key TEXT");
}
// Set while a playback copy of an upload is being encoded (see playback.ts).
if (!mediaColumns.some((column) => column.name === "processing")) {
       db.run("ALTER TABLE media ADD COLUMN processing INTEGER NOT NULL DEFAULT 0");
}

// Media can live outside a collection. Migrate databases created when
// collection_id was required and cascaded on collection deletion.
const mediaSchema = db
       .query<{ name: string; notnull: number }, []>("PRAGMA table_info(media)")
       .all();
const mediaCollectionColumn = mediaSchema.find((column) => column.name === "collection_id");
const mediaCollectionForeignKey = db
       .query<{ from: string; table: string; on_delete: string }, []>("PRAGMA foreign_key_list(media)")
       .all()
       .find((foreignKey) => foreignKey.from === "collection_id");
const needsNullableCollection =
       mediaCollectionColumn?.notnull === 1 ||
       (mediaCollectionForeignKey !== undefined && mediaCollectionForeignKey.on_delete !== "SET NULL");

if (needsNullableCollection) {
       db.run("PRAGMA foreign_keys = OFF;");
       try {
              db.transaction(() => {
                     db.run("DROP TABLE IF EXISTS media_new");
                     db.run(`
        CREATE TABLE media_new (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          collection_id TEXT REFERENCES collections(id) ON DELETE SET NULL,
          kind TEXT NOT NULL,
          name TEXT NOT NULL,
          mime TEXT NOT NULL,
          storage_key TEXT,
          thumb_key TEXT,
          demo_path TEXT,
          demo_poster TEXT,
          poster TEXT,
          width INTEGER NOT NULL DEFAULT 0,
          height INTEGER NOT NULL DEFAULT 0,
          duration REAL,
          bytes INTEGER NOT NULL DEFAULT 0,
          favorite INTEGER NOT NULL DEFAULT 0,
          exif TEXT,
          credit TEXT,
          demo INTEGER NOT NULL DEFAULT 0,
          demo_key TEXT,
          processing INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL
        );
      `);
                     db.run(`
        INSERT INTO media_new (
          id, user_id, collection_id, kind, name, mime, storage_key, thumb_key, demo_path,
          demo_poster, poster, width, height, duration, bytes, favorite, exif, credit, demo,
          demo_key, processing, created_at
        )
        SELECT
          id, user_id,
          CASE
            WHEN collection_id IS NULL OR collection_id = '' THEN NULL
            WHEN EXISTS (SELECT 1 FROM collections c WHERE c.id = media.collection_id)
              THEN collection_id
            ELSE NULL
          END,
          kind, name, mime, storage_key, thumb_key, demo_path, demo_poster, poster, width,
          height, duration, bytes, favorite, exif, credit, demo, demo_key, processing, created_at
        FROM media;
      `);
                     db.run("DROP TABLE media");
                     db.run("ALTER TABLE media_new RENAME TO media");
                     db.run("CREATE INDEX IF NOT EXISTS idx_media_user ON media(user_id)");
                     db.run("CREATE INDEX IF NOT EXISTS idx_media_collection ON media(collection_id)");
                     db.run(
                            "CREATE UNIQUE INDEX IF NOT EXISTS idx_media_demo_key ON media(user_id, demo_key) WHERE demo_key IS NOT NULL",
                     );
              })();
       } finally {
              db.run("PRAGMA foreign_keys = ON;");
       }
}

if (config.storage.driver === "s3" && !config.storage.bucket) {
       console.warn("[mivo] STORAGE_DRIVER=s3 but S3_BUCKET is empty.");
}

// Movie details: a description, custom poster and backdrop art, and a place in a series.
const detailColumns = db.query<{ name: string }, []>("PRAGMA table_info(media)").all();
for (const [column, type] of [
       ["description", "TEXT"],
       ["cover_key", "TEXT"],
       ["backdrop_key", "TEXT"],
       ["series_id", "TEXT"],
       ["season", "INTEGER"],
       ["episode", "INTEGER"],
] as const) {
       if (!detailColumns.some((entry) => entry.name === column)) db.run(`ALTER TABLE media ADD COLUMN ${column} ${type}`);
}

// A series groups videos into seasons and episodes, with its own description and art.
db.run(`
  CREATE TABLE IF NOT EXISTS series (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    cover_key TEXT,
    backdrop_key TEXT,
    created_at INTEGER NOT NULL
  )
`);
db.run("CREATE INDEX IF NOT EXISTS idx_series_user ON series(user_id)");

export interface UserRow {
       id: string;
       email: string;
       name: string;
       password_hash: string;
       avatar: string | null;
       created_at: number;
}

export interface SessionRow {
       id: string;
       user_id: string;
       token_hash: string;
       created_at: number;
       expires_at: number;
}

export interface CollectionRow {
       id: string;
       user_id: string;
       name: string;
       color: string;
       secure: number;
       passcode_hash: string | null;
       system: number;
       slug: string | null;
       created_at: number;
}

export interface MediaRow {
       id: string;
       user_id: string;
       collection_id: string | null;
       kind: string;
       name: string;
       mime: string;
       storage_key: string | null;
       thumb_key: string | null;
       demo_path: string | null;
       demo_poster: string | null;
       poster: string | null;
       width: number;
       height: number;
       duration: number | null;
       bytes: number;
       favorite: number;
       exif: string | null;
       credit: string | null;
       demo: number;
       demo_key: string | null;
       processing: number;
       description: string | null;
       cover_key: string | null;
       backdrop_key: string | null;
       series_id: string | null;
       season: number | null;
       episode: number | null;
       created_at: number;
}

export interface SeriesRow {
       id: string;
       user_id: string;
       title: string;
       description: string | null;
       cover_key: string | null;
       backdrop_key: string | null;
       created_at: number;
}

export interface TrackRow {
       id: string;
       user_id: string;
       title: string;
       artist: string;
       album: string;
       mime: string;
       storage_key: string | null;
       demo_path: string | null;
       duration: number;
       bytes: number;
       color: string;
       demo: number;
       demo_key: string | null;
       created_at: number;
}

export function publicUser(row: UserRow) {
       return {
              id: row.id,
              email: row.email,
              name: row.name,
              avatar: row.avatar,
              createdAt: row.created_at,
       };
}
