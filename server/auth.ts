import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import type { BuyerProfile, OwnerIdentity } from '../src/shared/types.js';
import { getDb, saveDb } from './storage.js';

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

export function getSigningSecret(): string {
  return process.env.SESSION_SECRET?.trim() || EPHEMERAL_FALLBACK_SECRET;
}

let firebaseProjectId: string | null = null;
try {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: string };
    if (cfg.projectId && cfg.projectId !== 'remixed-project-id') {
      firebaseProjectId = cfg.projectId;
    }
  }
} catch {
  firebaseProjectId = null;
}

function getFirebaseAdminAuth() {
  if (!firebaseProjectId) return null;
  const app = getApps().length ? getApp() : initializeApp({ projectId: firebaseProjectId });
  return getAuth(app);
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function hashRecoveryCode(code: string): string {
  return crypto.createHash('sha256').update(code.trim().toUpperCase()).digest('hex');
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

interface SessionPayload {
  sub: string;
  email: string;
  name: string;
  scope: 'buyer' | 'owner';
  ver: number;
  authMethod: 'password' | 'google';
  exp: number;
}

export function signSessionToken(
  payload: Omit<SessionPayload, 'exp'>,
  ttlSeconds = 60 * 60 * 24 * 7
): string {
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(
  token: string | undefined,
  expectedScope: 'buyer' | 'owner'
): SessionPayload | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (parsed.scope !== expectedScope) return null;
    if (typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

interface SignedFilePayload {
  fileId: string;
  uid: string;
  role: 'buyer' | 'owner';
  exp: number;
}

export function signPrivateFileToken(
  fileId: string,
  uid: string,
  role: 'buyer' | 'owner',
  ttlSeconds = 300
): string {
  const payload: SignedFilePayload = {
    fileId,
    uid,
    role,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`file:${encoded}`)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyPrivateFileToken(token: string): SignedFilePayload | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`file:${encoded}`)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SignedFilePayload;
    if (typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    if (!parsed.fileId || !parsed.uid || (parsed.role !== 'buyer' && parsed.role !== 'owner')) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    cookies[key] = val;
  }
  return cookies;
}

export function setAuthCookie(
  res: Response,
  name: string,
  value: string,
  maxAgeSeconds: number
): void {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    `Max-Age=${maxAgeSeconds}`,
    'HttpOnly',
    'Secure',
    'SameSite=None',
    'Partitioned',
  ];
  res.append('Set-Cookie', parts.join('; '));
}

export function clearAuthCookie(res: Response, name: string): void {
  const parts = [
    `${name}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
    'Secure',
    'SameSite=None',
    'Partitioned',
  ];
  res.append('Set-Cookie', parts.join('; '));
}

export async function verifyFirebaseToken(token: string): Promise<DecodedIdToken | null> {
  const adminAuth = getFirebaseAdminAuth();
  if (!adminAuth) return null;
  try {
    return await adminAuth.verifyIdToken(token);
  } catch {
    return null;
  }
}

export async function resolveBuyerFromRequest(req: Request): Promise<BuyerProfile | null> {
  const authHeader = req.headers.authorization;
  const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies['printoo_buyer_session'];
  const tokenToCheck = bearer || cookieToken;

  if (tokenToCheck) {
    const session = verifySessionToken(tokenToCheck, 'buyer');
    if (session) {
      const db = getDb();
      const buyer = db.buyers.find((b) => b.id === session.sub);
      if (buyer && buyer.sessionVersion === session.ver) {
        const { passwordHash: _h, passwordSalt: _s, ...safeBuyer } = buyer;
        return safeBuyer;
      }
    }
  }

  if (bearer) {
    const decoded = await verifyFirebaseToken(bearer);
    if (decoded && decoded.email) {
      const db = getDb();
      const emailLower = decoded.email.toLowerCase();
      // Never auto-enroll the owner account as a buyer via Firebase token unless explicitly registered
      let existing = db.buyers.find((b) => b.id === decoded.uid || b.email === emailLower);
      const now = new Date().toISOString();
      if (!existing) {
        existing = {
          id: decoded.uid,
          email: emailLower,
          displayName: (decoded.name || emailLower.split('@')[0]).slice(0, 120),
          wishlistIds: [],
          authProvider: 'google',
          role: 'buyer',
          sessionVersion: 1,
          createdAt: now,
          updatedAt: now,
        };
        db.buyers.push(existing);
        saveDb(db);
      }
      const { passwordHash: _h, passwordSalt: _s, ...safeBuyer } = existing;
      return safeBuyer;
    }
  }

  return null;
}

export async function resolveOwnerFromRequest(req: Request): Promise<OwnerIdentity | null> {
  const authHeader = req.headers.authorization;
  const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies['printoo_owner_session'];
  const tokenToCheck = bearer || cookieToken;

  if (tokenToCheck) {
    const session = verifySessionToken(tokenToCheck, 'owner');
    if (session) {
      const db = getDb();
      const owner = db.ownerAccount;
      if (owner && owner.id === session.sub && owner.sessionVersion === session.ver) {
        return {
          id: owner.id,
          email: owner.email,
          displayName: owner.displayName,
          role: 'owner',
          emailVerified: owner.emailVerified,
          twoFactorEnabled: owner.twoFactorEnabled,
          authMethod: session.authMethod === 'google' ? 'google' : 'password',
        };
      }
    }
  }

  if (bearer) {
    const decoded = await verifyFirebaseToken(bearer);
    if (decoded && decoded.email && decoded.email_verified === true) {
      const db = getDb();
      const emailLower = decoded.email.toLowerCase();
      const owner = db.ownerAccount;
      if (
        owner &&
        owner.email === emailLower &&
        db.authorizedAdminEmails.includes(emailLower)
      ) {
        return {
          id: owner.id,
          email: owner.email,
          displayName: owner.displayName,
          role: 'owner',
          emailVerified: true,
          twoFactorEnabled: owner.twoFactorEnabled,
          authMethod: 'google',
        };
      }
    }
  }

  return null;
}

export function requireSameOriginOrCustomHeader(
  req: Request,
  res: Response,
  next: NextFunction
): void | Response {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }
  const hasCustomHeader = req.headers['x-requested-with'] === 'Printoo3D';
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '').toString();
  if (hasCustomHeader) return next();
  if (origin) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) return next();
    } catch {
      // ignore invalid origin
    }
  }
  return res.status(403).json({ error: 'Cross-site request validation failed.' });
}

export interface AuthenticatedBuyerRequest extends Request {
  buyer: BuyerProfile;
}

export interface AuthenticatedOwnerRequest extends Request {
  owner: OwnerIdentity;
}

export async function requireBuyerAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void | Response> {
  const buyer = await resolveBuyerFromRequest(req);
  if (!buyer) {
    return res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
  }
  (req as AuthenticatedBuyerRequest).buyer = buyer;
  return next();
}

export async function requireOwnerAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void | Response> {
  const owner = await resolveOwnerFromRequest(req);
  if (!owner) {
    return res.status(403).json({ error: 'Owner authorization required.' });
  }
  (req as AuthenticatedOwnerRequest).owner = owner;
  return next();
}
