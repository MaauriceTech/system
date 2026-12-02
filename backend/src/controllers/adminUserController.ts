import type { RequestHandler } from 'express';
import type pg from 'pg';
import { AppError } from '../lib/errors.js';
import { listUsers, setUserStatus } from '../services/adminUserService.js';

export interface AdminUserHandlers {
  listUsers: RequestHandler;
  setUserStatus: RequestHandler;
}

export function createAdminUserController(pool: pg.Pool): AdminUserHandlers {
  return {
    listUsers: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const users = await listUsers(pool, req.user, req.query);
      res.status(200).json(users);
    },
    setUserStatus: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const userId = String(req.params.id ?? '');
      const updated = await setUserStatus(pool, req.user, userId, req.body);
      res.status(200).json(updated);
    },
  };
}
