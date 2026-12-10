import type { RequestHandler } from 'express';
import type pg from 'pg';
import { AppError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';
import {
  getCommission,
  listCommissionPayments,
  payCommission,
  payCommissionById,
  processDarajaCallback,
  simulateStkResult,
} from '../services/commissionService.js';
import type { DarajaService } from '../services/darajaService.js';

export interface CommissionHandlers {
  getCommission: RequestHandler;
  payCommission: RequestHandler;
  payCommissionById: RequestHandler;
  darajaCallback: RequestHandler;
  simulateStk: RequestHandler;
  listCommissionPayments: RequestHandler;
}

export function createCommissionController(
  pool: pg.Pool,
  darajaService: DarajaService,
  darajaCallbackToken: string,
): CommissionHandlers {
  return {
    getCommission: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const summary = await getCommission(pool, req.user);
      res.status(200).json({ ...summary, simulation: darajaService.simulation });
    },
    payCommissionById: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const providerUserId = String(req.params.id ?? '');
      const result = await payCommissionById(pool, req.user, providerUserId, darajaService);
      res.status(201).json({ ...result, simulation: darajaService.simulation });
    },
    payCommission: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const result = await payCommission(pool, req.user, req.body, darajaService);
      res.status(202).json({ ...result, simulation: darajaService.simulation });
    },
    simulateStk: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const paymentId = String(req.params.id ?? '');
      const result = await simulateStkResult(pool, req.user, paymentId, req.body, darajaService);
      res.status(200).json(result);
    },
    darajaCallback: async (req, res) => {
      const token = req.params.token ? String(req.params.token) : undefined;
      if (token && darajaCallbackToken && token !== darajaCallbackToken) {
        throw new AppError('NOT_FOUND', 'Not found.');
      }
      try {
        const result = await processDarajaCallback(pool, req.body, darajaService);
        res.status(200).json(result);
      } catch (err) {
        logger.error({ err }, 'Daraja callback processing error');
        // Always respond 200 to prevent Safaricom retry storms
        res.status(200).json({ ResultCode: 0, ResultDesc: 'Accepted' });
      }
    },
    listCommissionPayments: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const result = await listCommissionPayments(pool, req.user, req.query);
      res.status(200).json(result);
    },
  };
}
