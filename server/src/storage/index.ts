import { config, paths } from "../config";
import { LocalStorageAdapter } from "./local";
import { S3StorageAdapter } from "./s3";
import type { StorageAdapter } from "./types";

export const storage: StorageAdapter =
  config.storage.driver === "s3"
    ? new S3StorageAdapter({
        bucket: config.storage.bucket,
        region: config.storage.region,
        endpoint: config.storage.endpoint,
        accessKeyId: config.storage.accessKeyId,
        secretAccessKey: config.storage.secretAccessKey,
      })
    : new LocalStorageAdapter(paths.storage);

export type { StorageAdapter, StorageRead, StorageRange } from "./types";
