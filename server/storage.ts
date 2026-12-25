import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { signMediaPath } from './auth';

export const STORAGE_ROOT = path.resolve(process.cwd(), 'storage', 'media');
const SAFE_ID_RE = /^[a-zA-Z0-9_\-]{1,128}$/;
const SAFE_FILENAME_RE = /^[a-zA-Z0-9_\-]{1,120}\.[a-zA-Z0-9]{2,8}$/;

export function ensureStorageRoot(): void {
  if (!fs.existsSync(STORAGE_ROOT)) {
    fs.mkdirSync(STORAGE_ROOT, { recursive: true });
  }
}

export function assertSafeId(value: string, label: string): string {
  if (!SAFE_ID_RE.test(value)) {
    throw new Error(`Invalid ${label} identifier.`);
  }
  return value;
}

export function assertSafeFilename(filename: string): string {
  if (!SAFE_FILENAME_RE.test(filename)) {
    throw new Error('Invalid media filename.');
  }
  return filename;
}

export function resolveProjectDir(uid: string, projectId: string): string {
  ensureStorageRoot();
  const safeUid = assertSafeId(uid, 'user');
  const safeProject = assertSafeId(projectId, 'project');
  const resolved = path.resolve(STORAGE_ROOT, safeUid, safeProject);
  if (!resolved.startsWith(STORAGE_ROOT + path.sep)) {
    throw new Error('Access outside storage root is prohibited.');
  }
  if (!fs.existsSync(resolved)) {
    fs.mkdirSync(resolved, { recursive: true });
  }
  return resolved;
}

export function resolveMediaFile(uid: string, projectId: string, filename: string): string {
  const projectDir = resolveProjectDir(uid, projectId);
  const safeFile = assertSafeFilename(filename);
  const resolved = path.resolve(projectDir, safeFile);
  if (!resolved.startsWith(projectDir + path.sep)) {
    throw new Error('Invalid media path.');
  }
  return resolved;
}

export function saveBufferToProjectStorage(
  uid: string,
  projectId: string,
  buffer: Buffer,
  extension: string,
  prefix = 'asset'
): { filename: string; url: string; sizeBytes: number; fullPath: string } {
  const cleanExt = extension.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'bin';
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 24) || 'asset';
  const unique = `${cleanPrefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.${cleanExt}`;
  const fullPath = resolveMediaFile(uid, projectId, unique);
  fs.writeFileSync(fullPath, buffer);
  return {
    filename: unique,
    url: signMediaPath(uid, projectId, unique),
    sizeBytes: buffer.length,
    fullPath,
  };
}

export function parseStorageUrl(url: string): { uid: string; projectId: string; filename: string } | null {
  try {
    const parsed = new URL(url, 'http://localhost');
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length !== 5 || parts[0] !== 'api' || parts[1] !== 'media') {
      return null;
    }
    const uid = decodeURIComponent(parts[2]);
    const projectId = decodeURIComponent(parts[3]);
    const filename = decodeURIComponent(parts[4]);
    if (!SAFE_ID_RE.test(uid) || !SAFE_ID_RE.test(projectId) || !SAFE_FILENAME_RE.test(filename)) {
      return null;
    }
    return { uid, projectId, filename };
  } catch {
    return null;
  }
}

const MIME_MAP: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  srt: 'application/x-subrip',
  txt: 'text/plain; charset=utf-8',
};

export function mimeTypeFromFilename(filename: string): string {
  const ext = path.extname(filename).replace('.', '').toLowerCase();
  return MIME_MAP[ext] || 'application/octet-stream';
}

export function extensionFromMime(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('png')) return 'png';
  if (lower.includes('jpeg') || lower.includes('jpg')) return 'jpg';
  if (lower.includes('webp')) return 'webp';
  if (lower.includes('mp4') && lower.includes('audio')) return 'm4a';
  if (lower.includes('mp4')) return 'mp4';
  if (lower.includes('webm')) return 'webm';
  if (lower.includes('quicktime')) return 'mov';
  if (lower.includes('mpeg') || lower.includes('mp3')) return 'mp3';
  if (lower.includes('wav')) return 'wav';
  if (lower.includes('ogg')) return 'ogg';
  return 'bin';
}
