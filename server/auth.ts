import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db.ts';

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const revokedTokens = new Set<string>();

export interface AdminSession {
  email: string;
  jti: string;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  admin?: AdminSession;
}

function hashWithSalt(password: string, saltHex: string): string {
  return crypto.scryptSync(password, saltHex, 64).toString('hex');
}

function safeEqualStrings(a: string, b: string): boolean {
  const aHash = crypto.createHash('sha256').update(a).digest();
  const bHash = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(aHash, bHash);
}

export function isEnvAdminConfigured(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim().length > 0);
}

export function getStoredAdminCredential(): {
  email: string;
  password_hash: string;
  password_salt: string;
} | null {
  const row = db
    .prepare('SELECT email, password_hash, password_salt FROM admin_credentials WHERE id = 1')
    .get() as { email: string; password_hash: string; password_salt: string } | undefined;
  return row ?? null;
}

export function getAuthStatus(): {
  setupRequired: boolean;
  configuredByEnv: boolean;
  adminEmailHint: string;
} {
  if (isEnvAdminConfigured()) {
    return {
      setupRequired: false,
      configuredByEnv: true,
      adminEmailHint: (process.env.ADMIN_EMAIL || '22nikhilpandey@gmail.com').trim(),
    };
  }
  const stored = getStoredAdminCredential();
  return {
    setupRequired: !stored,
    configuredByEnv: false,
    adminEmailHint: stored ? stored.email : '22nikhilpandey@gmail.com',
  };
}

export function claimInitialAdmin(email: string, password: string): { ok: boolean; error?: string } {
  if (isEnvAdminConfigured()) {
    return { ok: false, error: 'Admin password is already managed by environment configuration.' };
  }
  const existing = getStoredAdminCredential();
  if (existing) {
    return { ok: false, error: 'Admin account has already been claimed. Please sign in.' };
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return { ok: false, error: 'Please enter a valid admin email address.' };
  }
  if (!password || password.length < 8) {
    return { ok: false, error: 'Password must be at least 8 characters long.' };
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashWithSalt(password, salt);
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO admin_credentials (id, email, password_hash, password_salt, created_at, updated_at)
     VALUES (1, ?, ?, ?, ?, ?)`
  ).run(normalizedEmail, hash, salt, now, now);

  return { ok: true };
}

export function verifyAdminLogin(email: string, password: string): { ok: boolean; email?: string; error?: string } {
  const normalizedInputEmail = email.trim().toLowerCase();
  if (!normalizedInputEmail || !password) {
    return { ok: false, error: 'Email and password are required.' };
  }

  if (isEnvAdminConfigured()) {
    const expectedEmail = (process.env.ADMIN_EMAIL || '22nikhilpandey@gmail.com').trim().toLowerCase();
    const expectedPassword = process.env.ADMIN_PASSWORD!.trim();
    const emailMatch = safeEqualStrings(normalizedInputEmail, expectedEmail);
    const passMatch = safeEqualStrings(password, expectedPassword);
    if (!emailMatch || !passMatch) {
      return { ok: false, error: 'Invalid admin email or password.' };
    }
    return { ok: true, email: expectedEmail };
  }

  const stored = getStoredAdminCredential();
  if (!stored) {
    return { ok: false, error: 'Admin setup has not been completed yet.' };
  }

  const emailMatch = safeEqualStrings(normalizedInputEmail, stored.email.toLowerCase());
  const computedHash = hashWithSalt(password, stored.password_salt);
  const passMatch = crypto.timingSafeEqual(
    Buffer.from(computedHash, 'hex'),
    Buffer.from(stored.password_hash, 'hex')
  );

  if (!emailMatch || !passMatch) {
    return { ok: false, error: 'Invalid admin email or password.' };
  }

  return { ok: true, email: stored.email };
}

export function updateAdminCredentials(
  currentPassword: string,
  newEmail: string,
  newPassword?: string
): { ok: boolean; email?: string; error?: string } {
  if (isEnvAdminConfigured()) {
    return {
      ok: false,
      error: 'Admin credentials are controlled by ADMIN_EMAIL / ADMIN_PASSWORD environment secrets.',
    };
  }
  const stored = getStoredAdminCredential();
  if (!stored) {
    return { ok: false, error: 'Admin credentials not found.' };
  }

  const currentComputed = hashWithSalt(currentPassword, stored.password_salt);
  const currentValid = crypto.timingSafeEqual(
    Buffer.from(currentComputed, 'hex'),
    Buffer.from(stored.password_hash, 'hex')
  );
  if (!currentValid) {
    return { ok: false, error: 'Current password is incorrect.' };
  }

  const nextEmail = newEmail.trim().toLowerCase();
  if (!nextEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
    return { ok: false, error: 'Please provide a valid email address.' };
  }

  let nextSalt = stored.password_salt;
  let nextHash = stored.password_hash;
  if (newPassword && newPassword.trim().length > 0) {
    if (newPassword.trim().length < 8) {
      return { ok: false, error: 'New password must be at least 8 characters long.' };
    }
    nextSalt = crypto.randomBytes(16).toString('hex');
    nextHash = hashWithSalt(newPassword.trim(), nextSalt);
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE admin_credentials SET email = ?, password_hash = ?, password_salt = ?, updated_at = ? WHERE id = 1`
  ).run(nextEmail, nextHash, nextSalt, now);

  return { ok: true, email: nextEmail };
}

function signPayload(payloadB64: string): string {
  return crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('base64url');
}

export function createSessionToken(email: string): string {
  const payload: AdminSession = {
    email,
    jti: crypto.randomUUID(),
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signPayload(payloadB64);
  return `${payloadB64}.${sig}`;
}

export function verifySessionToken(token: string): AdminSession | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, providedSig] = parts;
  if (!payloadB64 || !providedSig) return null;

  const expectedSig = signPayload(payloadB64);
  const aBuf = Buffer.from(providedSig);
  const bBuf = Buffer.from(expectedSig);
  if (aBuf.length !== bBuf.length || !crypto.timingSafeEqual(aBuf, bBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as AdminSession;
    if (!parsed || typeof parsed.email !== 'string' || typeof parsed.exp !== 'number' || typeof parsed.jti !== 'string') {
      return null;
    }
    if (Date.now() > parsed.exp || revokedTokens.has(parsed.jti)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function revokeSessionToken(token: string): void {
  const session = verifySessionToken(token);
  if (session) {
    revokedTokens.add(session.jti);
  }
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  const session = verifySessionToken(token);
  if (!session) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }

  req.admin = session;
  next();
}
