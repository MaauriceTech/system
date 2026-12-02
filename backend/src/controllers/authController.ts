import type { RequestHandler } from 'express';
import type { AvatarStorageAdapter } from '../lib/avatar.js';
import { AppError } from '../lib/errors.js';
import {
  deleteMyUserAvatar,
  forgotPassword,
  getSession,
  login,
  logout,
  refresh,
  register,
  resendConfirmation,
  resetPassword,
  updateMyUserAvatar,
  type AuthServiceDeps,
} from '../services/authService.js';

export interface AuthHandlers {
  register: RequestHandler;
  resendConfirmation: RequestHandler;
  forgotPassword: RequestHandler;
  resetPassword: RequestHandler;
  login: RequestHandler;
  logout: RequestHandler;
  getSession: RequestHandler;
  refresh: RequestHandler;
  updateAvatar: RequestHandler;
  deleteAvatar: RequestHandler;
}

export function createAuthController(
  deps: AuthServiceDeps,
  avatarStorage?: AvatarStorageAdapter,
): AuthHandlers {
  return {
    register: async (req, res) => {
      const result = await register(deps, req.body);
      res.status(result.confirmationRequired ? 202 : 201).json(result);
    },
    resendConfirmation: async (req, res) => {
      const result = await resendConfirmation(deps, req.body);
      res.status(200).json(result);
    },
    forgotPassword: async (req, res) => {
      const result = await forgotPassword(deps, req.body);
      res.status(200).json(result);
    },
    resetPassword: async (req, res) => {
      const result = await resetPassword(deps, req.body);
      res.status(200).json(result);
    },
    login: async (req, res) => {
      const result = await login(deps, req.body);
      res.status(200).json(result);
    },
    logout: async (req, res) => {
      const header = req.headers.authorization;
      const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : undefined;
      await logout(deps, token);
      res.status(204).send();
    },
    getSession: async (req, res) => {
      if (!req.user) {
        throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      }
      const result = await getSession(deps, req.user.id);
      res.status(200).json(result);
    },
    refresh: async (req, res) => {
      const result = await refresh(deps, req.body);
      res.status(200).json(result);
    },
    updateAvatar: async (req, res) => {
      if (!req.user) {
        throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      }
      const file = req.file
        ? {
            buffer: req.file.buffer,
            mimetype: req.file.mimetype,
            size: req.file.size,
          }
        : undefined;
      const user = await updateMyUserAvatar(deps, req.user, file, avatarStorage);
      res.status(200).json({ user });
    },
    deleteAvatar: async (req, res) => {
      if (!req.user) {
        throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      }
      const user = await deleteMyUserAvatar(deps, req.user, avatarStorage);
      res.status(200).json({ user });
    },
  };
}
