// Firebase Storage for the admin screens: payment screenshots and the payment QR image.
// storage.rules decide who reads what. Files are read with getBlob (checked by the rules on
// every read), never with getDownloadURL, whose links work for anyone who has them.
import { getBlob, ref, uploadBytes } from 'firebase/storage';
import { getFirebaseStorage } from './config';

export const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024;
export const MAX_QR_BYTES = 2 * 1024 * 1024;
const IMAGE_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

function storage() {
  const s = getFirebaseStorage();
  if (!s) throw new Error('Firebase Storage is not configured. Check VITE_FIREBASE_STORAGE_BUCKET in .env');
  return s;
}

/** An error message for a picked file, or '' when it's an image under the size limit. */
export function imageFileError(file, maxBytes) {
  if (!file) return '';
  if (!IMAGE_TYPES[file.type]) return 'Use a PNG, JPG or WebP image.';
  if (file.size >= maxBytes) return `The image must be under ${Math.round(maxBytes / 1024 / 1024)} MB.`;
  return '';
}

/** Upload a payment screenshot to payments/{uid}/; returns its path for the payment record. */
export async function uploadPaymentScreenshot(uid, file, reference) {
  const path = `payments/${uid}/${reference}-${Date.now()}.${IMAGE_TYPES[file.type]}`;
  await uploadBytes(ref(storage(), path), file, { contentType: file.type });
  return path;
}

/** Upload the bank QR image (super admin); returns its path for the payment settings. */
export async function uploadPaymentQr(file) {
  const path = `paymentSettings/qr-${Date.now()}.${IMAGE_TYPES[file.type]}`;
  await uploadBytes(ref(storage(), path), file, { contentType: file.type });
  return path;
}

/** An object URL for a stored image; the caller revokes it with URL.revokeObjectURL. */
export async function storedImageUrl(path) {
  const blob = await getBlob(ref(storage(), path));
  return URL.createObjectURL(blob);
}
