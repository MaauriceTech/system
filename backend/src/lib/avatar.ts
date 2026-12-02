import type { RequestHandler } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import multer from 'multer';
import { AppError } from './errors.js';

export interface AvatarStorageAdapter {
  uploadAvatar(path: string, buffer: Buffer, contentType: string): Promise<string>;
  removeAvatar(path: string): Promise<void>;
}

export const ALLOWED_AVATAR_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_AVATAR_BYTES },
});

/** Multer middleware parsing single `file` upload (max 5 MB) into `req.file`. */
export const parseAvatarUpload: RequestHandler = (req, res, next) => {
  avatarUpload.single('file')(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        next(
          new AppError('VALIDATION_FAILED', 'Profile photo must be 5 MB or smaller.', {
            file: 'File exceeds 5 MB.',
          }),
        );
        return;
      }
      next(new AppError('VALIDATION_FAILED', 'Invalid photo upload.', { file: err.message }));
      return;
    }
    next(err);
  });
};

/** Creates a Supabase Storage adapter backed by the public `avatars` bucket. */
export function createSupabaseAvatarStorage(supabaseAdmin: SupabaseClient): AvatarStorageAdapter {
  return {
    async uploadAvatar(path, buffer, contentType) {
      const { error } = await supabaseAdmin.storage.from('avatars').upload(path, buffer, {
        contentType,
        upsert: true,
      });
      if (error) {
        throw new Error(`Failed to upload avatar: ${error.message}`);
      }
      const { data } = supabaseAdmin.storage.from('avatars').getPublicUrl(path);
      return `${data.publicUrl}?v=${Date.now()}`;
    },
    async removeAvatar(path) {
      await supabaseAdmin.storage.from('avatars').remove([path]).catch(() => {});
    },
  };
}

/** Validates an uploaded image file and persists or encodes it as a public avatar URL. */
export async function validateAndUploadAvatarFile(
  file: { buffer: Buffer; mimetype: string; size: number } | undefined,
  storagePrefix: string,
  avatarStorage?: AvatarStorageAdapter,
): Promise<string> {
  if (!file || !file.buffer?.length) {
    throw new AppError('VALIDATION_FAILED', 'Please attach an image file.', {
      file: 'Profile photo file is required.',
    });
  }
  const mime = file.mimetype.toLowerCase();
  if (!ALLOWED_AVATAR_MIMES.has(mime)) {
    throw new AppError('VALIDATION_FAILED', 'Profile photo must be a JPG, PNG, or WebP image.', {
      file: 'Unsupported image format.',
    });
  }
  if (file.size > MAX_AVATAR_BYTES) {
    throw new AppError('VALIDATION_FAILED', 'Profile photo must be 5 MB or smaller.', {
      file: 'File exceeds 5 MB.',
    });
  }
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const storagePath = `${storagePrefix}.${ext}`;
  return avatarStorage
    ? avatarStorage.uploadAvatar(storagePath, file.buffer, mime)
    : `data:${mime};base64,${file.buffer.toString('base64')}`;
}

/** Removes any jpg/png/webp variants stored under the given prefix path. */
export async function removeAvatarVariants(
  storagePrefix: string,
  avatarStorage?: AvatarStorageAdapter,
): Promise<void> {
  if (!avatarStorage) return;
  await Promise.all([
    avatarStorage.removeAvatar(`${storagePrefix}.jpg`),
    avatarStorage.removeAvatar(`${storagePrefix}.png`),
    avatarStorage.removeAvatar(`${storagePrefix}.webp`),
  ]);
}
