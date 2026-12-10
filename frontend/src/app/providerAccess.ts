import type { IdCheckStatus, User } from '../types';

/**
 * Where a runner may go, based on their ID check (and listing):
 * - 'none'      -> only the ID upload page.
 * - 'pending'   -> the dashboard (waiting message only) and Support.
 * - 'reupload'  -> the upload page (with the admin's reason) first; dashboard and Support stay open.
 * - 'rejected'  -> the dashboard (the admin's reason) and Support; no upload page.
 * - 'approved'  -> the normal app (first the listing, if they have none yet).
 * Sessions saved before ID checks existed have no idCheck: treated as approved; the server still
 * refuses a listing until the ID is approved.
 */
export const VERIFY_ID_PATH = '/provider/verify-id';

export function idCheckOf(user: Pick<User, 'role' | 'idCheck'> | null | undefined): IdCheckStatus {
  if (!user || user.role !== 'provider') return 'approved';
  return user.idCheck ?? 'approved';
}

export function isIdLocked(status: IdCheckStatus): boolean {
  return status !== 'approved';
}

/** The runner's landing page after sign in (or when a page is not open to them yet). */
export function providerHomePath(status: IdCheckStatus, hasListing: boolean): string {
  if (status === 'none' || status === 'reupload') return VERIFY_ID_PATH;
  if (status === 'pending' || status === 'rejected') return '/provider/dashboard';
  return hasListing ? '/provider/dashboard' : '/provider/listing';
}

/** Pages a runner whose ID is not approved yet may open. */
export function pathOpenWhileIdLocked(status: IdCheckStatus, pathname: string): boolean {
  if (status === 'none') return pathname === VERIFY_ID_PATH;
  if (pathname === VERIFY_ID_PATH) return status === 'reupload';
  return (
    pathname === '/provider/dashboard' ||
    pathname === '/provider/support' ||
    pathname.startsWith('/provider/support/')
  );
}
