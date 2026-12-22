import crypto from 'crypto';
import { db } from '../db/index.ts';
import { auditLogs, instituteSettings, notifications } from '../db/schema.ts';
import type { ProfileRecord } from '../middleware/auth.ts';

export async function logAudit(
  actor: ProfileRecord | undefined,
  action: string,
  entityType: string,
  entityId: string | number,
  summary: string,
  metadata?: Record<string, unknown>,
) {
  try {
    await db.insert(auditLogs).values({
      actorId: actor?.id ?? null,
      actorEmail: actor?.email ?? 'system',
      actorRole: actor?.role ?? 'system',
      action,
      entityType,
      entityId: String(entityId),
      summary,
      metadata: metadata ?? {},
    });
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}

export async function pushNotification(
  title: string,
  message: string,
  type: 'info' | 'payment' | 'attendance' | 'certificate' | 'course',
  recipientRole = 'all',
  linkTab = 'home',
) {
  try {
    await db.insert(notifications).values({
      title,
      message,
      type,
      recipientRole,
      linkTab,
    });
  } catch (err) {
    console.error('Notification insert failed:', err);
  }
}

export async function getSettings() {
  const rows = await db.select().from(instituteSettings).limit(1);
  if (rows.length > 0) return rows[0];
  const created = await db.insert(instituteSettings).values({}).returning();
  return created[0];
}

export function addMonthsISO(dateStr: string, months: number): string {
  const d = new Date(dateStr + 'T00:00:00Z');
  if (Number.isNaN(d.getTime())) return dateStr;
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

export function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export function randomCode(prefix: string, len = 6): string {
  const raw = crypto.randomBytes(8).toString('hex').toUpperCase().slice(0, len);
  return `${prefix}-${raw}`;
}

export function computeDurationMetrics(startDate: string, expectedEndDate: string, totalMonths: number) {
  const now = new Date();
  const start = new Date(startDate + 'T00:00:00Z');
  const end = new Date(expectedEndDate + 'T00:00:00Z');
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return { completedMonths: 0, remainingMonths: totalMonths, progressPct: 0, isOverdue: false, isAlmostDone: false };
  }
  const totalMs = Math.max(86400000, end.getTime() - start.getTime());
  const elapsedMs = Math.max(0, now.getTime() - start.getTime());
  const ratio = Math.min(1, elapsedMs / totalMs);
  const progressPct = Math.round(ratio * 100);
  const daysRemaining = Math.ceil((end.getTime() - now.getTime()) / 86400000);
  const completedMonths = Math.min(totalMonths, Math.max(0, Math.round((elapsedMs / (30.44 * 86400000)) * 10) / 10));
  const remainingMonths = Math.max(0, Math.round((daysRemaining / 30.44) * 10) / 10);
  const isOverdue = now.getTime() > end.getTime();
  const isAlmostDone = !isOverdue && daysRemaining <= 35;
  return { completedMonths, remainingMonths, progressPct, isOverdue, isAlmostDone, daysRemaining };
}

export function safeErrorMessage(error: unknown, fallback = 'Database request failed. Please try again.'): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: string }).code;
    if (code === '23505') return 'A record with this unique identifier already exists.';
    if (code === '23503') return 'Referenced record was not found or is still linked.';
  }
  return fallback;
}
