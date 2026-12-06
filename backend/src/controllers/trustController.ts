import type { RequestHandler } from 'express';
import type pg from 'pg';
import { AppError } from '../lib/errors.js';
import {
  listMyReports,
  listReports,
  listVerificationRequests,
  reportErrand,
  requestVerification,
  reviewReport,
  reviewVerification,
  recomputeEligibility,
  submitRating,
} from '../services/trustService.js';
import { clearStrikeReview, listStrikes, removeStrike } from '../services/strikeService.js';

export interface TrustHandlers {
  submitRating: RequestHandler;
  reportErrand: RequestHandler;
  listMyReports: RequestHandler;
  listReports: RequestHandler;
  reviewReport: RequestHandler;
  requestVerification: RequestHandler;
  listVerificationRequests: RequestHandler;
  reviewVerification: RequestHandler;
  myStrikes: RequestHandler;
  providerStrikes: RequestHandler;
  removeStrike: RequestHandler;
  clearStrikeReview: RequestHandler;
}

export function createTrustController(pool: pg.Pool): TrustHandlers {
  return {
    clearStrikeReview: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      res.status(200).json(await clearStrikeReview(pool, req.user, String(req.params.id)));
    },
    myStrikes: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      res.status(200).json(await listStrikes(pool, req.user));
    },
    providerStrikes: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      res.status(200).json(await listStrikes(pool, req.user, String(req.params.id ?? '')));
    },
    removeStrike: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      res.status(200).json(await removeStrike(pool, req.user, String(req.params.id ?? ''), recomputeEligibility));
    },
    submitRating: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const id = String(req.params.id ?? '');
      const rating = await submitRating(pool, req.user, id, req.body);
      res.status(201).json(rating);
    },
    reportErrand: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const id = String(req.params.id ?? '');
      const report = await reportErrand(pool, req.user, id, req.body);
      res.status(201).json(report);
    },
    listMyReports: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const reports = await listMyReports(pool, req.user, req.query);
      res.status(200).json(reports);
    },
    listReports: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const reports = await listReports(pool, req.user, req.query);
      res.status(200).json(reports);
    },
    reviewReport: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const id = String(req.params.id ?? '');
      const report = await reviewReport(pool, req.user, id, req.body);
      res.status(200).json(report);
    },
    requestVerification: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const profile = await requestVerification(pool, req.user);
      res.status(200).json(profile);
    },
    listVerificationRequests: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const requests = await listVerificationRequests(pool, req.user, req.query);
      res.status(200).json(requests);
    },
    reviewVerification: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const providerId = String(req.params.providerId ?? '');
      const reviewed = await reviewVerification(pool, req.user, providerId, req.body);
      res.status(200).json(reviewed);
    },
  };
}
