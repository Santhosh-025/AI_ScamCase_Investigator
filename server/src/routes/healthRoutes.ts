import { Router } from 'express';
import { env } from '../config/env';
import { checkDatabaseHealth } from '../db/pool';
import { asyncHandler } from '../middleware/errorHandler';
import { llmClient } from '../services/ai/llmClient';

export const healthRouter = Router();

healthRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const dbOk = await checkDatabaseHealth().catch(() => false);
    res.status(dbOk ? 200 : 503).json({
      ok: dbOk,
      database: dbOk,
      aiConfigured: llmClient.isConfigured(),
      aiProvider: env.AI_PROVIDER,
      timestamp: new Date().toISOString(),
    });
  })
);
