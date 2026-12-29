import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = process.env.MIVO_ROOT ?? process.cwd();
const dataDir = process.env.MIVO_DATA_DIR ?? path.join(root, "server", "data");

function resolveSecret(): string {
       const fromEnv = process.env.MIVO_SECRET ?? process.env.AUTH_SECRET;
       if (fromEnv) return fromEnv;

       mkdirSync(dataDir, { recursive: true });
       const secretFile = path.join(dataDir, "secret");
       if (existsSync(secretFile)) return readFileSync(secretFile, "utf8").trim();
       const generated = randomBytes(32).toString("hex");
       writeFileSync(secretFile, generated, { mode: 0o600 });
       return generated;
}

export const config = {
       root,
       port: Number(process.env.MIVO_PORT ?? process.env.PORT ?? 8787),
       hostname: process.env.MIVO_HOST ?? "127.0.0.1",
       dataDir,
       distDir: process.env.MIVO_DIST_DIR ?? path.join(root, "app", "dist"),
       secret: resolveSecret(),
       isDevelopment: process.env.NODE_ENV !== "production",
       seedDemo: process.env.SEED_DEMO !== "false",
       demoEmail: (process.env.DEMO_EMAIL ?? "demo@mivo.local").toLowerCase(),
       demoPassword: process.env.DEMO_PASSWORD ?? "demo1234",
       demoName: process.env.DEMO_NAME ?? "Demo User",
       storage: {
              driver: (process.env.STORAGE_DRIVER ?? "local").toLowerCase(),
              bucket: process.env.S3_BUCKET ?? "",
              region: process.env.S3_REGION ?? "auto",
              endpoint: process.env.S3_ENDPOINT ?? "",
              accessKeyId: process.env.S3_ACCESS_KEY_ID ?? "",
              secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "",
       },
       webOrigins: (process.env.WEB_ORIGINS ?? "")
              .split(",")
              .map((origin) => origin.trim())
              .filter(Boolean),
};

export const paths = {
       database: path.join(config.dataDir, "mivo.sqlite"),
       storage: path.join(config.dataDir, "storage"),
};

export const SESSION_TTL_MS = 86_400_000;
export const SESSION_REFRESH_AFTER_MS = 60 * 60_000;
export const MEDIA_TOKEN_TTL = 1000 * 60 * 60 * 24;
