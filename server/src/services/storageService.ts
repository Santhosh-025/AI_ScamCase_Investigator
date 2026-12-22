import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { GetObjectCommand, PutObjectCommand, DeleteObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { env } from '../config/env';

export interface StoredFile {
  storageKey: string;
  fileUrl: string;
}

export interface StorageProvider {
  save(params: {
    caseId: string;
    originalName: string;
    mimeType: string;
    buffer: Buffer;
  }): Promise<StoredFile>;
  read(fileUrlOrKey: string): Promise<Buffer>;
  remove(fileUrlOrKey: string): Promise<void>;
}

function sanitizeFilename(name: string): string {
  const base = path.basename(name).replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.slice(0, 80) || 'evidence_file';
}

class LocalDiskStorage implements StorageProvider {
  private readonly rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = path.resolve(rootDir);
  }

  async save(params: {
    caseId: string;
    originalName: string;
    mimeType: string;
    buffer: Buffer;
  }): Promise<StoredFile> {
    const safeName = sanitizeFilename(params.originalName);
    const uniquePrefix = crypto.randomUUID().slice(0, 12);
    const relativeKey = path.posix.join(params.caseId, `${uniquePrefix}-${safeName}`);
    const fullPath = path.resolve(this.rootDir, relativeKey);

    if (!fullPath.startsWith(this.rootDir)) {
      throw new Error('Invalid storage path traversal attempt');
    }

    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, params.buffer);

    return {
      storageKey: relativeKey,
      fileUrl: `/api/uploads/${relativeKey}`,
    };
  }

  async read(fileUrlOrKey: string): Promise<Buffer> {
    const key = fileUrlOrKey.replace(/^\/api\/uploads\//, '');
    const fullPath = path.resolve(this.rootDir, key);
    if (!fullPath.startsWith(this.rootDir)) {
      throw new Error('Invalid storage path');
    }
    return fs.readFile(fullPath);
  }

  async remove(fileUrlOrKey: string): Promise<void> {
    const key = fileUrlOrKey.replace(/^\/api\/uploads\//, '');
    const fullPath = path.resolve(this.rootDir, key);
    if (!fullPath.startsWith(this.rootDir)) {
      return;
    }
    await fs.unlink(fullPath).catch(() => undefined);
  }
}

class S3Storage implements StorageProvider {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor() {
    if (!env.S3_BUCKET) {
      throw new Error('S3_BUCKET must be configured when STORAGE_DRIVER=s3');
    }
    this.bucket = env.S3_BUCKET;
    this.client = new S3Client({
      region: env.S3_REGION,
      endpoint: env.S3_ENDPOINT || undefined,
      forcePathStyle: Boolean(env.S3_ENDPOINT),
      credentials:
        env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
          ? {
              accessKeyId: env.S3_ACCESS_KEY_ID,
              secretAccessKey: env.S3_SECRET_ACCESS_KEY,
            }
          : undefined,
    });
  }

  async save(params: {
    caseId: string;
    originalName: string;
    mimeType: string;
    buffer: Buffer;
  }): Promise<StoredFile> {
    const safeName = sanitizeFilename(params.originalName);
    const key = `cases/${params.caseId}/${crypto.randomUUID()}-${safeName}`;

    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: params.buffer,
        ContentType: params.mimeType,
      })
    );

    return {
      storageKey: key,
      fileUrl: `s3://${this.bucket}/${key}`,
    };
  }

  async read(fileUrlOrKey: string): Promise<Buffer> {
    const key = fileUrlOrKey.replace(`s3://${this.bucket}/`, '');
    const response = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
      })
    );
    const bytes = await response.Body?.transformToByteArray();
    if (!bytes) {
      throw new Error(`Empty S3 object for key ${key}`);
    }
    return Buffer.from(bytes);
  }

  async remove(fileUrlOrKey: string): Promise<void> {
    const key = fileUrlOrKey.replace(`s3://${this.bucket}/`, '');
    await this.client
      .send(
        new DeleteObjectCommand({
          Bucket: this.bucket,
          Key: key,
        })
      )
      .catch(() => undefined);
  }
}

export const storageService: StorageProvider =
  env.STORAGE_DRIVER === 's3'
    ? new S3Storage()
    : new LocalDiskStorage(env.LOCAL_UPLOAD_DIR);

export function getLocalUploadRoot(): string {
  return path.resolve(env.LOCAL_UPLOAD_DIR);
}
