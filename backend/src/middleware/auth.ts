import type { RequestHandler } from 'express';
import { AppError } from '../lib/errors.js';

export type Role = 'customer' | 'provider' | 'admin';

/** The signed-in user, loaded from the users table (the role never comes from the token). */
export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  status: 'active' | 'suspended';
}

/** What the middleware needs. The real versions use Supabase Auth and the database (T-2.1). */
export interface AuthDeps {
  /** Returns the user id for a valid access token, or null. */
  verifyToken(token: string): Promise<string | null>;
  /** Loads the user's row, or null if there is none. */
  loadUser(id: string): Promise<AuthUser | null>;
}

declare global {
  // Express only allows adding fields to Request through this namespace.
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

/** Requires a valid Bearer token. Sets req.user. Suspended users are stopped here. */
export function requireAuth(deps: AuthDeps): RequestHandler {
  return async (req, _res, next) => {
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) throw new AppError('UNAUTHENTICATED', 'Please sign in.');

    const userId = await deps.verifyToken(token);
    if (!userId) throw new AppError('UNAUTHENTICATED', 'Please sign in.');

    const user = await deps.loadUser(userId);
    if (!user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
    if (user.status === 'suspended') {
      throw new AppError('ACCOUNT_SUSPENDED', 'This account is suspended.');
    }
    req.user = user;
    next();
  };
}

/** Role check. Services still check ownership; this is the first gate. */
export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
    if (!roles.includes(req.user.role)) {
      throw new AppError('FORBIDDEN', 'You are not allowed to do that.');
    }
    next();
  };
}
