import { Router } from 'express';
import { z } from 'zod';
import { createCaseSchema, updateCaseSchema } from '@scamcase/shared';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { getParam, validateBody, validateParams } from '../middleware/validate';
import { caseService } from '../services/caseService';

const uuidParamSchema = z.object({
  id: z.string().uuid(),
});

export const caseRouter = Router();

caseRouter.use(requireAuth);

caseRouter.get(
  '/',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const includeArchived = req.query.includeArchived === 'true';
    const cases = await caseService.listCases(req.authUser!.id, includeArchived);
    res.status(200).json({ cases });
  })
);

caseRouter.post(
  '/',
  validateBody(createCaseSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const created = await caseService.createCase(req.authUser!.id, req.body);
    res.status(201).json({ case: created });
  })
);

caseRouter.get(
  '/:id',
  validateParams(uuidParamSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const detail = await caseService.getCaseDetail(getParam(req, 'id'), req.authUser!.id);
    res.status(200).json({ case: detail });
  })
);

caseRouter.patch(
  '/:id',
  validateParams(uuidParamSchema),
  validateBody(updateCaseSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const updated = await caseService.updateCase(
      getParam(req, 'id'),
      req.authUser!.id,
      req.body
    );
    res.status(200).json({ case: updated });
  })
);

caseRouter.delete(
  '/:id',
  validateParams(uuidParamSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await caseService.deleteCase(getParam(req, 'id'), req.authUser!.id);
    res.status(204).send();
  })
);
