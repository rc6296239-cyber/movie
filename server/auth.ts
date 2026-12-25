import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';

const CONFIG_PATH = path.resolve(process.cwd(), 'firebase-applet-config.json');

let firebaseProjectId = process.env.FIREBASE_PROJECT_ID || '';
try {
  if (fs.existsSync(CONFIG_PATH)) {
    const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));
    if (typeof raw.projectId === 'string' && raw.projectId.trim()) {
      firebaseProjectId = raw.projectId.trim();
    }
  }
} catch {
  // Keep env fallback
}

// Ephemeral HMAC key for short-lived signed media URLs (never stored in files or client).
const MEDIA_SIGNING_SECRET =
  process.env.MEDIA_SIGNING_SECRET || crypto.randomBytes(32).toString('hex');

interface CachedJwks {
  fetchedAt: number;
  keys: Map<string, crypto.KeyObject>;
}

let jwksCache: CachedJwks = { fetchedAt: 0, keys: new Map() };
const JWKS_TTL_MS = 60 * 60 * 1000;
const JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

async function getFirebasePublicKeys(): Promise<Map<string, crypto.KeyObject>> {
  const now = Date.now();
  if (jwksCache.keys.size > 0 && now - jwksCache.fetchedAt < JWKS_TTL_MS) {
    return jwksCache.keys;
  }

  const res = await fetch(JWKS_URL);
  if (!res.ok) {
    throw new Error(`Failed to fetch Firebase signing certificates (${res.status})`);
  }
  const body = (await res.json()) as { keys?: Array<Record<string, unknown>> };
  const nextKeys = new Map<string, crypto.KeyObject>();
  for (const jwk of body.keys ?? []) {
    if (typeof jwk.kid === 'string') {
      const keyObj = crypto.createPublicKey({ key: jwk as unknown as crypto.JsonWebKey, format: 'jwk' });
      nextKeys.set(jwk.kid, keyObj);
    }
  }
  jwksCache = { fetchedAt: now, keys: nextKeys };
  return nextKeys;
}

export interface VerifiedUser {
  uid: string;
  email?: string;
  emailVerified: boolean;
  name?: string;
}

export async function verifyFirebaseIdToken(token: string): Promise<VerifiedUser> {
  if (!firebaseProjectId) {
    throw new Error('Firebase project ID is not configured on the server.');
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed authentication token.');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf-8')) as {
    alg?: string;
    kid?: string;
  };
  const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
  };

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported token signing algorithm.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Authentication token has expired.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Authentication token issue time is invalid.');
  }
  if (payload.aud !== firebaseProjectId) {
    throw new Error('Authentication token audience mismatch.');
  }
  if (payload.iss !== `https://securetoken.google.com/${firebaseProjectId}`) {
    throw new Error('Authentication token issuer mismatch.');
  }
  if (!payload.sub || typeof payload.sub !== 'string' || !/^[a-zA-Z0-9_\-]+$/.test(payload.sub)) {
    throw new Error('Invalid user subject in token.');
  }

  const keys = await getFirebasePublicKeys();
  const publicKey = keys.get(header.kid);
  if (!publicKey) {
    jwksCache.fetchedAt = 0;
    const refreshed = await getFirebasePublicKeys();
    const retryKey = refreshed.get(header.kid);
    if (!retryKey) {
      throw new Error('Unknown signing key identifier.');
    }
    const validRetry = crypto.verify(
      'RSA-SHA256',
      Buffer.from(`${headerB64}.${payloadB64}`),
      retryKey,
      Buffer.from(signatureB64, 'base64url')
    );
    if (!validRetry) {
      throw new Error('Invalid token signature.');
    }
  } else {
    const valid = crypto.verify(
      'RSA-SHA256',
      Buffer.from(`${headerB64}.${payloadB64}`),
      publicKey,
      Buffer.from(signatureB64, 'base64url')
    );
    if (!valid) {
      throw new Error('Invalid token signature.');
    }
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : undefined,
    emailVerified: payload.email_verified === true,
    name: typeof payload.name === 'string' ? payload.name : undefined,
  };
}

export interface AuthedRequest extends Request {
  user?: VerifiedUser;
}

export async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required. Please sign in with Google.' });
      return;
    }
    const token = authHeader.slice(7).trim();
    if (!token) {
      res.status(401).json({ error: 'Missing bearer token.' });
      return;
    }
    const verified = await verifyFirebaseIdToken(token);
    req.user = verified;
    next();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid authentication token.';
    res.status(401).json({ error: message });
  }
}

export function signMediaPath(uid: string, projectId: string, filename: string, ttlSec = 60 * 60 * 24): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const payload = `${uid}:${projectId}:${filename}:${exp}`;
  const sig = crypto.createHmac('sha256', MEDIA_SIGNING_SECRET).update(payload).digest('base64url');
  return `/api/media/${encodeURIComponent(uid)}/${encodeURIComponent(projectId)}/${encodeURIComponent(filename)}?exp=${exp}&sig=${sig}`;
}

export function verifyMediaSignature(uid: string, projectId: string, filename: string, expRaw: string, sigRaw: string): boolean {
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp <= Math.floor(Date.now() / 1000)) {
    return false;
  }
  const payload = `${uid}:${projectId}:${filename}:${exp}`;
  const expected = crypto.createHmac('sha256', MEDIA_SIGNING_SECRET).update(payload).digest('base64url');
  const a = Buffer.from(expected);
  const b = Buffer.from(sigRaw);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function getFirebaseProjectId(): string {
  return firebaseProjectId;
}
