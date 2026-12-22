import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { count, eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { profiles } from '../db/schema.ts';

export type AppRole = 'super_admin' | 'admin' | 'teacher' | 'staff';

export interface ProfileRecord {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: AppRole;
  phone: string | null;
  avatarUrl: string | null;
  isActive: boolean;
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  profile?: ProfileRecord;
}

export async function syncProfileFromToken(decoded: DecodedIdToken): Promise<ProfileRecord> {
  const uid = decoded.uid;
  const email = decoded.email ?? '';
  const displayName = decoded.name || email.split('@')[0] || 'Institute Member';
  const picture = decoded.picture ?? '';

  const existing = await db.select().from(profiles).where(eq(profiles.uid, uid)).limit(1);
  if (existing.length > 0) {
    const row = existing[0];
    return {
      id: row.id,
      uid: row.uid,
      email: row.email,
      fullName: row.fullName,
      role: row.role as AppRole,
      phone: row.phone,
      avatarUrl: row.avatarUrl || picture,
      isActive: row.isActive,
    };
  }

  // First user or configured SUPER_ADMIN_EMAIL becomes super_admin
  const [{ value: totalProfiles }] = await db.select({ value: count() }).from(profiles);
  const configuredSuperAdmin = (process.env['SUPER_ADMIN_EMAIL'] || '').trim().toLowerCase();
  const initialRole: AppRole =
    totalProfiles === 0 || (configuredSuperAdmin && email.toLowerCase() === configuredSuperAdmin)
      ? 'super_admin'
      : 'staff';

  const inserted = await db
    .insert(profiles)
    .values({
      uid,
      email,
      fullName: displayName,
      role: initialRole,
      avatarUrl: picture,
      isActive: true,
    })
    .onConflictDoUpdate({
      target: profiles.uid,
      set: { email, updatedAt: new Date() },
    })
    .returning();

  const row = inserted[0];
  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    fullName: row.fullName,
    role: row.role as AppRole,
    phone: row.phone,
    avatarUrl: row.avatarUrl,
    isActive: row.isActive,
  };
}

async function getOrCreateWorkspaceProfile(): Promise<ProfileRecord> {
  const uid = 'workspace-admin';
  const existing = await db.select().from(profiles).where(eq(profiles.uid, uid)).limit(1);
  if (existing.length > 0) {
    const row = existing[0];
    return {
      id: row.id,
      uid: row.uid,
      email: row.email,
      fullName: row.fullName,
      role: row.role as AppRole,
      phone: row.phone,
      avatarUrl: row.avatarUrl,
      isActive: row.isActive,
    };
  }
  const inserted = await db
    .insert(profiles)
    .values({
      uid,
      email: 'admin@diamondinstitute.edu',
      fullName: 'Institute Admin',
      role: 'super_admin',
      isActive: true,
    })
    .onConflictDoUpdate({
      target: profiles.uid,
      set: { updatedAt: new Date() },
    })
    .returning();
  const row = inserted[0];
  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    fullName: row.fullName,
    role: row.role as AppRole,
    phone: row.phone,
    avatarUrl: row.avatarUrl,
    isActive: row.isActive,
  };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    try {
      req.profile = await getOrCreateWorkspaceProfile();
      next();
    } catch (error) {
      console.error('Workspace profile error:', error);
      res.status(500).json({ error: 'Unable to initialize institute workspace.' });
    }
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token is empty.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    const profile = await syncProfileFromToken(decoded);
    if (!profile.isActive) {
      res.status(403).json({ error: 'This account has been deactivated by an administrator.' });
      return;
    }
    req.profile = profile;
    next();
  } catch (error) {
    console.error('Auth verification error:', error);
    res.status(401).json({ error: 'Invalid or expired sign-in session. Please sign in again.' });
  }
};

export const requireRole = (...allowed: AppRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    const role = req.profile?.role;
    if (!role || !allowed.includes(role)) {
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
};
