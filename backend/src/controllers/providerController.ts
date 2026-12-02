import type { RequestHandler } from 'express';
import type pg from 'pg';
import { AppError } from '../lib/errors.js';
import {
  deleteMyAvatar,
  getMyProfile,
  getProvider,
  listProviders,
  listSavedProviders,
  matchProviders,
  saveListing,
  saveProviderForCustomer,
  setAvailability,
  setExpressToggle,
  unsaveProviderForCustomer,
  updateMyAvatar,
  type AvatarStorageAdapter,
} from '../services/providerService.js';

export interface ProviderHandlers {
  saveListing: RequestHandler;
  getMyProfile: RequestHandler;
  setAvailability: RequestHandler;
  setExpressToggle: RequestHandler;
  updateAvatar: RequestHandler;
  deleteAvatar: RequestHandler;
  listProviders: RequestHandler;
  getProvider: RequestHandler;
  matchProviders: RequestHandler;
  listSavedProviders: RequestHandler;
  saveProvider: RequestHandler;
  unsaveProvider: RequestHandler;
}

export function createProviderController(
  pool: pg.Pool,
  avatarStorage?: AvatarStorageAdapter,
): ProviderHandlers {
  return {
    saveListing: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const profile = await saveListing(pool, req.user, req.body);
      res.status(200).json(profile);
    },
    getMyProfile: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const profile = await getMyProfile(pool, req.user);
      res.status(200).json(profile);
    },
    setAvailability: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const profile = await setAvailability(pool, req.user, req.body);
      res.status(200).json(profile);
    },
    setExpressToggle: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const profile = await setExpressToggle(pool, req.user, req.body);
      res.status(200).json(profile);
    },
    updateAvatar: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const file = req.file
        ? {
            buffer: req.file.buffer,
            mimetype: req.file.mimetype,
            size: req.file.size,
          }
        : undefined;
      const profile = await updateMyAvatar(pool, req.user, file, avatarStorage);
      res.status(200).json(profile);
    },
    deleteAvatar: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const profile = await deleteMyAvatar(pool, req.user, avatarStorage);
      res.status(200).json(profile);
    },
    listProviders: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const cards = await listProviders(pool, req.user, req.query);
      res.status(200).json(cards);
    },
    getProvider: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const userId = String(req.params.userId ?? '');
      const detail = await getProvider(pool, req.user, userId);
      res.status(200).json(detail);
    },
    matchProviders: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const cards = await matchProviders(pool, req.user, req.body);
      res.status(200).json(cards);
    },
    listSavedProviders: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const out = await listSavedProviders(pool, req.user);
      res.status(200).json(out);
    },
    saveProvider: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const providerId = String(req.params.providerId ?? '');
      const out = await saveProviderForCustomer(pool, req.user, providerId);
      res.status(200).json(out);
    },
    unsaveProvider: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const providerId = String(req.params.providerId ?? '');
      const out = await unsaveProviderForCustomer(pool, req.user, providerId);
      res.status(200).json(out);
    },
  };
}
