import { Router } from 'express';
import { z } from 'zod';
import { EVIDENCE_TYPES, createTextEvidenceSchema } from '@scamcase/shared';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth';
import { asyncHandler, BadRequestError } from '../middleware/errorHandler';
import { uploadLimiter } from '../middleware/rateLimit';
import { uploadMiddleware } from '../middleware/upload';
import { getParam, validateBody, validateParams } from '../middleware/validate';
import { evidenceService } from '../services/evidenceService';

const caseParamSchema = z.object({
  id: z.string().uuid(),
});

const evidenceParamSchema = z.object({
  id: z.string().uuid(),
  evidenceId: z.string().uuid(),
});

const fileMetaSchema = z.object({
  type: z.enum(EVIDENCE_TYPES).optional(),
  eventTimestamp: z.string().datetime({ offset: true }).optional().nullable(),
  captionText: z.string().max(4000).optional(),
});

export const evidenceRouter = Router();

evidenceRouter.use(requireAuth);

evidenceRouter.post(
  '/:id/evidence',
  validateParams(caseParamSchema),
  validateBody(createTextEvidenceSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const result = await evidenceService.addTextEvidence(
      getParam(req, 'id'),
      req.authUser!.id,
      req.body
    );
    res.status(201).json(result);
  })
);

evidenceRouter.post(
  '/:id/evidence/upload',
  uploadLimiter,
  validateParams(caseParamSchema),
  uploadMiddleware.single('file'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    if (!req.file) {
      throw new BadRequestError('A file is required under form field "file".');
    }

    const meta = fileMetaSchema.parse({
      type: req.body?.type || undefined,
      eventTimestamp: req.body?.eventTimestamp || undefined,
      captionText: req.body?.captionText || undefined,
    });

    const result = await evidenceService.addFileEvidence(
      getParam(req, 'id'),
      req.authUser!.id,
      {
        ...meta,
        file: req.file,
      }
    );
    res.status(201).json(result);
  })
);

evidenceRouter.delete(
  '/:id/evidence/:evidenceId',
  validateParams(evidenceParamSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await evidenceService.deleteEvidence(
      getParam(req, 'id'),
      getParam(req, 'evidenceId'),
      req.authUser!.id
    );
    res.status(204).send();
  })
);
