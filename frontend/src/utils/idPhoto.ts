/**
 * Prepares an ID photo in the browser before upload:
 * - only JPG, PNG or WebP (phones convert HEIC when the picker asks for these types);
 * - shrinks it to at most 1600px on the long side and re-saves it as JPEG, so three photos
 *   stay far below the server's 5 MB per photo (and the host's ~4.5 MB per request) limit.
 * If the browser cannot redraw the photo (very old browsers, tests), the original file is used
 * as long as it is within 5 MB.
 */
export const ID_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const ID_PHOTO_ACCEPT = ID_PHOTO_TYPES.join(',');
export const ID_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
/** Raw camera files can be big; anything up to this is shrunk in the browser first. */
const RAW_MAX_BYTES = 30 * 1024 * 1024;
const MAX_SIDE = 1600;

export class IdPhotoError extends Error {}

/** iPhone camera photos; the browser redraws them as JPEG below when it can decode them. */
const CAMERA_EXTRA_TYPES = ['image/heic', 'image/heif'];

function looksLikeAllowedType(file: File): boolean {
  if (ID_PHOTO_TYPES.includes(file.type) || CAMERA_EXTRA_TYPES.includes(file.type)) return true;
  // Some Android pickers send no type: fall back to the file name.
  return !file.type && /\.(jpe?g|png|webp)$/i.test(file.name);
}

async function decode(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close(): void }> {
  if (typeof createImageBitmap === 'function') {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
    return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('decode failed'));
      el.src = url;
    });
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => undefined };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function canvasSupported(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const c = document.createElement('canvas');
    return typeof c.toBlob === 'function' && Boolean(c.getContext('2d'));
  } catch {
    return false;
  }
}

export async function prepareIdPhoto(file: File): Promise<Blob> {
  if (!looksLikeAllowedType(file)) {
    throw new IdPhotoError('Use a photo (JPG, PNG or WebP).');
  }
  if (file.size > RAW_MAX_BYTES) {
    throw new IdPhotoError(`Too big (${(file.size / 1048576).toFixed(1)} MB). Try a smaller photo.`);
  }
  if (!canvasSupported()) {
    if (file.size > ID_PHOTO_MAX_BYTES) {
      throw new IdPhotoError(`Too big (${(file.size / 1048576).toFixed(1)} MB). Max 5 MB.`);
    }
    return file;
  }

  let img: Awaited<ReturnType<typeof decode>>;
  try {
    img = await decode(file);
  } catch {
    throw new IdPhotoError("We couldn't open that photo. Try another one (JPG, PNG or WebP).");
  }
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff'; // transparent PNGs get a white background, not black
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img.source, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    if (!blob) throw new Error('encode failed');
    return blob;
  } catch {
    if (file.size <= ID_PHOTO_MAX_BYTES) return file;
    throw new IdPhotoError(`Too big (${(file.size / 1048576).toFixed(1)} MB). Max 5 MB.`);
  } finally {
    img.close();
  }
}
