import type { RequestHandler } from 'express';
import type pg from 'pg';
import { AppError } from '../lib/errors.js';
import { listNotifications, markNotificationRead } from '../services/notificationService.js';

export interface NotificationHandlers {
  listNotifications: RequestHandler;
  markNotificationRead: RequestHandler;
}

export function createNotificationController(pool: pg.Pool): NotificationHandlers {
  return {
    listNotifications: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const notifications = await listNotifications(pool, req.user, req.query);
      res.status(200).json(notifications);
    },
    markNotificationRead: async (req, res) => {
      if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
      const id = String(req.params.id ?? '');
      const notification = await markNotificationRead(pool, req.user, id);
      res.status(200).json(notification);
    },
  };
}
