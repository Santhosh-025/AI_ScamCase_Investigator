import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth';
import { asyncHandler, ServiceUnavailableError } from '../middleware/errorHandler';
import { analysisLimiter } from '../middleware/rateLimit';
import { getParam, validateBody, validateParams } from '../middleware/validate';
import { evidenceRepository } from '../repositories/evidenceRepository';
import { llmClient } from '../services/ai/llmClient';
import { runCaseInvestigationPipeline } from '../services/ai/pipeline';
import { caseService } from '../services/caseService';
import { exportCaseAsMarkdown, exportCaseAsPdfBuffer } from '../services/exportService';
import { runFullUrlCheck } from '../services/tools/urlSafetyChecker';

const caseParamSchema = z.object({
  id: z.string().uuid(),
});

const urlCheckBodySchema = z.object({
  url: z.string().min(3).max(2048).trim(),
  claimedBrands: z.array(z.string()).optional().default([]),
});

const vectorSearchBodySchema = z.object({
  query: z.string().min(2).max(2000).trim(),
  limit: z.number().int().min(1).max(15).optional().default(5),
});

export const investigationRouter = Router();

investigationRouter.use(requireAuth);

investigationRouter.post(
  '/:id/investigate',
  analysisLimiter,
  validateParams(caseParamSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const updatedCase = await runCaseInvestigationPipeline(
      getParam(req, 'id'),
      req.authUser!.id
    );
    res.status(200).json({ case: updatedCase });
  })
);

investigationRouter.post(
  '/:id/url-check',
  validateParams(caseParamSchema),
  validateBody(urlCheckBodySchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await caseService.getCaseDetail(getParam(req, 'id'), req.authUser!.id);
    const result = await runFullUrlCheck(req.body.url, req.body.claimedBrands);
    res.status(200).json(result);
  })
);

investigationRouter.post(
  '/:id/evidence/search',
  validateParams(caseParamSchema),
  validateBody(vectorSearchBodySchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const caseId = getParam(req, 'id');
    await caseService.getCaseDetail(caseId, req.authUser!.id);
    if (!llmClient.isConfigured()) {
      throw new ServiceUnavailableError(
        'Vector search requires an AI embedding API key configured.'
      );
    }
    const queryEmbedding = await llmClient.embedText(req.body.query);
    const matches = await evidenceRepository.searchSimilarByEmbedding(
      caseId,
      queryEmbedding,
      req.body.limit
    );
    res.status(200).json({ matches });
  })
);

investigationRouter.get(
  '/:id/export',
  validateParams(caseParamSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const format = String(req.query.format ?? 'json').toLowerCase();
    const detail = await caseService.getCaseDetail(getParam(req, 'id'), req.authUser!.id);
    const safeSlug = detail.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'scam-case';

    if (format === 'pdf') {
      const pdfBuffer = await exportCaseAsPdfBuffer(detail);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${safeSlug}-report.pdf"`
      );
      res.status(200).send(pdfBuffer);
      return;
    }

    if (format === 'markdown' || format === 'md') {
      const md = exportCaseAsMarkdown(detail);
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${safeSlug}-report.md"`
      );
      res.status(200).send(md);
      return;
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${safeSlug}-report.json"`
    );
    res.status(200).send(JSON.stringify(detail, null, 2));
  })
);
