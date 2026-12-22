import type { NextFunction, Request, Response } from 'express';
import { authService } from '../services/authService';
import { UnauthorizedError } from './errorHandler';

export interface AuthenticatedRequest extends Request {
  authUser?: {
    id: string;
    email: string;
    name: string;
  };
}

export const AUTH_COOKIE_NAME = 'scamcase_token';

export function extractTokenFromRequest(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const cookieToken = (req.cookies as Record<string, string | undefined> | undefined)?.[
    AUTH_COOKIE_NAME
  ];
  return cookieToken ?? null;
}

export function requireAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): void {
  const token = extractTokenFromRequest(req);
  if (!token) {
    next(new UnauthorizedError('Missing authentication token'));
    return;
  }

  try {
    const payload = authService.verifyToken(token);
    req.authUser = {
      id: payload.sub,
      email: payload.email,
      name: payload.name,
    };
    next();
  } catch {
    next(new UnauthorizedError('Invalid or expired authentication token'));
  }
}
