import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db.ts';

export type UserRole = 'admin' | 'guru' | 'siswa' | 'orang_tua';

export interface AuthUser {
  id: number;
  username: string;
  email: string;
  full_name: string;
  role: UserRole;
  avatar_color: string;
  student_id?: number;
  class_id?: number;
  teacher_id?: number;
  child_student_id?: number;
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
}

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

interface TokenPayload {
  uid: number;
  role: UserRole;
  exp: number;
}

export function createSessionToken(userId: number, role: UserRole): string {
  const payload: TokenPayload = {
    uid: userId,
    role,
    exp: Date.now() + 1000 * 60 * 60 * 12, // 12 hours
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!payload.uid || !payload.exp || Date.now() > payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function loadAuthUser(userId: number): AuthUser | null {
  const row = db
    .prepare(
      `SELECT u.id, u.username, u.email, u.full_name, u.role, u.avatar_color, u.is_active,
              s.id AS student_id, s.class_id AS class_id,
              t.id AS teacher_id
       FROM users u
       LEFT JOIN students s ON s.user_id = u.id
       LEFT JOIN teachers t ON t.user_id = u.id
       WHERE u.id = ?`
    )
    .get(userId) as (AuthUser & { is_active: number }) | undefined;

  if (!row || row.is_active !== 1) return null;

  let childStudentId: number | undefined;
  if (row.role === 'orang_tua') {
    const school = db.prepare('SELECT allow_parent_access FROM schools LIMIT 1').get() as
      | { allow_parent_access: number }
      | undefined;
    if (school && school.allow_parent_access !== 1) {
      return null;
    }
    const child = db
      .prepare('SELECT id FROM students WHERE parent_user_id = ? LIMIT 1')
      .get(row.id) as { id: number } | undefined;
    childStudentId = child?.id;
  }

  return {
    id: row.id,
    username: row.username,
    email: row.email,
    full_name: row.full_name,
    role: row.role,
    avatar_color: row.avatar_color,
    student_id: row.student_id ?? undefined,
    class_id: row.class_id ?? undefined,
    teacher_id: row.teacher_id ?? undefined,
    child_student_id: childStudentId,
  };
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesi tidak ditemukan. Silakan masuk terlebih dahulu.' });
    return;
  }
  const token = header.slice(7).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Sesi telah berakhir atau tidak valid. Silakan masuk kembali.' });
    return;
  }
  const user = loadAuthUser(payload.uid);
  if (!user) {
    res.status(401).json({ error: 'Akun tidak aktif atau akses dinonaktifkan.' });
    return;
  }
  req.authUser = user;
  next();
}

export function requireRole(...roles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Autentikasi diperlukan.' });
      return;
    }
    if (!roles.includes(req.authUser.role)) {
      res.status(403).json({ error: 'Anda tidak memiliki izin untuk mengakses fitur ini.' });
      return;
    }
    next();
  };
}

export function logActivity(
  userId: number | null,
  role: string,
  action: string,
  entityType: string,
  entityId: string | number | null,
  details: string
): void {
  try {
    db.prepare(
      `INSERT INTO activity_logs (user_id, role, action, entity_type, entity_id, details)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(userId, role, action, entityType, entityId !== null ? String(entityId) : null, details);
  } catch (err) {
    console.error('Gagal mencatat log aktivitas:', err);
  }
}
