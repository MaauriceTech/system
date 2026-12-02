import type { RequestHandler } from 'express';
import type pg from 'pg';
import { AppError } from '../lib/errors.js';
import {
  attachProof,
  createErrand,
  getErrand,
  listMyErrands,
  updateErrandStatus,
  type ProofStorageAdapter,
} from '../services/errandService.js';
import { listMessages, sendMessage } from '../services/messageService.js';

export interface ErrandHandlers {
  createErrand: RequestHandler;
  listMyErrands: RequestHandler;
  getErrand: RequestHandler;
  updateErrandStatus: RequestHandler;
  attachProof: RequestHandler;
  listMessages: RequestHandler;
  sendMessage: RequestHandler;
}

export function createErrandController(
  pool: pg.Pool,
  storage: ProofStorageAdapter,
): ErrandHandlers {
  return {
    createErrand: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const errand = await createErrand(pool, req.user, req.body, storage);
      res.status(201).json(errand);
    },
    listMyErrands: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const errands = await listMyErrands(pool, req.user, req.query, storage);
      res.status(200).json(errands);
    },
    getErrand: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const id = String(req.params.id ?? '');
      const errand = await getErrand(pool, req.user, id, storage);
      res.status(200).json(errand);
    },
    updateErrandStatus: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const id = String(req.params.id ?? '');
      const errand = await updateErrandStatus(pool, req.user, id, req.body, storage);
      res.status(200).json(errand);
    },
    attachProof: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const id = String(req.params.id ?? '');
      const file = req.file
        ? {
            buffer: req.file.buffer,
            mimetype: req.file.mimetype,
            size: req.file.size,
          }
        : undefined;
      const errand = await attachProof(pool, req.user, id, file, storage);
      res.status(200).json(errand);
    },
    listMessages: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const id = String(req.params.id ?? '');
      const messages = await listMessages(pool, req.user, id, req.query);
      res.status(200).json(messages);
    },
    sendMessage: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const id = String(req.params.id ?? '');
      const message = await sendMessage(pool, req.user, id, req.body);
      res.status(201).json(message);
    },
  };
}
