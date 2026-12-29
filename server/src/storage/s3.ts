import type { StorageAdapter, StorageRange, StorageRead } from "./types";

interface S3Options {
  bucket: string;
  region: string;
  endpoint?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
}

/**
 * S3-compatible adapter. Bun's native S3 client speaks the standard S3 API,
 * so R2, MinIO, Wasabi, Backblaze B2, and AWS only need different env values.
 */
export class S3StorageAdapter implements StorageAdapter {
  private readonly client: any;
  private readonly bucket: string;

  constructor(options: S3Options) {
    if (!options.bucket) throw new Error("S3_BUCKET is required for the S3 storage adapter");
    this.bucket = options.bucket;
    const S3Client = (Bun as any).S3Client;
    this.client =
      S3Client && options.accessKeyId
        ? new S3Client({
            bucket: options.bucket,
            region: options.region,
            endpoint: options.endpoint || undefined,
            accessKeyId: options.accessKeyId,
            secretAccessKey: options.secretAccessKey,
          })
        : Bun.s3;
  }

  async put(key: string, data: Blob | Uint8Array, contentType: string): Promise<void> {
    await this.client.write(key, data, { type: contentType });
  }

  async get(key: string, range?: StorageRange): Promise<StorageRead | null> {
    const exists = await this.client.exists(key);
    if (!exists) return null;
    const size = Number(await this.client.size(key));
    const file = this.client.file(key);
    if (range) {
      return { stream: file.slice(range.start, range.end + 1).stream(), size };
    }
    return { stream: file.stream(), size };
  }

  async delete(key: string): Promise<void> {
    try {
      await this.client.delete(key);
    } catch {
      // Already gone.
    }
  }
}
