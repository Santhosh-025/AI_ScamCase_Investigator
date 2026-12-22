import path from 'node:path';
import express, { Router } from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { z } from 'zod';
import { env } from './config/env';
import { requireAuth, type AuthenticatedRequest } from './middleware/auth';
import { asyncHandler, errorHandler, NotFoundError } from './middleware/errorHandler';
import { apiLimiter } from './middleware/rateLimit';
import { getParam, validateParams } from './middleware/validate';
import { caseRepository } from './repositories/caseRepository';
import { storageService } from './services/storageService';
import { authRouter } from './routes/authRoutes';
import { caseRouter } from './routes/caseRoutes';
import { evidenceRouter } from './routes/evidenceRoutes';
import { healthRouter } from './routes/healthRoutes';
import { investigationRouter } from './routes/investigationRoutes';

const uploadParamSchema = z.object({
  caseId: z.string().uuid(),
  fileName: z.string().min(1).max(160),
});

export function createApp(): express.Express {
  const app = express();

  app.set('trust proxy', 1);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  const allowedOrigins = env.CORS_ORIGIN.split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error(`CORS origin not allowed: ${origin}`));
      },
      credentials: true,
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use('/api', apiLimiter);

  const api = Router();
  api.use('/health', healthRouter);
  api.use('/auth', authRouter);
  api.use('/cases', caseRouter);
  api.use('/cases', evidenceRouter);
  api.use('/cases', investigationRouter);

  // Authenticated file serving for uploaded evidence attachments
  api.get(
    '/uploads/:caseId/:fileName',
    requireAuth,
    validateParams(uploadParamSchema),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const caseId = getParam(req, 'caseId');
      const fileName = getParam(req, 'fileName');
      const ownerCase = await caseRepository.findByIdAndUser(
        caseId,
        req.authUser!.id
      );
      if (!ownerCase) {
        throw new NotFoundError('Case or file not found.');
      }

      const safeFile = path.basename(fileName);
      const buffer = await storageService
        .read(`${caseId}/${safeFile}`)
        .catch(() => null);

      if (!buffer) {
        throw new NotFoundError('Uploaded file not found.');
      }

      const ext = path.extname(safeFile).toLowerCase();
      const mimeMap: Record<string, string> = {
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.webp': 'image/webp',
        '.pdf': 'application/pdf',
        '.txt': 'text/plain; charset=utf-8',
      };
      res.setHeader('Content-Type', mimeMap[ext] ?? 'application/octet-stream');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.status(200).send(buffer);
    })
  );

  app.use('/api', api);

  app.use((_req, res) => {
    res.status(404).json({
      error: {
        code: 'ROUTE_NOT_FOUND',
        message: 'Requested endpoint does not exist.',
      },
    });
  });

  app.use(errorHandler);
  return app;
}
