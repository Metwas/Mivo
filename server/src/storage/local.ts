import { mkdir, unlink, stat } from "node:fs/promises";
import path from "node:path";
import type { StorageAdapter, StorageRange, StorageRead } from "./types";

function safeKey(key: string): string {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9/_.-]*$/.test(key) || key.includes("..")) {
    throw new Error("Invalid storage key");
  }
  return key;
}

export class LocalStorageAdapter implements StorageAdapter {
  constructor(private readonly root: string) {}

  private location(key: string): string {
    return path.join(this.root, safeKey(key));
  }

  async put(key: string, data: Blob | Uint8Array, _contentType: string): Promise<void> {
    const location = this.location(key);
    await mkdir(path.dirname(location), { recursive: true });
    await Bun.write(location, data);
  }

  async get(key: string, range?: StorageRange): Promise<StorageRead | null> {
    const location = this.location(key);
    let info;
    try {
      info = await stat(location);
    } catch {
      return null;
    }
    if (!info.isFile()) return null;

    const file = Bun.file(location);
    if (range) {
      const blob = file.slice(range.start, range.end + 1);
      return { stream: blob.stream(), size: info.size };
    }
    return { stream: file.stream(), size: info.size };
  }

  async delete(key: string): Promise<void> {
    try {
      await unlink(this.location(key));
    } catch {
      // Already gone.
    }
  }
}
