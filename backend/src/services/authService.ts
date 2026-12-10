import type { Session, SupabaseClient } from '@supabase/supabase-js';
import type pg from 'pg';
import {
  removeAvatarVariants,
  validateAndUploadAvatarFile,
  type AvatarStorageAdapter,
} from '../lib/avatar.js';
import { clock } from '../lib/clock.js';
import { AppError } from '../lib/errors.js';
import type { AuthDeps, AuthUser, Role } from '../middleware/auth.js';
import {
  validateEmailOnlyInput,
  validateLoginInput,
  validateRefreshInput,
  validateRegisterInput,
  validateResetPasswordInput,
} from './validation.js';

export interface UserResponse {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: Role;
  status: 'active' | 'suspended';
  avatarUrl?: string | null;
  createdAt: string;
  hasListing?: boolean;
  /** Runners only: where their ID check stands ('none' = not sent yet). */
  idCheck?: 'none' | 'pending' | 'approved' | 'reupload' | 'rejected';
}

export interface SessionResponse {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
}

export interface AuthServiceDeps {
  pool: pg.Pool;
  supabaseAdmin: SupabaseClient;
  supabaseAnon: SupabaseClient;
  clientOrigin?: string;
}

export interface RegisterResult {
  user: UserResponse;
  session: SessionResponse | null;
  confirmationRequired: boolean;
  message?: string;
}

interface DbUserRow {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: Role;
  status: 'active' | 'suspended';
  avatar_url?: string | null;
  created_at: Date | string;
  has_listing: boolean;
  id_check_status?: 'pending' | 'approved' | 'reupload' | 'rejected' | null;
}

function toIsoString(val: Date | string): string {
  return val instanceof Date ? val.toISOString() : new Date(val).toISOString();
}

function mapUserRow(row: DbUserRow): UserResponse {
  const base: UserResponse = {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    status: row.status,
    avatarUrl: row.avatar_url ?? null,
    createdAt: toIsoString(row.created_at),
  };
  if (row.role === 'provider') {
    base.hasListing = Boolean(row.has_listing);
    base.idCheck = row.id_check_status ?? 'none';
  }
  return base;
}

function mapSession(session: Session): SessionResponse {
  const expiresMs = session.expires_at
    ? session.expires_at * 1000
    : Date.now() + (session.expires_in ?? 3600) * 1000;
  return {
    accessToken: session.access_token,
    refreshToken: session.refresh_token,
    expiresAt: new Date(expiresMs).toISOString(),
  };
}

/**
 * Builds the AuthDeps used by requireAuth middleware to verify Bearer tokens
 * against Supabase Auth and load the user's authoritative role and status from public.users.
 */
export function buildAuthDeps(pool: pg.Pool, supabaseAdmin: SupabaseClient): AuthDeps {
  return {
    async verifyToken(token: string): Promise<string | null> {
      const { data, error } = await supabaseAdmin.auth.getUser(token);
      if (error || !data.user) return null;
      return data.user.id;
    },
    async loadUser(id: string): Promise<AuthUser | null> {
      const res = await pool.query<{
        id: string;
        name: string;
        email: string;
        role: Role;
        status: 'active' | 'suspended';
      }>('select id, name, email, role, status from public.users where id = $1', [id]);
      const row = res.rows[0];
      if (!row) return null;
      return {
        id: row.id,
        name: row.name,
        email: row.email,
        role: row.role,
        status: row.status,
      };
    },
  };
}

/** Loads a user with derived hasListing (for providers) by user id. */
export async function getUserById(pool: pg.Pool, userId: string): Promise<UserResponse | null> {
  const res = await pool.query<DbUserRow>(
    `select u.id, u.name, u.email, u.phone, u.role, u.status, u.avatar_url, u.created_at,
            exists (select 1 from public.provider_profiles p where p.user_id = u.id) as has_listing
            , (select c.status from public.provider_id_checks c where c.user_id = u.id) as id_check_status
     from public.users u
     where u.id = $1`,
    [userId],
  );
  const row = res.rows[0];
  return row ? mapUserRow(row) : null;
}

function buildClientUrl(clientOrigin: string | undefined, pathWithQuery: string): string {
  const origin = (clientOrigin || 'http://localhost:5173').trim().replace(/\/+$/, '');
  return `${origin}${pathWithQuery}`;
}

/**
 * Registers a customer or provider:
 * 1. Validates input (rejects admin or invalid fields with VALIDATION_FAILED).
 * 2. Registers the user via Supabase Auth signUp so Supabase sends an email activation link
 *    (falls back to admin.createUser only in synthetic test doubles without signUp).
 * 3. Inserts the public.users row (and deletes the Auth user if the insert fails).
 * 4. Returns { user, session, confirmationRequired, message }.
 */
export async function register(
  deps: AuthServiceDeps,
  rawInput: unknown,
): Promise<RegisterResult> {
  const input = validateRegisterInput(rawInput);

  const existing = await deps.pool.query<{ id: string }>(
    'select id from public.users where email = $1',
    [input.email],
  );
  if (existing.rows.length > 0) {
    throw new AppError('ALREADY_REGISTERED', 'An account with this email address already exists.');
  }

  const emailRedirectTo = buildClientUrl(deps.clientOrigin, '/login?verified=1');
  let authUserId: string;
  let activeSession: Session | null = null;

  if (typeof deps.supabaseAnon?.auth?.signUp === 'function') {
    const { data: signedUp, error: signUpErr } = await deps.supabaseAnon.auth.signUp({
      email: input.email,
      password: input.password,
      options: {
        emailRedirectTo,
        data: {
          name: input.name,
          role: input.role,
          phone: input.phone,
        },
      },
    });

    if (signUpErr || !signedUp.user) {
      const msg = signUpErr?.message?.toLowerCase() ?? '';
      if (msg.includes('already') || msg.includes('exists') || signUpErr?.status === 422) {
        throw new AppError(
          'ALREADY_REGISTERED',
          'An account with this email address already exists.',
        );
      }
      if (msg.includes('rate limit') || signUpErr?.status === 429) {
        throw new AppError(
          'VALIDATION_FAILED',
          'Email activation rate limit reached. Please wait a minute and try again.',
        );
      }
      throw new Error(`Failed to register auth user: ${signUpErr?.message ?? 'unknown error'}`);
    }

    // Supabase returns an empty identities array when email confirmation is enabled and the email already exists
    if (Array.isArray(signedUp.user.identities) && signedUp.user.identities.length === 0) {
      throw new AppError(
        'ALREADY_REGISTERED',
        'An account with this email address already exists.',
      );
    }

    authUserId = signedUp.user.id;
    activeSession = signedUp.session ?? null;
  } else {
    const { data: created, error: createErr } = await deps.supabaseAdmin.auth.admin.createUser({
      email: input.email,
      password: input.password,
      email_confirm: true,
    });

    if (createErr || !created.user) {
      const msg = createErr?.message?.toLowerCase() ?? '';
      if (msg.includes('already') || msg.includes('exists') || createErr?.status === 422) {
        throw new AppError(
          'ALREADY_REGISTERED',
          'An account with this email address already exists.',
        );
      }
      throw new Error(`Failed to create auth user: ${createErr?.message ?? 'unknown error'}`);
    }

    authUserId = created.user.id;
  }

  const nowIso = clock.now().toISOString();

  try {
    await deps.pool.query(
      `insert into public.users (id, name, email, phone, role, status, created_at)
       values ($1, $2, $3, $4, $5, 'active', $6)`,
      [authUserId, input.name, input.email, input.phone, input.role, nowIso],
    );
  } catch (err) {
    await deps.supabaseAdmin.auth.admin.deleteUser(authUserId).catch(() => undefined);
    const pgCode = (err as { code?: string }).code;
    if (pgCode === '23505') {
      throw new AppError(
        'ALREADY_REGISTERED',
        'An account with this email address already exists.',
      );
    }
    throw err;
  }

  if (!activeSession && typeof deps.supabaseAnon?.auth?.signUp !== 'function') {
    const { data: signedIn, error: signInErr } = await deps.supabaseAnon.auth.signInWithPassword({
      email: input.email,
      password: input.password,
    });
    if (signInErr || !signedIn.session) {
      throw new Error(`Failed to sign in registered user: ${signInErr?.message ?? 'no session'}`);
    }
    activeSession = signedIn.session;
  }

  const user = await getUserById(deps.pool, authUserId);
  if (!user) {
    throw new Error('User row missing after registration.');
  }

  if (!activeSession) {
    return {
      user,
      session: null,
      confirmationRequired: true,
      message: `We sent an activation link to ${input.email}. Please check your email and click the link to activate your account.`,
    };
  }

  return {
    user,
    session: mapSession(activeSession),
    confirmationRequired: false,
  };
}

/**
 * Resends the Supabase signup activation email for an unverified account.
 */
export async function resendConfirmation(
  deps: AuthServiceDeps,
  rawInput: unknown,
): Promise<{ sent: true; message: string }> {
  const { email } = validateEmailOnlyInput(rawInput);

  const emailRedirectTo = buildClientUrl(deps.clientOrigin, '/login?verified=1');
  if (typeof deps.supabaseAnon?.auth?.resend === 'function') {
    const { error } = await deps.supabaseAnon.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo },
    });
    if (error) {
      const msg = error.message?.toLowerCase() ?? '';
      if (msg.includes('rate limit') || error.status === 429) {
        throw new AppError(
          'VALIDATION_FAILED',
          'Please wait a minute before requesting another activation email.',
        );
      }
    }
  }

  return {
    sent: true,
    message: `Activation link sent to ${email}. Please check your inbox and spam folder.`,
  };
}

/**
 * Sends a Supabase password recovery email. Always returns a generic success message
 * unless rate-limited so account existence is never disclosed.
 */
export async function forgotPassword(
  deps: AuthServiceDeps,
  rawInput: unknown,
): Promise<{ sent: true; message: string }> {
  const { email } = validateEmailOnlyInput(rawInput);
  const redirectTo = buildClientUrl(deps.clientOrigin, '/reset-password');

  if (typeof deps.supabaseAnon?.auth?.resetPasswordForEmail === 'function') {
    const { error } = await deps.supabaseAnon.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) {
      const msg = error.message?.toLowerCase() ?? '';
      if (msg.includes('rate limit') || error.status === 429) {
        throw new AppError(
          'VALIDATION_FAILED',
          'Please wait a minute before requesting another password reset email.',
        );
      }
    }
  }

  return {
    sent: true,
    message: `If an account exists for ${email}, we sent a password reset link. Please check your inbox and spam folder.`,
  };
}

/**
 * Completes a Supabase password reset using the recovery access token (hash redirect)
 * or recovery token_hash (OTP link), updates the user's password, and revokes the recovery session.
 */
export async function resetPassword(
  deps: AuthServiceDeps,
  rawInput: unknown,
): Promise<{ reset: true; message: string }> {
  const input = validateResetPasswordInput(rawInput);

  let authUserId: string | null = null;
  let tokenToSignOut = input.accessToken;

  if (input.tokenHash && typeof deps.supabaseAnon?.auth?.verifyOtp === 'function') {
    const { data, error } = await deps.supabaseAnon.auth.verifyOtp({
      token_hash: input.tokenHash,
      type: 'recovery',
    });
    if (!error && data.user) {
      authUserId = data.user.id;
      tokenToSignOut = data.session?.access_token ?? tokenToSignOut;
    }
  } else if (input.accessToken) {
    const { data, error } = await deps.supabaseAdmin.auth.getUser(input.accessToken);
    if (!error && data.user) {
      authUserId = data.user.id;
    }
  }

  if (!authUserId) {
    throw new AppError(
      'UNAUTHENTICATED',
      'This password reset link is invalid or has expired. Please request a new one.',
    );
  }

  const user = await getUserById(deps.pool, authUserId);
  if (!user) {
    throw new AppError(
      'UNAUTHENTICATED',
      'This password reset link is invalid or has expired. Please request a new one.',
    );
  }
  if (user.status === 'suspended') {
    throw new AppError(
      'ACCOUNT_SUSPENDED',
      'Your account has been suspended. Please contact county administration.',
    );
  }

  const { error: updateErr } = await deps.supabaseAdmin.auth.admin.updateUserById(user.id, {
    password: input.password,
  });
  if (updateErr) {
    const msg = updateErr.message?.toLowerCase() ?? '';
    if (updateErr.status === 422 || msg.includes('password') || msg.includes('weak') || msg.includes('same')) {
      throw new AppError(
        'VALIDATION_FAILED',
        updateErr.message || 'Please choose a stronger password.',
        { password: updateErr.message || 'Please choose a stronger password.' },
      );
    }
    throw new Error(`Failed to reset password: ${updateErr.message ?? 'unknown error'}`);
  }

  if (tokenToSignOut && typeof deps.supabaseAdmin?.auth?.admin?.signOut === 'function') {
    await deps.supabaseAdmin.auth.admin.signOut(tokenToSignOut).catch(() => undefined);
  }

  return {
    reset: true,
    message: 'Your password has been updated. You can now sign in with your new password.',
  };
}

/**
 * Signs in an existing user with email and password.
 * Suspended users receive ACCOUNT_SUSPENDED (403); bad credentials receive INVALID_CREDENTIALS (401).
 */
export async function login(
  deps: AuthServiceDeps,
  rawInput: unknown,
): Promise<{ user: UserResponse; session: SessionResponse }> {
  const input = validateLoginInput(rawInput);

  const userRes = await deps.pool.query<DbUserRow>(
    `select u.id, u.name, u.email, u.phone, u.role, u.status, u.avatar_url, u.created_at,
            exists (select 1 from public.provider_profiles p where p.user_id = u.id) as has_listing
            , (select c.status from public.provider_id_checks c where c.user_id = u.id) as id_check_status
     from public.users u
     where u.email = $1`,
    [input.email],
  );
  const row = userRes.rows[0];
  if (!row) {
    throw new AppError('INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  if (row.status === 'suspended') {
    throw new AppError(
      'ACCOUNT_SUSPENDED',
      'Your account has been suspended. Please contact county administration.',
    );
  }

  const { data, error } = await deps.supabaseAnon.auth.signInWithPassword({
    email: input.email,
    password: input.password,
  });

  if (error || !data.session) {
    const errMsg = error?.message?.toLowerCase() ?? '';
    const errCode = (error as { code?: string } | null)?.code ?? '';
    if (errMsg.includes('email not confirmed') || errCode === 'email_not_confirmed') {
      throw new AppError(
        'FORBIDDEN',
        'Please activate your account using the verification link sent to your email before signing in.',
      );
    }
    throw new AppError('INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  return {
    user: mapUserRow(row),
    session: mapSession(data.session),
  };
}

/** Signs out the current token. */
export async function logout(deps: AuthServiceDeps, accessToken?: string): Promise<void> {
  if (accessToken) {
    await deps.supabaseAdmin.auth.admin.signOut(accessToken).catch(() => undefined);
  }
}

/** Returns the signed-in user's current profile and derived hasListing. */
export async function getSession(
  deps: AuthServiceDeps,
  callerId: string,
): Promise<{ user: UserResponse }> {
  const user = await getUserById(deps.pool, callerId);
  if (!user) {
    throw new AppError('UNAUTHENTICATED', 'Please sign in.');
  }
  if (user.status === 'suspended') {
    throw new AppError('ACCOUNT_SUSPENDED', 'This account is suspended.');
  }
  return { user };
}

/** Refreshes a session using a refreshToken. Rejects suspended users. */
export async function refresh(
  deps: AuthServiceDeps,
  rawInput: unknown,
): Promise<{ session: SessionResponse }> {
  const input = validateRefreshInput(rawInput);

  const { data, error } = await deps.supabaseAnon.auth.refreshSession({
    refresh_token: input.refreshToken,
  });

  if (error || !data.session || !data.user) {
    throw new AppError('UNAUTHENTICATED', 'Invalid or expired refresh token.');
  }

  const user = await getUserById(deps.pool, data.user.id);
  if (!user) {
    throw new AppError('UNAUTHENTICATED', 'Please sign in.');
  }
  if (user.status === 'suspended') {
    throw new AppError('ACCOUNT_SUSPENDED', 'This account is suspended.');
  }

  return {
    session: mapSession(data.session),
  };
}

/** POST /api/auth/avatar: uploads and saves the signed-in user's profile picture. */
export async function updateMyUserAvatar(
  deps: AuthServiceDeps,
  caller: AuthUser,
  file: { buffer: Buffer; mimetype: string; size: number } | undefined,
  avatarStorage?: AvatarStorageAdapter,
): Promise<UserResponse> {
  const avatarUrl = await validateAndUploadAvatarFile(
    file,
    `users/${caller.id}/avatar`,
    avatarStorage,
  );
  await deps.pool.query(
    `update public.users
     set avatar_url = $1
     where id = $2`,
    [avatarUrl, caller.id],
  );
  const user = await getUserById(deps.pool, caller.id);
  if (!user) {
    throw new AppError('NOT_FOUND', 'User not found.');
  }
  return user;
}

/** DELETE /api/auth/avatar: clears the signed-in user's profile picture. */
export async function deleteMyUserAvatar(
  deps: AuthServiceDeps,
  caller: AuthUser,
  avatarStorage?: AvatarStorageAdapter,
): Promise<UserResponse> {
  await removeAvatarVariants(`users/${caller.id}/avatar`, avatarStorage);
  await deps.pool.query(
    `update public.users
     set avatar_url = null
     where id = $1`,
    [caller.id],
  );
  const user = await getUserById(deps.pool, caller.id);
  if (!user) {
    throw new AppError('NOT_FOUND', 'User not found.');
  }
  return user;
}
