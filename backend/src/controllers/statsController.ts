import type { RequestHandler } from 'express';
import type pg from 'pg';
import { AppError } from '../lib/errors.js';
import { listAllErrands, type ProofStorageAdapter } from '../services/errandService.js';
import { getAdminStats, getProviderStats } from '../services/statsService.js';

export interface StatsHandlers {
  getProviderStats: RequestHandler;
  getAdminStats: RequestHandler;
  listAllErrands: RequestHandler;
}

export function createStatsController(pool: pg.Pool, storage?: ProofStorageAdapter): StatsHandlers {
  return {
    getProviderStats: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const stats = await getProviderStats(pool, req.user, req.query);
      res.status(200).json(stats);
    },
    getAdminStats: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const stats = await getAdminStats(pool, req.user, req.query);
      res.status(200).json(stats);
    },
    listAllErrands: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const errands = await listAllErrands(pool, req.user, req.query, storage);
      res.status(200).json(errands);
    },
  };
}
