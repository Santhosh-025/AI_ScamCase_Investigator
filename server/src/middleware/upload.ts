import multer from 'multer';
import { env } from '../config/env';
import { BadRequestError } from './errorHandler';

export const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
  'text/plain',
]);

export const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.MAX_UPLOAD_SIZE_MB * 1024 * 1024,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(
        new BadRequestError(
          `Unsupported file type "${file.mimetype}". Allowed: PNG, JPG, WebP, PDF, TXT.`
        )
      );
      return;
    }
    cb(null, true);
  },
});

/**
 * Validates file magic bytes against declared MIME type to prevent spoofed extensions.
 */
export function verifyFileMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length === 0) return false;

  switch (mimeType) {
    case 'image/png':
      return (
        buffer.length >= 8 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47
      );
    case 'image/jpeg':
      return (
        buffer.length >= 3 &&
        buffer[0] === 0xff &&
        buffer[1] === 0xd8 &&
        buffer[2] === 0xff
      );
    case 'image/webp':
      return (
        buffer.length >= 12 &&
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    case 'application/pdf':
      return buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === '%PDF';
    case 'text/plain': {
      // Reject binary NUL bytes in plain text files
      const sample = buffer.subarray(0, Math.min(buffer.length, 4096));
      return !sample.includes(0x00);
    }
    default:
      return false;
  }
}
