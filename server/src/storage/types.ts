export interface StorageRange {
  start: number;
  end: number;
}

export interface StorageRead {
  stream: ReadableStream<Uint8Array>;
  size: number;
}

export interface StorageAdapter {
  put(key: string, data: Blob | Uint8Array, contentType: string): Promise<void>;
  get(key: string, range?: StorageRange): Promise<StorageRead | null>;
  delete(key: string): Promise<void>;
}
