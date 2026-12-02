const MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024; // 2MB
const MAX_IMAGE_WIDTH = 1000; // 1000px shrink target

/**
 * Client-side helper to scale an image down to <= 1000px width
 * without sending anything to a remote server.
 */
export async function processAndShrinkImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.match(/^image\/(jpeg|png)$/i)) {
      return reject(new Error('Only JPG and PNG image files are supported.'));
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      return reject(new Error('File size exceeds the 2 MB limit.'));
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const src = reader.result as string;

      // In browser or JSDOM with Image support
      if (typeof Image === 'undefined') {
        return resolve(src);
      }

      const img = new Image();
      img.onerror = () => resolve(src); // Fallback to raw data url if Image decode fails in test env
      img.onload = () => {
        try {
          if (img.width <= MAX_IMAGE_WIDTH) {
            return resolve(src);
          }

          // Shrink proportionally
          const scale = MAX_IMAGE_WIDTH / img.width;
          const targetWidth = MAX_IMAGE_WIDTH;
          const targetHeight = Math.round(img.height * scale);

          const canvas = document.createElement('canvas');
          canvas.width = targetWidth;
          canvas.height = targetHeight;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            return resolve(src);
          }
          ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
          const resizedDataUrl = canvas.toDataURL(file.type, 0.85);
          resolve(resizedDataUrl);
        } catch {
          resolve(src);
        }
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

