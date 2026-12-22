import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { PublicUser } from '@scamcase/shared';
import { env } from '../config/env';
import { ConflictError, UnauthorizedError } from '../middleware/errorHandler';
import { userRepository } from '../repositories/userRepository';

export interface JwtClaims {
  sub: string;
  email: string;
  name: string;
}

export const authService = {
  async register(input: {
    email: string;
    password: string;
    name: string;
  }): Promise<{ user: PublicUser; token: string }> {
    const existing = await userRepository.findByEmail(input.email);
    if (existing) {
      throw new ConflictError('An account with this email already exists.');
    }

    const passwordHash = await bcrypt.hash(input.password, 12);
    const created = await userRepository.create({
      email: input.email,
      passwordHash,
      name: input.name,
    });

    const user: PublicUser = {
      id: created.id,
      email: created.email,
      name: created.name,
      createdAt: created.createdAt.toISOString(),
    };

    const token = this.signToken({
      sub: created.id,
      email: created.email,
      name: created.name,
    });

    return { user, token };
  },

  async login(input: {
    email: string;
    password: string;
  }): Promise<{ user: PublicUser; token: string }> {
    const found = await userRepository.findByEmail(input.email);
    if (!found) {
      throw new UnauthorizedError('Invalid email or password.');
    }

    const valid = await bcrypt.compare(input.password, found.passwordHash);
    if (!valid) {
      throw new UnauthorizedError('Invalid email or password.');
    }

    const user: PublicUser = {
      id: found.id,
      email: found.email,
      name: found.name,
      createdAt: found.createdAt.toISOString(),
    };

    const token = this.signToken({
      sub: found.id,
      email: found.email,
      name: found.name,
    });

    return { user, token };
  },

  async getCurrentUser(userId: string): Promise<PublicUser> {
    const found = await userRepository.findById(userId);
    if (!found) {
      throw new UnauthorizedError('User account no longer exists.');
    }

    return {
      id: found.id,
      email: found.email,
      name: found.name,
      createdAt: found.createdAt.toISOString(),
    };
  },

  signToken(claims: JwtClaims): string {
    return jwt.sign(claims, env.JWT_SECRET, {
      expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    });
  },

  verifyToken(token: string): JwtClaims {
    const decoded = jwt.verify(token, env.JWT_SECRET) as jwt.JwtPayload;
    if (!decoded.sub || typeof decoded.email !== 'string' || typeof decoded.name !== 'string') {
      throw new Error('Malformed JWT claims');
    }
    return {
      sub: decoded.sub,
      email: decoded.email,
      name: decoded.name,
    };
  },
};
