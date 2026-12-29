import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { db, type SessionRow, type UserRow } from "./db";
import { config, SESSION_REFRESH_AFTER_MS, SESSION_TTL_MS } from "./config";

export interface AuthContext {
  session: SessionRow;
  user: UserRow;
}

interface JwtPayload {
  sub: string;
  sid: string;
  iat: number;
  exp: number;
}

interface SessionUserRow extends SessionRow {
  email: string;
  name: string;
  password_hash: string;
  user_created_at: number;
}

const refreshedTokens = new WeakMap<Request, string>();

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export async function hashPassword(password: string): Promise<string> {
  return Bun.password.hash(password, { algorithm: "argon2id" });
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  try {
    return await Bun.password.verify(password, hash);
  } catch {
    return false;
  }
}

function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function encodeBase64Url(value: string | Buffer): string {
  return Buffer.from(value).toString("base64url");
}

function signToken(userId: string, sessionId: string, now = Date.now()): string {
  const iat = Math.floor(now / 1000);
  const exp = Math.floor((now + SESSION_TTL_MS) / 1000);
  const header = encodeBase64Url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = encodeBase64Url(JSON.stringify({ sub: userId, sid: sessionId, iat, exp }));
  const body = `${header}.${payload}`;
  const signature = createHmac("sha256", config.secret).update(body).digest("base64url");
  return `${body}.${signature}`;
}

function verifyToken(token: string): JwtPayload | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;

  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  if (!encodedHeader || !encodedPayload || !encodedSignature) return null;

  try {
    const header = JSON.parse(Buffer.from(encodedHeader, "base64url").toString("utf8")) as {
      alg?: string;
    };
    if (header.alg !== "HS256") return null;

    const expected = createHmac("sha256", config.secret)
      .update(`${encodedHeader}.${encodedPayload}`)
      .digest();
    const actual = Buffer.from(encodedSignature, "base64url");
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;

    const payload = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8"),
    ) as JwtPayload;
    if (typeof payload.sub !== "string" || typeof payload.sid !== "string") return null;
    if (!Number.isFinite(payload.exp) || payload.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function refreshSession(session: SessionRow, now: number): { token: string; session: SessionRow } {
  const token = signToken(session.user_id, session.id, now);
  const expiresAt = now + SESSION_TTL_MS;
  db.query("UPDATE sessions SET token_hash = ?, expires_at = ? WHERE id = ?").run(
    tokenHash(token),
    expiresAt,
    session.id,
  );
  return {
    token,
    session: {
      ...session,
      token_hash: tokenHash(token),
      expires_at: expiresAt,
    },
  };
}

function toContext(row: SessionUserRow): { session: SessionRow; user: UserRow } {
  return {
    session: {
      id: row.id,
      user_id: row.user_id,
      token_hash: row.token_hash,
      created_at: row.created_at,
      expires_at: row.expires_at,
    },
    user: {
      id: row.user_id,
      email: row.email,
      name: row.name,
      password_hash: row.password_hash,
      avatar: null,
      created_at: row.user_created_at,
    },
  };
}

export function createSession(userId: string): { token: string; session: SessionRow } {
  const now = Date.now();
  const sessionId = randomUUID();
  const token = signToken(userId, sessionId, now);
  const session: SessionRow = {
    id: sessionId,
    user_id: userId,
    token_hash: tokenHash(token),
    created_at: now,
    expires_at: now + SESSION_TTL_MS,
  };
  db.query(
    "INSERT INTO sessions (id, user_id, token_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?)",
  ).run(
    session.id,
    session.user_id,
    session.token_hash,
    session.created_at,
    session.expires_at,
  );
  return { token, session };
}

export function deleteSession(sessionId: string): void {
  db.query("DELETE FROM sessions WHERE id = ?").run(sessionId);
}

export function authenticate(request: Request): AuthContext | null {
  const header = request.headers.get("authorization") ?? "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;

  const token = match[1];
  const now = Date.now();
  const payload = verifyToken(token);

  if (payload) {
    const row = db
      .query<SessionUserRow, [string, string]>(
        `SELECT s.id, s.user_id, s.token_hash, s.created_at, s.expires_at,
                u.email, u.name, u.password_hash, u.created_at AS user_created_at
         FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.id = ? AND s.user_id = ?`,
      )
      .get(payload.sid, payload.sub);
    if (!row || row.expires_at <= now) return null;

    let context = toContext(row);
    if (context.session.expires_at - now < SESSION_TTL_MS - SESSION_REFRESH_AFTER_MS) {
      const refreshed = refreshSession(context.session, now);
      refreshedTokens.set(request, refreshed.token);
      context = { ...context, session: refreshed.session };
    }
    return context;
  }

  // Upgrade legacy opaque session tokens on their next use.
  const row = db
    .query<SessionUserRow, [string, number]>(
      `SELECT s.id, s.user_id, s.token_hash, s.created_at, s.expires_at,
              u.email, u.name, u.password_hash, u.created_at AS user_created_at
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`,
    )
    .get(tokenHash(token), now);
  if (!row) return null;

  const refreshed = refreshSession(toContext(row).session, now);
  refreshedTokens.set(request, refreshed.token);
  return { ...toContext(row), session: refreshed.session };
}

export function takeRefreshedToken(request: Request): string | undefined {
  const token = refreshedTokens.get(request);
  if (token) refreshedTokens.delete(request);
  return token;
}

export function purgeExpiredSessions(): void {
  db.query("DELETE FROM sessions WHERE expires_at <= ?").run(Date.now());
}

export function createUser(email: string, name: string, passwordHash: string): UserRow {
  const user: UserRow = {
    id: randomUUID(),
    email,
    name,
    password_hash: passwordHash,
    avatar: null,
    created_at: Date.now(),
  };
  db.query(
    "INSERT INTO users (id, email, name, password_hash, avatar, created_at) VALUES (?, ?, ?, ?, NULL, ?)",
  ).run(user.id, user.email, user.name, user.password_hash, user.created_at);
  return user;
}

export function findUserByEmail(email: string): UserRow | null {
  return (
    db
      .query<UserRow, [string]>("SELECT * FROM users WHERE email = ?")
      .get(email) ?? null
  );
}

export function findUserById(id: string): UserRow | null {
  return (
    db
      .query<UserRow, [string]>("SELECT * FROM users WHERE id = ?")
      .get(id) ?? null
  );
}
