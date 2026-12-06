import type { RequestHandler } from 'express';
import type pg from 'pg';
import { AppError } from '../lib/errors.js';
import { adminCancelErrand } from '../services/conductService.js';
import {
  createSupportTicket,
  getSupportTicket,
  listSupportTickets,
  replySupportTicket,
  requestErrandHelp,
  updateSupportTicketStatus,
} from '../services/supportService.js';

export interface SupportHandlers {
  createTicket: RequestHandler;
  listTickets: RequestHandler;
  getTicket: RequestHandler;
  replyTicket: RequestHandler;
  updateStatus: RequestHandler;
  errandHelp: RequestHandler;
  adminCancelErrand: RequestHandler;
}

export function createSupportController(pool: pg.Pool): SupportHandlers {
  return {
    errandHelp: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const ticket = await requestErrandHelp(pool, req.user, String(req.params.id ?? ''), req.body);
      res.status(201).json(ticket);
    },
    adminCancelErrand: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const result = await adminCancelErrand(pool, req.user, String(req.params.id ?? ''), req.body);
      res.status(200).json(result);
    },
    createTicket: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const ticket = await createSupportTicket(pool, req.user, req.body);
      res.status(201).json(ticket);
    },
    listTickets: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const tickets = await listSupportTickets(pool, req.user, req.query);
      res.status(200).json(tickets);
    },
    getTicket: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const id = String(req.params.id ?? '');
      const ticket = await getSupportTicket(pool, req.user, id);
      res.status(200).json(ticket);
    },
    replyTicket: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const id = String(req.params.id ?? '');
      const ticket = await replySupportTicket(pool, req.user, id, req.body);
      res.status(201).json(ticket);
    },
    updateStatus: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const id = String(req.params.id ?? '');
      const ticket = await updateSupportTicketStatus(pool, req.user, id, req.body);
      res.status(200).json(ticket);
    },
  };
}
