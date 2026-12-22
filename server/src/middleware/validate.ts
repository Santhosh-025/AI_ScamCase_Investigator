import type { NextFunction, Request, Response } from 'express';
import type { ZodSchema } from 'zod';
import { AppError } from './errorHandler';

export function validateBody<T>(schema: ZodSchema<T>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      next(
        new AppError(
          400,
          'VALIDATION_ERROR',
          'Invalid request payload',
          parsed.error.flatten().fieldErrors
        )
      );
      return;
    }
    req.body = parsed.data;
    next();
  };
}

export function getParam(req: Request, key: string): string {
  const val = req.params[key];
  return Array.isArray(val) ? (val[0] ?? '') : (val ?? '');
}

export function validateParams<T>(schema: ZodSchema<T>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.params);
    if (!parsed.success) {
      next(
        new AppError(
          400,
          'VALIDATION_ERROR',
          'Invalid route parameters',
          parsed.error.flatten().fieldErrors
        )
      );
      return;
    }
    req.params = parsed.data as unknown as Request['params'];
    next();
  };
}
