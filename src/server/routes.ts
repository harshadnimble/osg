import crypto from 'crypto';
import express from 'express';
import { and, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  attendance,
  auditLogs,
  batches,
  certificates,
  courseExtensions,
  courses,
  enrollments,
  feeSchedules,
  instituteSettings,
  notifications,
  payments,
  profiles,
  storedFiles,
  students,
  teachers,
} from '../db/schema.ts';
import { requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';
import {
  addMonthsISO,
  computeDurationMetrics,
  getSettings,
  logAudit,
  pushNotification,
  randomCode,
  safeErrorMessage,
  todayISO,
} from './helpers.ts';
import { ensureSeedData } from './seed.ts';

export const apiRouter = express.Router();

// Public health check
apiRouter.get('/health', (_req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

// Public QR Certificate Verification (non-sensitive fields ONLY)
apiRouter.get('/public/verify/:code', async (req, res) => {
  try {
    await ensureSeedData();
    const code = String(req.params.code || '').trim().toUpperCase();
    if (!code || code.length < 4) {
      res.status(400).json({ error: 'Invalid verification code.' });
      return;
    }

    const rows = await db
      .select({
        certificateNumber: certificates.certificateNumber,
        verificationCode: certificates.verificationCode,
        issueDate: certificates.issueDate,
        completionDate: certificates.completionDate,
        grade: certificates.grade,
        status: certificates.status,
        revokedReason: certificates.revokedReason,
        studentName: students.fullName,
        studentCode: students.studentCode,
        courseName: courses.name,
        durationMonths: courses.durationMonths,
      })
      .from(certificates)
      .innerJoin(students, eq(certificates.studentId, students.id))
      .innerJoin(courses, eq(certificates.courseId, courses.id))
      .where(
        or(
          eq(certificates.verificationCode, code),
          eq(certificates.certificateNumber, code),
        ),
      )
      .limit(1);

    if (rows.length === 0) {
      res.status(404).json({ valid: false, error: 'Certificate not found.' });
      return;
    }

    const settings = await getSettings();
    res.json({
      valid: rows[0].status === 'issued',
      certificate: {
        ...rows[0],
        instituteName: settings.instituteName,
      },
    });
  } catch (err) {
    console.error('Public verify error:', err);
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

// All routes below require valid Firebase Auth Bearer token
apiRouter.use(requireAuth);

// --- Profile & Team RBAC ---
apiRouter.get('/me', async (req: AuthRequest, res) => {
  try {
    await ensureSeedData();
    const settings = await getSettings();
    res.json({ profile: req.profile, settings });
  } catch (err) {
    console.error('/me error:', err);
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

apiRouter.get('/profiles', requireRole('super_admin', 'admin'), async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: profiles.id,
        email: profiles.email,
        fullName: profiles.fullName,
        role: profiles.role,
        phone: profiles.phone,
        isActive: profiles.isActive,
        createdAt: profiles.createdAt,
      })
      .from(profiles)
      .orderBy(desc(profiles.createdAt));
    res.json({ profiles: rows });
  } catch (err) {
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

apiRouter.patch('/profiles/:id', requireRole('super_admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid profile id.' });
      return;
    }
    const schema = z.object({
      role: z.enum(['super_admin', 'admin', 'teacher', 'staff']).optional(),
      isActive: z.boolean().optional(),
      fullName: z.string().min(2).max(120).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid input.', details: parsed.error.flatten() });
      return;
    }
    const [updated] = await db
      .update(profiles)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(profiles.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Profile not found.' });
      return;
    }
    await logAudit(req.profile, 'UPDATE_ROLE', 'profile', id, `Updated ${updated.email} role to ${updated.role}`);
    res.json({ profile: updated });
  } catch (err) {
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

// --- Private File Upload & Authenticated Retrieval ---
const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

apiRouter.post('/files', async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      fileName: z.string().min(1).max(180),
      mimeType: z.string().min(1).max(80),
      category: z.enum(['student_photo', 'student_doc', 'payment_proof']),
      dataBase64: z.string().min(10),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid file upload payload.' });
      return;
    }
    if (!ALLOWED_MIMES.has(parsed.data.mimeType)) {
      res.status(400).json({ error: 'Only JPEG, PNG, WebP images or PDF documents are allowed.' });
      return;
    }
    // Strip data URL prefix if present
    const cleaned = parsed.data.dataBase64.replace(/^data:[^;]+;base64,/, '');
    const byteSize = Math.floor((cleaned.length * 3) / 4);
    if (byteSize > 3 * 1024 * 1024) {
      res.status(400).json({ error: 'File exceeds the 3 MB upload limit.' });
      return;
    }
    const id = crypto.randomUUID();
    await db.insert(storedFiles).values({
      id,
      mimeType: parsed.data.mimeType,
      fileName: parsed.data.fileName.replace(/[^\w.\- ()]/g, '_'),
      category: parsed.data.category,
      sizeBytes: byteSize,
      dataBase64: cleaned,
      uploadedBy: req.profile?.id ?? null,
    });
    res.status(201).json({ fileId: id, fileName: parsed.data.fileName, mimeType: parsed.data.mimeType, sizeBytes: byteSize });
  } catch (err) {
    console.error('File upload error:', err);
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

apiRouter.get('/files/:id', async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id || '');
    const rows = await db.select().from(storedFiles).where(eq(storedFiles.id, id)).limit(1);
    if (rows.length === 0) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    const file = rows[0];
    const buffer = Buffer.from(file.dataBase64, 'base64');
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', `inline; filename="${file.fileName}"`);
    res.send(buffer);
  } catch (err) {
    console.error('File read error:', err);
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

// --- Dashboard Summary (Real PostgreSQL Aggregations) ---
apiRouter.get('/dashboard', async (_req, res) => {
  try {
    await ensureSeedData();
    const today = todayISO();

    const [
      allStudents,
      allCourses,
      allBatches,
      allEnrollments,
      allPayments,
      todayAttendanceRows,
      recentAttendanceRows,
      allCertificates,
      unreadNotifs,
    ] = await Promise.all([
      db.select().from(students).orderBy(desc(students.createdAt)),
      db.select().from(courses),
      db.select().from(batches),
      db.select().from(enrollments),
      db.select().from(payments).orderBy(desc(payments.createdAt)),
      db.select().from(attendance).where(eq(attendance.attendanceDate, today)),
      db.select().from(attendance).where(sql`${attendance.attendanceDate} >= ${addMonthsISO(today, 0).slice(0, 8) + '01'}`),
      db.select().from(certificates),
      db.select().from(notifications).orderBy(desc(notifications.createdAt)).limit(8),
    ]);

    const totalStudents = allStudents.length;
    const activeStudents = allStudents.filter((s) => s.status === 'active').length;

    const presentToday = todayAttendanceRows.filter((a) => a.status === 'present' || a.status === 'late').length;
    const todayAttendancePct =
      todayAttendanceRows.length > 0 ? Math.round((presentToday / todayAttendanceRows.length) * 100) : 0;

    // Fee calculations per student
    const paidByStudent = new Map<number, number>();
    for (const p of allPayments) {
      if (p.status === 'verified') {
        paidByStudent.set(p.studentId, (paidByStudent.get(p.studentId) ?? 0) + Number(p.amount));
      }
    }

    let totalBilled = 0;
    let totalVerifiedCollected = 0;
    let pendingFeesTotal = 0;
    const pendingStudentsList: Array<{
      studentId: number;
      studentCode: string;
      fullName: string;
      courseName: string;
      totalFee: number;
      paidAmount: number;
      balance: number;
    }> = [];

    const courseMap = new Map(allCourses.map((c) => [c.id, c]));
    const batchMap = new Map(allBatches.map((b) => [b.id, b]));
    const studentMap = new Map(allStudents.map((s) => [s.id, s]));

    for (const enr of allEnrollments) {
      const fee = Math.max(0, Number(enr.totalFee) - Number(enr.discountAmount));
      const paid = paidByStudent.get(enr.studentId) ?? 0;
      const balance = Math.max(0, fee - paid);
      totalBilled += fee;
      totalVerifiedCollected += Math.min(fee, paid);
      pendingFeesTotal += balance;
      if (balance > 0) {
        const s = studentMap.get(enr.studentId);
        const c = courseMap.get(enr.courseId);
        if (s) {
          pendingStudentsList.push({
            studentId: s.id,
            studentCode: s.studentCode,
            fullName: s.fullName,
            courseName: c?.name ?? 'Course',
            totalFee: fee,
            paidAmount: paid,
            balance,
          });
        }
      }
    }

    pendingStudentsList.sort((a, b) => b.balance - a.balance);

    const pendingVerificationCount = allPayments.filter((p) => p.status === 'pending').length;
    const pendingVerificationAmount = allPayments
      .filter((p) => p.status === 'pending')
      .reduce((acc, p) => acc + Number(p.amount), 0);

    const certificatesIssued = allCertificates.filter((c) => c.status === 'issued').length;

    const upcomingCompletions = allEnrollments
      .filter((e) => e.status === 'active' || e.status === 'overdue')
      .map((e) => {
        const metrics = computeDurationMetrics(e.startDate, e.expectedEndDate, e.totalMonths);
        const s = studentMap.get(e.studentId);
        const c = courseMap.get(e.courseId);
        return {
          enrollmentId: e.id,
          studentId: e.studentId,
          studentName: s?.fullName ?? 'Student',
          courseName: c?.name ?? 'Course',
          expectedEndDate: e.expectedEndDate,
          progressPct: metrics.progressPct,
          isOverdue: metrics.isOverdue,
          daysRemaining: metrics.daysRemaining ?? 0,
        };
      })
      .filter((x) => x.isOverdue || x.daysRemaining <= 60)
      .sort((a, b) => a.daysRemaining - b.daysRemaining)
      .slice(0, 5);

    const recentAdmissions = allStudents.slice(0, 5).map((s) => ({
      id: s.id,
      studentCode: s.studentCode,
      fullName: s.fullName,
      courseName: s.courseId ? courseMap.get(s.courseId)?.name ?? '' : '',
      batchName: s.batchId ? batchMap.get(s.batchId)?.name ?? '' : '',
      admissionDate: s.admissionDate,
      status: s.status,
      photoFileId: s.photoFileId,
    }));

    const recentPayments = allPayments.slice(0, 5).map((p) => ({
      id: p.id,
      receiptNumber: p.receiptNumber,
      studentName: studentMap.get(p.studentId)?.fullName ?? 'Student',
      amount: Number(p.amount),
      method: p.method,
      paymentDate: p.paymentDate,
      status: p.status,
      referenceNumber: p.referenceNumber,
    }));

    // 7-day attendance overview bar series
    const attendanceOverview: Array<{ date: string; label: string; present: number; absent: number; late: number; total: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() - i);
      const iso = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
      const dayRows = recentAttendanceRows.filter((a) => a.attendanceDate === iso);
      attendanceOverview.push({
        date: iso,
        label,
        present: dayRows.filter((a) => a.status === 'present').length,
        late: dayRows.filter((a) => a.status === 'late').length,
        absent: dayRows.filter((a) => a.status === 'absent').length,
        total: dayRows.length,
      });
    }

    res.json({
      stats: {
        totalStudents,
        activeStudents,
        todayAttendancePct,
        todayPresentCount: presentToday,
        todayTotalMarked: todayAttendanceRows.length,
        pendingFeesTotal,
        totalVerifiedCollected,
        totalBilled,
        pendingVerificationCount,
        pendingVerificationAmount,
        certificatesIssued,
      },
      recentAdmissions,
      recentPayments,
      pendingFees: pendingStudentsList.slice(0, 5),
      upcomingCompletions,
      attendanceOverview,
      notifications: unreadNotifs,
    });
  } catch (err) {
    console.error('Dashboard error:', err);
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

// --- Students ---
apiRouter.get('/students', async (req, res) => {
  try {
    await ensureSeedData();
    const q = String(req.query.q || '').trim();
    const statusFilter = String(req.query.status || '').trim();
    const courseFilter = req.query.courseId ? Number(req.query.courseId) : null;
    const batchFilter = req.query.batchId ? Number(req.query.batchId) : null;

    const conditions = [];
    if (q) {
      conditions.push(
        or(
          ilike(students.fullName, `%${q}%`),
          ilike(students.studentCode, `%${q}%`),
          ilike(students.phone, `%${q}%`),
        ),
      );
    }
    if (statusFilter && statusFilter !== 'all') conditions.push(eq(students.status, statusFilter));
    if (courseFilter && Number.isInteger(courseFilter)) conditions.push(eq(students.courseId, courseFilter));
    if (batchFilter && Number.isInteger(batchFilter)) conditions.push(eq(students.batchId, batchFilter));

    const [studentRows, allCourses, allBatches, allEnrollments, allPayments, allAtt] = await Promise.all([
      conditions.length > 0
        ? db.select().from(students).where(and(...conditions)).orderBy(desc(students.createdAt))
        : db.select().from(students).orderBy(desc(students.createdAt)),
      db.select().from(courses),
      db.select().from(batches),
      db.select().from(enrollments),
      db.select().from(payments),
      db.select().from(attendance),
    ]);

    const courseMap = new Map(allCourses.map((c) => [c.id, c]));
    const batchMap = new Map(allBatches.map((b) => [b.id, b]));
    const enrByStudent = new Map(allEnrollments.map((e) => [e.studentId, e]));

    const paidByStudent = new Map<number, number>();
    const pendingByStudent = new Map<number, number>();
    for (const p of allPayments) {
      if (p.status === 'verified') {
        paidByStudent.set(p.studentId, (paidByStudent.get(p.studentId) ?? 0) + Number(p.amount));
      } else if (p.status === 'pending') {
        pendingByStudent.set(p.studentId, (pendingByStudent.get(p.studentId) ?? 0) + Number(p.amount));
      }
    }

    const attTotals = new Map<number, { total: number; present: number }>();
    for (const a of allAtt) {
      const curr = attTotals.get(a.studentId) ?? { total: 0, present: 0 };
      curr.total += 1;
      if (a.status === 'present' || a.status === 'late') curr.present += 1;
      attTotals.set(a.studentId, curr);
    }

    const enriched = studentRows.map((s) => {
      const c = s.courseId ? courseMap.get(s.courseId) : undefined;
      const b = s.batchId ? batchMap.get(s.batchId) : undefined;
      const enr = enrByStudent.get(s.id);
      const totalFee = enr ? Math.max(0, Number(enr.totalFee) - Number(enr.discountAmount)) : Number(c?.totalFee ?? 0);
      const paidAmount = paidByStudent.get(s.id) ?? 0;
      const pendingVerifyAmount = pendingByStudent.get(s.id) ?? 0;
      const balance = Math.max(0, totalFee - paidAmount);
      const feeStatus = balance <= 0 ? 'paid' : pendingVerifyAmount > 0 ? 'verifying' : paidAmount > 0 ? 'partial' : 'unpaid';
      const att = attTotals.get(s.id) ?? { total: 0, present: 0 };
      const attendancePct = att.total > 0 ? Math.round((att.present / att.total) * 100) : 0;
      const progress = enr ? computeDurationMetrics(enr.startDate, enr.expectedEndDate, enr.totalMonths) : null;

      return {
        ...s,
        courseName: c?.name ?? 'Unassigned',
        batchName: b?.name ?? 'Unassigned',
        totalFee,
        paidAmount,
        balance,
        pendingVerifyAmount,
        feeStatus,
        attendancePct,
        progressPct: progress?.progressPct ?? 0,
        courseProgressStatus: enr?.status ?? s.status,
      };
    });

    res.json({ students: enriched });
  } catch (err) {
    console.error('List students error:', err);
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

apiRouter.get('/students/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid student ID.' });
      return;
    }
    const [student] = await db.select().from(students).where(eq(students.id, id)).limit(1);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const [studentEnrollments, studentAttendance, studentPayments, studentSchedules, studentCerts, studentExtensions] =
      await Promise.all([
        db.select().from(enrollments).where(eq(enrollments.studentId, id)).orderBy(desc(enrollments.createdAt)),
        db.select().from(attendance).where(eq(attendance.studentId, id)).orderBy(desc(attendance.attendanceDate)),
        db.select().from(payments).where(eq(payments.studentId, id)).orderBy(desc(payments.createdAt)),
        db.select().from(feeSchedules).where(eq(feeSchedules.studentId, id)).orderBy(feeSchedules.installmentNumber),
        db.select().from(certificates).where(eq(certificates.studentId, id)).orderBy(desc(certificates.createdAt)),
        db.select().from(courseExtensions).where(eq(courseExtensions.studentId, id)).orderBy(desc(courseExtensions.createdAt)),
      ]);

    const course = student.courseId
      ? (await db.select().from(courses).where(eq(courses.id, student.courseId)).limit(1))[0] ?? null
      : null;
    const batch = student.batchId
      ? (await db.select().from(batches).where(eq(batches.id, student.batchId)).limit(1))[0] ?? null
      : null;

    const totalFee = studentEnrollments.reduce((acc, e) => acc + Math.max(0, Number(e.totalFee) - Number(e.discountAmount)), 0);
    const verifiedPaid = studentPayments.filter((p) => p.status === 'verified').reduce((acc, p) => acc + Number(p.amount), 0);
    const pendingPaid = studentPayments.filter((p) => p.status === 'pending').reduce((acc, p) => acc + Number(p.amount), 0);

    const attCount = studentAttendance.length;
    const attPresent = studentAttendance.filter((a) => a.status === 'present' || a.status === 'late').length;
    const attendancePct = attCount > 0 ? Math.round((attPresent / attCount) * 100) : 0;

    res.json({
      student,
      course,
      batch,
      enrollments: studentEnrollments.map((e) => ({
        ...e,
        metrics: computeDurationMetrics(e.startDate, e.expectedEndDate, e.totalMonths),
      })),
      extensions: studentExtensions,
      attendance: studentAttendance,
      attendanceSummary: {
        total: attCount,
        present: studentAttendance.filter((a) => a.status === 'present').length,
        absent: studentAttendance.filter((a) => a.status === 'absent').length,
        late: studentAttendance.filter((a) => a.status === 'late').length,
        leave: studentAttendance.filter((a) => a.status === 'leave').length,
        percentage: attendancePct,
      },
      feeSummary: {
        totalFee,
        verifiedPaid,
        pendingPaid,
        balance: Math.max(0, totalFee - verifiedPaid),
      },
      feeSchedules: studentSchedules,
      payments: studentPayments,
      certificates: studentCerts,
    });
  } catch (err) {
    console.error('Get student error:', err);
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

const studentInputSchema = z.object({
  fullName: z.string().min(2).max(140),
  email: z.string().email().or(z.literal('')).optional(),
  phone: z.string().min(6).max(30),
  parentName: z.string().max(140).optional(),
  parentPhone: z.string().max(30).optional(),
  address: z.string().max(300).optional(),
  dateOfBirth: z.string().max(20).optional(),
  gender: z.string().max(20).optional(),
  admissionDate: z.string().optional(),
  courseId: z.number().int().positive().nullable().optional(),
  batchId: z.number().int().positive().nullable().optional(),
  discountAmount: z.number().min(0).optional(),
  status: z.enum(['active', 'completed', 'on_hold', 'dropped']).optional(),
  notes: z.string().max(600).optional(),
  photoFileId: z.string().nullable().optional(),
  idDocFileId: z.string().nullable().optional(),
  idDocName: z.string().max(180).optional(),
});

apiRouter.post('/students', requireRole('super_admin', 'admin', 'staff'), async (req: AuthRequest, res) => {
  try {
    const parsed = studentInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please fill all required student fields accurately.', details: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    const settings = await getSettings();
    const admDate = d.admissionDate || todayISO();
    const year = admDate.slice(0, 4);
    const [{ cnt }] = await db.select({ cnt: sql<number>`count(*)::int` }).from(students);
    const studentCode = `${settings.studentIdPrefix}-${year}-${String(cnt + 1).padStart(3, '0')}`;

    const [created] = await db
      .insert(students)
      .values({
        studentCode,
        fullName: d.fullName.trim(),
        email: d.email ?? '',
        phone: d.phone.trim(),
        parentName: d.parentName ?? '',
        parentPhone: d.parentPhone ?? '',
        address: d.address ?? '',
        dateOfBirth: d.dateOfBirth ?? '',
        gender: d.gender ?? '',
        admissionDate: admDate,
        courseId: d.courseId ?? null,
        batchId: d.batchId ?? null,
        status: d.status ?? 'active',
        notes: d.notes ?? '',
        photoFileId: d.photoFileId ?? null,
        idDocFileId: d.idDocFileId ?? null,
        idDocName: d.idDocName ?? '',
        createdBy: req.profile?.id ?? null,
      })
      .returning();

    // Auto-create enrollment & fee schedule installments if a course is selected
    if (d.courseId) {
      const [course] = await db.select().from(courses).where(eq(courses.id, d.courseId)).limit(1);
      if (course) {
        const discount = d.discountAmount ?? 0;
        const [enr] = await db
          .insert(enrollments)
          .values({
            studentId: created.id,
            courseId: course.id,
            batchId: d.batchId ?? null,
            startDate: admDate,
            expectedEndDate: addMonthsISO(admDate, course.durationMonths),
            totalMonths: course.durationMonths,
            totalFee: course.totalFee,
            discountAmount: String(discount),
            status: 'active',
          })
          .returning();

        const netFee = Math.max(0, Number(course.totalFee) - discount);
        const instCount = Math.max(1, course.installmentsCount);
        const instAmt = Math.round(netFee / instCount);
        for (let k = 1; k <= instCount; k++) {
          const remainderFix = k === instCount ? netFee - instAmt * (instCount - 1) : instAmt;
          await db.insert(feeSchedules).values({
            enrollmentId: enr.id,
            studentId: created.id,
            installmentNumber: k,
            title: `Installment ${k} of ${instCount}`,
            dueDate: addMonthsISO(admDate, Math.floor(((k - 1) * course.durationMonths) / instCount)),
            amount: String(remainderFix),
            status: 'pending',
          });
        }
      }
    }

    await logAudit(req.profile, 'CREATE_STUDENT', 'student', created.id, `Admitted ${created.fullName} (${created.studentCode})`);
    await pushNotification('New student admitted', `${created.fullName} (${created.studentCode}) has been enrolled.`, 'info', 'all', 'students');
    res.status(201).json({ student: created });
  } catch (err) {
    console.error('Create student error:', err);
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

apiRouter.patch('/students/:id', requireRole('super_admin', 'admin', 'staff'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid student ID.' });
      return;
    }
    const parsed = studentInputSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid update payload.' });
      return;
    }
    const { discountAmount: _disc, ...updateData } = parsed.data;
    const [updated] = await db
      .update(students)
      .set({ ...updateData, updatedAt: new Date() })
      .where(eq(students.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    await logAudit(req.profile, 'UPDATE_STUDENT', 'student', id, `Updated profile for ${updated.fullName}`);
    res.json({ student: updated });
  } catch (err) {
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

apiRouter.delete('/students/:id', requireRole('super_admin', 'admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    await db.update(students).set({ status: 'dropped', updatedAt: new Date() }).where(eq(students.id, id));
    await logAudit(req.profile, 'ARCHIVE_STUDENT', 'student', id, `Marked student #${id} as dropped`);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

// --- Teachers ---
apiRouter.get('/teachers', async (_req, res) => {
  try {
    await ensureSeedData();
    const rows = await db.select().from(teachers).orderBy(desc(teachers.createdAt));
    res.json({ teachers: rows });
  } catch (err) {
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

apiRouter.post('/teachers', requireRole('super_admin', 'admin'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      fullName: z.string().min(2).max(120),
      email: z.string().email().or(z.literal('')).optional(),
      phone: z.string().min(6).max(30),
      specialization: z.string().max(160).optional(),
      qualification: z.string().max(160).optional(),
      joiningDate: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid teacher details.' });
      return;
    }
    const [{ cnt }] = await db.select({ cnt: sql<number>`count(*)::int` }).from(teachers);
    const [created] = await db
      .insert(teachers)
      .values({
        employeeCode: `FAC-${String(101 + cnt)}`,
        fullName: parsed.data.fullName.trim(),
        email: parsed.data.email ?? '',
        phone: parsed.data.phone.trim(),
        specialization: parsed.data.specialization ?? '',
        qualification: parsed.data.qualification ?? '',
        joiningDate: parsed.data.joiningDate || todayISO(),
      })
      .returning();
    await logAudit(req.profile, 'CREATE_TEACHER', 'teacher', created.id, `Added faculty ${created.fullName}`);
    res.status(201).json({ teacher: created });
  } catch (err) {
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

// --- Courses & Duration Tracking ---
apiRouter.get('/courses', async (_req, res) => {
  try {
    await ensureSeedData();
    const [courseRows, teacherRows, batchRows, studentRows] = await Promise.all([
      db.select().from(courses).orderBy(desc(courses.createdAt)),
      db.select().from(teachers),
      db.select().from(batches),
      db.select().from(students),
    ]);
    const tMap = new Map(teacherRows.map((t) => [t.id, t.fullName]));
    const enriched = courseRows.map((c) => ({
      ...c,
      totalFeeNum: Number(c.totalFee),
      teacherName: c.teacherId ? tMap.get(c.teacherId) ?? '' : '',
      batchCount: batchRows.filter((b) => b.courseId === c.id).length,
      studentCount: studentRows.filter((s) => s.courseId === c.id).length,
    }));
    res.json({ courses: enriched });
  } catch (err) {
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

apiRouter.post('/courses', requireRole('super_admin', 'admin'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      name: z.string().min(2).max(160),
      category: z.string().max(60).optional(),
      description: z.string().max(500).optional(),
      durationMonths: z.number().int().min(1).max(60),
      totalFee: z.number().min(0),
      installmentsCount: z.number().int().min(1).max(24).optional(),
      teacherId: z.number().int().positive().nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid course details.' });
      return;
    }
    const [created] = await db
      .insert(courses)
      .values({
        code: randomCode('CRS', 4),
        name: parsed.data.name.trim(),
        category: parsed.data.category ?? 'Diploma',
        description: parsed.data.description ?? '',
        durationMonths: parsed.data.durationMonths,
        totalFee: String(parsed.data.totalFee),
        installmentsCount: parsed.data.installmentsCount ?? 3,
        teacherId: parsed.data.teacherId ?? null,
      })
      .returning();
    await logAudit(req.profile, 'CREATE_COURSE', 'course', created.id, `Created course ${created.name}`);
    res.status(201).json({ course: created });
  } catch (err) {
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

apiRouter.patch('/courses/:id', requireRole('super_admin', 'admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const schema = z.object({
      name: z.string().min(2).max(160).optional(),
      category: z.string().max(60).optional(),
      description: z.string().max(500).optional(),
      durationMonths: z.number().int().min(1).max(60).optional(),
      totalFee: z.number().min(0).optional(),
      installmentsCount: z.number().int().min(1).max(24).optional(),
      teacherId: z.number().int().positive().nullable().optional(),
      status: z.enum(['active', 'archived']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid course update payload.' });
      return;
    }
    const updateValues: Record<string, unknown> = { ...parsed.data };
    if (parsed.data.totalFee !== undefined) updateValues.totalFee = String(parsed.data.totalFee);
    const [updated] = await db.update(courses).set(updateValues).where(eq(courses.id, id)).returning();
    if (!updated) {
      res.status(404).json({ error: 'Course not found.' });
      return;
    }
    await logAudit(req.profile, 'UPDATE_COURSE', 'course', id, `Updated course ${updated.name}`);
    res.json({ course: updated });
  } catch (err) {
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

// --- Batches ---
apiRouter.get('/batches', async (_req, res) => {
  try {
    await ensureSeedData();
    const [batchRows, courseRows, teacherRows, studentRows] = await Promise.all([
      db.select().from(batches).orderBy(desc(batches.createdAt)),
      db.select().from(courses),
      db.select().from(teachers),
      db.select().from(students),
    ]);
    const cMap = new Map(courseRows.map((c) => [c.id, c]));
    const tMap = new Map(teacherRows.map((t) => [t.id, t]));
    const enriched = batchRows.map((b) => ({
      ...b,
      courseName: cMap.get(b.courseId)?.name ?? '',
      teacherName: b.teacherId ? tMap.get(b.teacherId)?.fullName ?? '' : '',
      studentCount: studentRows.filter((s) => s.batchId === b.id && s.status !== 'dropped').length,
    }));
    res.json({ batches: enriched });
  } catch (err) {
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

apiRouter.post('/batches', requireRole('super_admin', 'admin'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      name: z.string().min(2).max(140),
      courseId: z.number().int().positive(),
      teacherId: z.number().int().positive().nullable().optional(),
      startDate: z.string().min(8),
      scheduleDays: z.string().max(120).optional(),
      startTime: z.string().max(20).optional(),
      endTime: z.string().max(20).optional(),
      room: z.string().max(60).optional(),
      capacity: z.number().int().min(1).max(500).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid batch details.' });
      return;
    }
    const [course] = await db.select().from(courses).where(eq(courses.id, parsed.data.courseId)).limit(1);
    if (!course) {
      res.status(404).json({ error: 'Selected course not found.' });
      return;
    }
    const [created] = await db
      .insert(batches)
      .values({
        code: randomCode('BCH', 4),
        name: parsed.data.name.trim(),
        courseId: course.id,
        teacherId: parsed.data.teacherId ?? null,
        startDate: parsed.data.startDate,
        expectedEndDate: addMonthsISO(parsed.data.startDate, course.durationMonths),
        scheduleDays: parsed.data.scheduleDays ?? 'Mon, Wed, Fri',
        startTime: parsed.data.startTime ?? '09:30',
        endTime: parsed.data.endTime ?? '11:30',
        room: parsed.data.room ?? 'Room 1',
        capacity: parsed.data.capacity ?? 25,
      })
      .returning();
    await logAudit(req.profile, 'CREATE_BATCH', 'batch', created.id, `Created batch ${created.name}`);
    res.status(201).json({ batch: created });
  } catch (err) {
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

// --- Course Duration Tracker & Extensions ---
apiRouter.get('/enrollments/tracker', async (req, res) => {
  try {
    await ensureSeedData();
    const filter = String(req.query.filter || 'all');
    const [enrRows, studentRows, courseRows, batchRows, extRows] = await Promise.all([
      db.select().from(enrollments).orderBy(desc(enrollments.createdAt)),
      db.select().from(students),
      db.select().from(courses),
      db.select().from(batches),
      db.select().from(courseExtensions).orderBy(desc(courseExtensions.createdAt)),
    ]);

    const sMap = new Map(studentRows.map((s) => [s.id, s]));
    const cMap = new Map(courseRows.map((c) => [c.id, c]));
    const bMap = new Map(batchRows.map((b) => [b.id, b]));

    let list = enrRows.map((e) => {
      const m = computeDurationMetrics(e.startDate, e.expectedEndDate, e.totalMonths);
      const effectiveStatus = e.status === 'completed' ? 'completed' : m.isOverdue ? 'overdue' : m.isAlmostDone ? 'almost' : 'active';
      return {
        ...e,
        studentName: sMap.get(e.studentId)?.fullName ?? 'Student',
        studentCode: sMap.get(e.studentId)?.studentCode ?? '',
        courseName: cMap.get(e.courseId)?.name ?? 'Course',
        batchName: e.batchId ? bMap.get(e.batchId)?.name ?? '' : '',
        ...m,
        effectiveStatus,
        extensions: extRows.filter((x) => x.enrollmentId === e.id),
      };
    });

    if (filter !== 'all') {
      list = list.filter((item) => item.effectiveStatus === filter);
    }

    res.json({ enrollments: list });
  } catch (err) {
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

apiRouter.post('/enrollments/:id/extend', requireRole('super_admin', 'admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const schema = z.object({
      extraMonths: z.number().int().min(1).max(24),
      reason: z.string().min(3).max(300),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide extension months and reason.' });
      return;
    }
    const [enr] = await db.select().from(enrollments).where(eq(enrollments.id, id)).limit(1);
    if (!enr) {
      res.status(404).json({ error: 'Enrollment not found.' });
      return;
    }
    const newEnd = addMonthsISO(enr.expectedEndDate, parsed.data.extraMonths);
    await db.insert(courseExtensions).values({
      enrollmentId: enr.id,
      studentId: enr.studentId,
      previousEndDate: enr.expectedEndDate,
      newEndDate: newEnd,
      extraMonths: parsed.data.extraMonths,
      reason: parsed.data.reason.trim(),
      approvedBy: req.profile?.id ?? null,
    });
    const [updated] = await db
      .update(enrollments)
      .set({
        expectedEndDate: newEnd,
        totalMonths: enr.totalMonths + parsed.data.extraMonths,
        status: 'active',
        updatedAt: new Date(),
      })
      .where(eq(enrollments.id, id))
      .returning();
    await logAudit(req.profile, 'EXTEND_COURSE', 'enrollment', id, `Extended course by ${parsed.data.extraMonths} month(s): ${parsed.data.reason}`);
    res.json({ enrollment: updated });
  } catch (err) {
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

apiRouter.post('/enrollments/:id/complete', requireRole('super_admin', 'admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const today = todayISO();
    const [updated] = await db
      .update(enrollments)
      .set({ status: 'completed', actualEndDate: today, updatedAt: new Date() })
      .where(eq(enrollments.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Enrollment not found.' });
      return;
    }
    await db.update(students).set({ status: 'completed', updatedAt: new Date() }).where(eq(students.id, updated.studentId));
    await logAudit(req.profile, 'COMPLETE_COURSE', 'enrollment', id, `Marked enrollment #${id} completed`);
    res.json({ enrollment: updated });
  } catch (err) {
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

// --- Attendance (One-tap, Bulk, Duplicate Prevention, Monthly Calendar) ---
apiRouter.get('/attendance', async (req, res) => {
  try {
    await ensureSeedData();
    const batchId = Number(req.query.batchId);
    const date = String(req.query.date || todayISO());
    if (!Number.isInteger(batchId) || batchId <= 0) {
      res.status(400).json({ error: 'Select a valid batch.' });
      return;
    }

    const [batchStudents, dayRecords, allBatchRecords] = await Promise.all([
      db.select().from(students).where(and(eq(students.batchId, batchId), sql`${students.status} != 'dropped'`)),
      db.select().from(attendance).where(and(eq(attendance.batchId, batchId), eq(attendance.attendanceDate, date))),
      db.select().from(attendance).where(eq(attendance.batchId, batchId)),
    ]);

    const dayMap = new Map(dayRecords.map((r) => [r.studentId, r]));
    const rows = batchStudents.map((s) => {
      const sAll = allBatchRecords.filter((r) => r.studentId === s.id);
      const sPresent = sAll.filter((r) => r.status === 'present' || r.status === 'late').length;
      const pct = sAll.length > 0 ? Math.round((sPresent / sAll.length) * 100) : 0;
      const rec = dayMap.get(s.id);
      return {
        studentId: s.id,
        studentCode: s.studentCode,
        fullName: s.fullName,
        photoFileId: s.photoFileId,
        attendancePct: pct,
        status: rec?.status ?? null,
        remarks: rec?.remarks ?? '',
        alreadyMarked: Boolean(rec),
      };
    });

    res.json({ batchId, date, alreadySavedCount: dayRecords.length, rows });
  } catch (err) {
    console.error('Get attendance error:', err);
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

apiRouter.get('/attendance/calendar', async (req, res) => {
  try {
    const batchId = Number(req.query.batchId);
    const month = String(req.query.month || todayISO().slice(0, 7)); // YYYY-MM
    if (!Number.isInteger(batchId) || !/^\d{4}-\d{2}$/.test(month)) {
      res.status(400).json({ error: 'Invalid batch or month.' });
      return;
    }
    const rows = await db
      .select()
      .from(attendance)
      .where(and(eq(attendance.batchId, batchId), sql`${attendance.attendanceDate} LIKE ${month + '%'}`));

    const byDate = new Map<string, { present: number; absent: number; late: number; leave: number; total: number }>();
    for (const r of rows) {
      const curr = byDate.get(r.attendanceDate) ?? { present: 0, absent: 0, late: 0, leave: 0, total: 0 };
      if (r.status === 'present') curr.present++;
      else if (r.status === 'absent') curr.absent++;
      else if (r.status === 'late') curr.late++;
      else if (r.status === 'leave') curr.leave++;
      curr.total++;
      byDate.set(r.attendanceDate, curr);
    }
    const days = Array.from(byDate.entries()).map(([date, stats]) => ({ date, ...stats }));
    res.json({ month, batchId, days });
  } catch (err) {
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

apiRouter.post('/attendance/bulk', requireRole('super_admin', 'admin', 'teacher', 'staff'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      batchId: z.number().int().positive(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      allowEdit: z.boolean().optional(),
      entries: z.array(
        z.object({
          studentId: z.number().int().positive(),
          status: z.enum(['present', 'absent', 'late', 'leave']),
          remarks: z.string().max(200).optional(),
        }),
      ).min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid attendance submission.' });
      return;
    }

    const existing = await db
      .select()
      .from(attendance)
      .where(and(eq(attendance.batchId, parsed.data.batchId), eq(attendance.attendanceDate, parsed.data.date)));

    const canEditExisting = req.profile?.role === 'super_admin' || req.profile?.role === 'admin' || req.profile?.role === 'teacher';
    if (existing.length > 0 && parsed.data.allowEdit && !canEditExisting) {
      res.status(403).json({ error: 'Only admins or teachers can modify saved attendance.' });
      return;
    }

    let insertedCount = 0;
    let updatedCount = 0;
    for (const item of parsed.data.entries) {
      const match = existing.find((e) => e.studentId === item.studentId);
      if (match) {
        if (parsed.data.allowEdit && canEditExisting) {
          await db
            .update(attendance)
            .set({
              status: item.status,
              remarks: item.remarks ?? '',
              updatedBy: req.profile?.id ?? null,
              updatedAt: new Date(),
            })
            .where(eq(attendance.id, match.id));
          updatedCount++;
        }
      } else {
        await db
          .insert(attendance)
          .values({
            studentId: item.studentId,
            batchId: parsed.data.batchId,
            attendanceDate: parsed.data.date,
            status: item.status,
            remarks: item.remarks ?? '',
            markedBy: req.profile?.id ?? null,
          })
          .onConflictDoNothing();
        insertedCount++;
      }
    }

    await logAudit(
      req.profile,
      updatedCount > 0 ? 'EDIT_ATTENDANCE' : 'MARK_ATTENDANCE',
      'batch',
      parsed.data.batchId,
      `Saved attendance for ${parsed.data.date}: ${insertedCount} added, ${updatedCount} updated`,
    );

    res.json({ ok: true, insertedCount, updatedCount });
  } catch (err) {
    console.error('Bulk attendance error:', err);
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

// --- Fees & Manual Payments + Admin Verification ---
apiRouter.get('/payments', async (req, res) => {
  try {
    await ensureSeedData();
    const statusFilter = String(req.query.status || 'all');
    const studentFilter = req.query.studentId ? Number(req.query.studentId) : null;

    const conditions = [];
    if (statusFilter !== 'all') conditions.push(eq(payments.status, statusFilter));
    if (studentFilter && Number.isInteger(studentFilter)) conditions.push(eq(payments.studentId, studentFilter));

    const [paymentRows, studentRows, courseRows, enrRows, profileRows] = await Promise.all([
      conditions.length > 0
        ? db.select().from(payments).where(and(...conditions)).orderBy(desc(payments.createdAt))
        : db.select().from(payments).orderBy(desc(payments.createdAt)),
      db.select().from(students),
      db.select().from(courses),
      db.select().from(enrollments),
      db.select({ id: profiles.id, fullName: profiles.fullName }).from(profiles),
    ]);

    const sMap = new Map(studentRows.map((s) => [s.id, s]));
    const cMap = new Map(courseRows.map((c) => [c.id, c]));
    const pMap = new Map(profileRows.map((p) => [p.id, p.fullName]));

    const enriched = paymentRows.map((p) => {
      const s = sMap.get(p.studentId);
      const c = s?.courseId ? cMap.get(s.courseId) : undefined;
      return {
        ...p,
        amountNum: Number(p.amount),
        studentName: s?.fullName ?? 'Student',
        studentCode: s?.studentCode ?? '',
        studentPhone: s?.phone ?? '',
        courseName: c?.name ?? 'Course',
        verifiedByName: p.verifiedBy ? pMap.get(p.verifiedBy) ?? 'Admin' : '',
        submittedByName: p.submittedBy ? pMap.get(p.submittedBy) ?? 'Staff' : '',
      };
    });

    // Overall financial totals
    const allPayments = await db.select().from(payments);
    const verifiedTotal = allPayments.filter((p) => p.status === 'verified').reduce((a, b) => a + Number(b.amount), 0);
    const pendingTotal = allPayments.filter((p) => p.status === 'pending').reduce((a, b) => a + Number(b.amount), 0);
    const pendingCount = allPayments.filter((p) => p.status === 'pending').length;
    const billedTotal = enrRows.reduce((a, e) => a + Math.max(0, Number(e.totalFee) - Number(e.discountAmount)), 0);

    res.json({
      payments: enriched,
      summary: {
        billedTotal,
        verifiedTotal,
        pendingTotal,
        pendingCount,
        outstandingTotal: Math.max(0, billedTotal - verifiedTotal),
      },
    });
  } catch (err) {
    console.error('List payments error:', err);
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

apiRouter.post('/payments', requireRole('super_admin', 'admin', 'staff'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      studentId: z.number().int().positive(),
      amount: z.number().positive(),
      method: z.enum(['upi', 'cash', 'bank_transfer']),
      paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      referenceNumber: z.string().max(120).optional(),
      screenshotFileId: z.string().nullable().optional(),
      notes: z.string().max(400).optional(),
      feeScheduleId: z.number().int().positive().nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payment details. Amount must be greater than zero.' });
      return;
    }

    const refClean = (parsed.data.referenceNumber ?? '').trim().toUpperCase();
    // Prevent duplicate non-empty reference numbers (UPI UTR / bank transfer)
    if (refClean && (parsed.data.method === 'upi' || parsed.data.method === 'bank_transfer')) {
      const dup = await db
        .select({ id: payments.id })
        .from(payments)
        .where(and(eq(payments.referenceNumber, refClean), sql`${payments.status} != 'rejected'`))
        .limit(1);
      if (dup.length > 0) {
        res.status(409).json({ error: `Duplicate payment reference (${refClean}) already exists.` });
        return;
      }
    }

    const [student] = await db.select().from(students).where(eq(students.id, parsed.data.studentId)).limit(1);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const [enr] = await db.select().from(enrollments).where(eq(enrollments.studentId, student.id)).limit(1);
    const settings = await getSettings();
    const [{ cnt }] = await db.select({ cnt: sql<number>`count(*)::int` }).from(payments);
    const year = parsed.data.paymentDate.slice(0, 4);
    const receiptNumber = `${settings.receiptPrefix}-${year}-${String(cnt + 1).padStart(3, '0')}`;

    const [created] = await db
      .insert(payments)
      .values({
        receiptNumber,
        studentId: student.id,
        enrollmentId: enr?.id ?? null,
        feeScheduleId: parsed.data.feeScheduleId ?? null,
        amount: String(parsed.data.amount),
        method: parsed.data.method,
        paymentDate: parsed.data.paymentDate,
        referenceNumber: refClean,
        screenshotFileId: parsed.data.screenshotFileId ?? null,
        notes: parsed.data.notes ?? '',
        status: 'pending', // Always enters pending verification queue
        submittedBy: req.profile?.id ?? null,
      })
      .returning();

    await logAudit(
      req.profile,
      'SUBMIT_PAYMENT',
      'payment',
      created.id,
      `Submitted ${parsed.data.method.toUpperCase()} payment of ${settings.currencySymbol}${parsed.data.amount} for ${student.fullName} (pending verification)`,
    );
    await pushNotification(
      'Payment verification needed',
      `${student.fullName} · ${settings.currencySymbol}${parsed.data.amount} via ${parsed.data.method.toUpperCase()}`,
      'payment',
      'admin',
      'fees',
    );
    res.status(201).json({ payment: created });
  } catch (err) {
    console.error('Create payment error:', err);
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

// Strict Admin/Super Admin only verification route
apiRouter.post('/payments/:id/verify', requireRole('super_admin', 'admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const schema = z.object({
      decision: z.enum(['verified', 'rejected']),
      rejectionReason: z.string().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid verification decision.' });
      return;
    }
    if (parsed.data.decision === 'rejected' && !parsed.data.rejectionReason?.trim()) {
      res.status(400).json({ error: 'Please provide a rejection reason.' });
      return;
    }

    const [existing] = await db.select().from(payments).where(eq(payments.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Payment record not found.' });
      return;
    }
    if (existing.status !== 'pending') {
      res.status(409).json({ error: `Payment has already been ${existing.status}.` });
      return;
    }

    const [updated] = await db
      .update(payments)
      .set({
        status: parsed.data.decision,
        rejectionReason: parsed.data.decision === 'rejected' ? parsed.data.rejectionReason!.trim() : '',
        verifiedBy: req.profile?.id ?? null,
        verifiedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(payments.id, id))
      .returning();

    // Update student fee schedule statuses when verified
    if (parsed.data.decision === 'verified') {
      const [allVerified, schedules] = await Promise.all([
        db.select().from(payments).where(and(eq(payments.studentId, existing.studentId), eq(payments.status, 'verified'))),
        db.select().from(feeSchedules).where(eq(feeSchedules.studentId, existing.studentId)).orderBy(feeSchedules.installmentNumber),
      ]);
      let pool = allVerified.reduce((acc, p) => acc + Number(p.amount), 0);
      const today = todayISO();
      for (const sch of schedules) {
        const amt = Number(sch.amount);
        let newStatus = 'pending';
        if (pool >= amt) {
          newStatus = 'paid';
          pool -= amt;
        } else if (pool > 0) {
          newStatus = 'partial';
          pool = 0;
        } else if (sch.dueDate < today) {
          newStatus = 'overdue';
        }
        await db.update(feeSchedules).set({ status: newStatus }).where(eq(feeSchedules.id, sch.id));
      }
    }

    await logAudit(
      req.profile,
      parsed.data.decision === 'verified' ? 'APPROVE_PAYMENT' : 'REJECT_PAYMENT',
      'payment',
      id,
      `${parsed.data.decision === 'verified' ? 'Approved' : 'Rejected'} receipt ${existing.receiptNumber} (${existing.amount})`,
      { rejectionReason: parsed.data.rejectionReason ?? null },
    );

    res.json({ payment: updated });
  } catch (err) {
    console.error('Verify payment error:', err);
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

// --- Certificates ---
apiRouter.get('/certificates', async (_req, res) => {
  try {
    await ensureSeedData();
    const [certRows, studentRows, courseRows] = await Promise.all([
      db.select().from(certificates).orderBy(desc(certificates.createdAt)),
      db.select().from(students),
      db.select().from(courses),
    ]);
    const sMap = new Map(studentRows.map((s) => [s.id, s]));
    const cMap = new Map(courseRows.map((c) => [c.id, c]));
    const enriched = certRows.map((cert) => ({
      ...cert,
      studentName: sMap.get(cert.studentId)?.fullName ?? 'Student',
      studentCode: sMap.get(cert.studentId)?.studentCode ?? '',
      courseName: cMap.get(cert.courseId)?.name ?? 'Course',
      durationMonths: cMap.get(cert.courseId)?.durationMonths ?? 0,
    }));
    res.json({ certificates: enriched });
  } catch (err) {
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

apiRouter.get('/certificates/eligibility/:studentId', async (req, res) => {
  try {
    const studentId = Number(req.params.studentId);
    const [student] = await db.select().from(students).where(eq(students.id, studentId)).limit(1);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const settings = await getSettings();
    const [enrs, pays, atts, existingCerts] = await Promise.all([
      db.select().from(enrollments).where(eq(enrollments.studentId, studentId)),
      db.select().from(payments).where(and(eq(payments.studentId, studentId), eq(payments.status, 'verified'))),
      db.select().from(attendance).where(eq(attendance.studentId, studentId)),
      db.select().from(certificates).where(and(eq(certificates.studentId, studentId), eq(certificates.status, 'issued'))),
    ]);

    const totalFee = enrs.reduce((a, e) => a + Math.max(0, Number(e.totalFee) - Number(e.discountAmount)), 0);
    const verifiedPaid = pays.reduce((a, p) => a + Number(p.amount), 0);
    const feeBalance = Math.max(0, totalFee - verifiedPaid);
    const attPresent = atts.filter((a) => a.status === 'present' || a.status === 'late').length;
    const attendancePct = atts.length > 0 ? Math.round((attPresent / atts.length) * 100) : 0;

    const feeCleared = feeBalance <= 0;
    const attendanceMet = attendancePct >= settings.minAttendanceForCert;
    const alreadyIssued = existingCerts.length > 0;

    res.json({
      studentId,
      studentName: student.fullName,
      courseId: student.courseId,
      attendancePct,
      minAttendanceRequired: settings.minAttendanceForCert,
      attendanceMet,
      totalFee,
      verifiedPaid,
      feeBalance,
      feeCleared,
      alreadyIssued,
      eligible: feeCleared && attendanceMet,
    });
  } catch (err) {
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

apiRouter.post('/certificates', requireRole('super_admin', 'admin'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      studentId: z.number().int().positive(),
      courseId: z.number().int().positive(),
      completionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      grade: z.string().min(1).max(20),
      remarks: z.string().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid certificate payload.' });
      return;
    }
    const settings = await getSettings();
    const [{ cnt }] = await db.select({ cnt: sql<number>`count(*)::int` }).from(certificates);
    const year = parsed.data.completionDate.slice(0, 4);
    const certificateNumber = `${settings.certificatePrefix}-${year}-${String(cnt + 1).padStart(4, '0')}`;
    const verificationCode = randomCode('VRF', 8);

    const [enr] = await db.select().from(enrollments).where(eq(enrollments.studentId, parsed.data.studentId)).limit(1);
    const [created] = await db
      .insert(certificates)
      .values({
        certificateNumber,
        verificationCode,
        studentId: parsed.data.studentId,
        courseId: parsed.data.courseId,
        enrollmentId: enr?.id ?? null,
        issueDate: todayISO(),
        completionDate: parsed.data.completionDate,
        grade: parsed.data.grade.trim(),
        remarks: parsed.data.remarks ?? '',
        issuedBy: req.profile?.id ?? null,
      })
      .returning();

    await logAudit(req.profile, 'ISSUE_CERTIFICATE', 'certificate', created.id, `Issued certificate ${certificateNumber}`);
    await pushNotification('Certificate issued', `Certificate ${certificateNumber} generated and ready for download.`, 'certificate', 'all', 'certificates');
    res.status(201).json({ certificate: created });
  } catch (err) {
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

apiRouter.post('/certificates/:id/revoke', requireRole('super_admin', 'admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const schema = z.object({ reason: z.string().min(3).max(300) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a reason for revoking this certificate.' });
      return;
    }
    const [updated] = await db
      .update(certificates)
      .set({ status: 'revoked', revokedReason: parsed.data.reason.trim(), revokedAt: new Date() })
      .where(eq(certificates.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Certificate not found.' });
      return;
    }
    await logAudit(req.profile, 'REVOKE_CERTIFICATE', 'certificate', id, `Revoked ${updated.certificateNumber}: ${parsed.data.reason}`);
    res.json({ certificate: updated });
  } catch (err) {
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

// --- Reports Data Endpoints ---
apiRouter.get('/reports/:type', async (req, res) => {
  try {
    await ensureSeedData();
    const type = String(req.params.type);
    const [allStudents, allCourses, allBatches, allEnrollments, allPayments, allAttendance, allCerts] = await Promise.all([
      db.select().from(students),
      db.select().from(courses),
      db.select().from(batches),
      db.select().from(enrollments),
      db.select().from(payments),
      db.select().from(attendance),
      db.select().from(certificates),
    ]);
    const sMap = new Map(allStudents.map((s) => [s.id, s]));
    const cMap = new Map(allCourses.map((c) => [c.id, c]));
    const bMap = new Map(allBatches.map((b) => [b.id, b]));

    if (type === 'students') {
      res.json({
        title: 'Student Directory Report',
        columns: ['Student ID', 'Name', 'Phone', 'Course', 'Batch', 'Admission Date', 'Status'],
        rows: allStudents.map((s) => [
          s.studentCode,
          s.fullName,
          s.phone,
          s.courseId ? cMap.get(s.courseId)?.name ?? '' : '',
          s.batchId ? bMap.get(s.batchId)?.name ?? '' : '',
          s.admissionDate,
          s.status,
        ]),
      });
      return;
    }

    if (type === 'attendance') {
      const rows = allStudents.map((s) => {
        const logs = allAttendance.filter((a) => a.studentId === s.id);
        const present = logs.filter((a) => a.status === 'present').length;
        const late = logs.filter((a) => a.status === 'late').length;
        const absent = logs.filter((a) => a.status === 'absent').length;
        const leave = logs.filter((a) => a.status === 'leave').length;
        const pct = logs.length > 0 ? Math.round(((present + late) / logs.length) * 100) : 0;
        return [s.studentCode, s.fullName, s.batchId ? bMap.get(s.batchId)?.name ?? '' : '', present, late, absent, leave, `${pct}%`];
      });
      res.json({
        title: 'Attendance Summary Report',
        columns: ['Student ID', 'Name', 'Batch', 'Present', 'Late', 'Absent', 'Leave', 'Attendance %'],
        rows,
      });
      return;
    }

    if (type === 'fees') {
      res.json({
        title: 'Verified & Submitted Fee Report',
        columns: ['Receipt', 'Date', 'Student', 'Method', 'Reference', 'Amount', 'Status'],
        rows: allPayments.map((p) => [
          p.receiptNumber,
          p.paymentDate,
          sMap.get(p.studentId)?.fullName ?? '',
          p.method.toUpperCase(),
          p.referenceNumber || '-',
          Number(p.amount),
          p.status,
        ]),
      });
      return;
    }

    if (type === 'pending-payments') {
      const paidBy = new Map<number, number>();
      for (const p of allPayments) {
        if (p.status === 'verified') paidBy.set(p.studentId, (paidBy.get(p.studentId) ?? 0) + Number(p.amount));
      }
      const rows = allEnrollments
        .map((e) => {
          const net = Math.max(0, Number(e.totalFee) - Number(e.discountAmount));
          const paid = paidBy.get(e.studentId) ?? 0;
          const bal = Math.max(0, net - paid);
          if (bal <= 0) return null;
          return [
            sMap.get(e.studentId)?.studentCode ?? '',
            sMap.get(e.studentId)?.fullName ?? '',
            cMap.get(e.courseId)?.name ?? '',
            net,
            paid,
            bal,
          ];
        })
        .filter((x): x is (string | number)[] => x !== null);
      res.json({
        title: 'Pending Fee Balances Report',
        columns: ['Student ID', 'Student', 'Course', 'Total Fee', 'Verified Paid', 'Balance Due'],
        rows,
      });
      return;
    }

    if (type === 'courses') {
      res.json({
        title: 'Course Completion & Duration Report',
        columns: ['Student ID', 'Student', 'Course', 'Start Date', 'Expected End', 'Months', 'Progress %', 'Status'],
        rows: allEnrollments.map((e) => {
          const m = computeDurationMetrics(e.startDate, e.expectedEndDate, e.totalMonths);
          return [
            sMap.get(e.studentId)?.studentCode ?? '',
            sMap.get(e.studentId)?.fullName ?? '',
            cMap.get(e.courseId)?.name ?? '',
            e.startDate,
            e.expectedEndDate,
            e.totalMonths,
            `${m.progressPct}%`,
            e.status === 'completed' ? 'completed' : m.isOverdue ? 'overdue' : 'active',
          ];
        }),
      });
      return;
    }

    if (type === 'certificates') {
      res.json({
        title: 'Certificates Issued Report',
        columns: ['Certificate No', 'Verification Code', 'Student', 'Course', 'Grade', 'Issue Date', 'Status'],
        rows: allCerts.map((c) => [
          c.certificateNumber,
          c.verificationCode,
          sMap.get(c.studentId)?.fullName ?? '',
          cMap.get(c.courseId)?.name ?? '',
          c.grade,
          c.issueDate,
          c.status,
        ]),
      });
      return;
    }

    res.status(400).json({ error: 'Unknown report type.' });
  } catch (err) {
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

// --- Settings, Notifications, Audit Logs ---
apiRouter.get('/settings', async (_req, res) => {
  try {
    await ensureSeedData();
    const settings = await getSettings();
    res.json({ settings });
  } catch (err) {
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

apiRouter.patch('/settings', requireRole('super_admin', 'admin'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      instituteName: z.string().min(2).max(160).optional(),
      tagline: z.string().max(180).optional(),
      address: z.string().max(300).optional(),
      phone: z.string().max(40).optional(),
      email: z.string().email().optional(),
      website: z.string().max(120).optional(),
      upiId: z.string().max(120).optional(),
      upiName: z.string().max(120).optional(),
      bankName: z.string().max(120).optional(),
      bankAccount: z.string().max(60).optional(),
      bankIfsc: z.string().max(30).optional(),
      directorName: z.string().max(120).optional(),
      directorTitle: z.string().max(120).optional(),
      currencySymbol: z.string().max(6).optional(),
      minAttendanceForCert: z.number().int().min(0).max(100).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid settings update.' });
      return;
    }
    const existing = await getSettings();
    const [updated] = await db
      .update(instituteSettings)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(instituteSettings.id, existing.id))
      .returning();
    await logAudit(req.profile, 'UPDATE_SETTINGS', 'settings', updated.id, 'Updated institute settings');
    res.json({ settings: updated });
  } catch (err) {
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

apiRouter.post('/notifications/:id/read', async (req, res) => {
  try {
    const id = Number(req.params.id);
    await db.update(notifications).set({ isRead: true }).where(eq(notifications.id, id));
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});

apiRouter.get('/audit-logs', requireRole('super_admin', 'admin'), async (_req, res) => {
  try {
    const rows = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(60);
    res.json({ logs: rows });
  } catch (err) {
    res.status(500).json({ error: safeErrorMessage(err) });
  }
});
