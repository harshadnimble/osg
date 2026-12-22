import { count } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  attendance,
  batches,
  certificates,
  courseExtensions,
  courses,
  enrollments,
  feeSchedules,
  instituteSettings,
  notifications,
  payments,
  students,
  teachers,
} from '../db/schema.ts';
import { addMonthsISO, todayISO } from './helpers.ts';

let seedPromise: Promise<void> | null = null;

export async function ensureSeedData(): Promise<void> {
  if (seedPromise) return seedPromise;
  seedPromise = runSeed().catch((err) => {
    console.error('Seed check error:', err);
    seedPromise = null;
  });
  return seedPromise;
}

async function runSeed(): Promise<void> {
  const [{ value: settingsCount }] = await db.select({ value: count() }).from(instituteSettings);
  if (settingsCount === 0) {
    await db.insert(instituteSettings).values({});
  }

  const [{ value: courseCount }] = await db.select({ value: count() }).from(courses);
  if (courseCount > 0) return;

  const today = todayISO();

  // Teachers
  const insertedTeachers = await db
    .insert(teachers)
    .values([
      {
        employeeCode: 'FAC-101',
        fullName: 'Prof. Ananya Kulkarni',
        email: 'ananya.k@diamondinstitute.edu',
        phone: '+91 98251 11220',
        specialization: 'Full-Stack Web & Cloud',
        qualification: 'M.Tech Computer Science',
        joiningDate: '2023-06-15',
      },
      {
        employeeCode: 'FAC-102',
        fullName: 'Mr. Vikram Deshmukh',
        email: 'vikram.d@diamondinstitute.edu',
        phone: '+91 98251 33440',
        specialization: 'Data Analytics & Python',
        qualification: 'M.Sc Data Science',
        joiningDate: '2024-01-10',
      },
      {
        employeeCode: 'FAC-103',
        fullName: 'Ms. Priya Nair',
        email: 'priya.n@diamondinstitute.edu',
        phone: '+91 98251 55660',
        specialization: 'UI/UX Design & Digital Media',
        qualification: 'B.Des Interaction Design',
        joiningDate: '2024-04-01',
      },
    ])
    .returning();

  const [t1, t2, t3] = insertedTeachers;

  // Courses
  const insertedCourses = await db
    .insert(courses)
    .values([
      {
        code: 'CRS-FSWD',
        name: 'Full-Stack Web Development',
        category: 'Diploma',
        description: 'Comprehensive modern web engineering covering React, TypeScript, APIs, and PostgreSQL.',
        durationMonths: 6,
        totalFee: '36000.00',
        installmentsCount: 3,
        teacherId: t1.id,
      },
      {
        code: 'CRS-DA',
        name: 'Data Analytics & Business BI',
        category: 'Certification',
        description: 'Hands-on SQL, Python, Excel automation, and executive dashboard storytelling.',
        durationMonths: 4,
        totalFee: '24000.00',
        installmentsCount: 2,
        teacherId: t2.id,
      },
      {
        code: 'CRS-UIUX',
        name: 'UI/UX Product Design',
        category: 'Diploma',
        description: 'Research, wireframing, Figma design systems, prototyping, and usability testing.',
        durationMonths: 5,
        totalFee: '30000.00',
        installmentsCount: 3,
        teacherId: t3.id,
      },
      {
        code: 'CRS-ACC',
        name: 'Tally & GST Accounting',
        category: 'Vocational',
        description: 'Practical bookkeeping, GST filing workflows, payroll, and business taxation.',
        durationMonths: 3,
        totalFee: '15000.00',
        installmentsCount: 2,
        teacherId: t2.id,
      },
    ])
    .returning();

  const [c1, c2, c3, c4] = insertedCourses;

  // Batches
  const start5MonthsAgo = addMonthsISO(today, -5);
  const start3MonthsAgo = addMonthsISO(today, -3);
  const start2MonthsAgo = addMonthsISO(today, -2);
  const start7MonthsAgo = addMonthsISO(today, -7);

  const insertedBatches = await db
    .insert(batches)
    .values([
      {
        code: 'BCH-FSWD-A',
        name: 'FSWD Morning A',
        courseId: c1.id,
        teacherId: t1.id,
        startDate: start5MonthsAgo,
        expectedEndDate: addMonthsISO(start5MonthsAgo, 6),
        scheduleDays: 'Mon, Wed, Fri',
        startTime: '09:00',
        endTime: '11:30',
        room: 'Studio 1',
        capacity: 25,
        status: 'active',
      },
      {
        code: 'BCH-DA-B',
        name: 'Data Analytics Evening B',
        courseId: c2.id,
        teacherId: t2.id,
        startDate: start2MonthsAgo,
        expectedEndDate: addMonthsISO(start2MonthsAgo, 4),
        scheduleDays: 'Tue, Thu, Sat',
        startTime: '17:30',
        endTime: '19:30',
        room: 'Lab 2',
        capacity: 20,
        status: 'active',
      },
      {
        code: 'BCH-UIUX-A',
        name: 'UI/UX Afternoon A',
        courseId: c3.id,
        teacherId: t3.id,
        startDate: start3MonthsAgo,
        expectedEndDate: addMonthsISO(start3MonthsAgo, 5),
        scheduleDays: 'Mon, Tue, Thu',
        startTime: '14:00',
        endTime: '16:00',
        room: 'Design Lab',
        capacity: 18,
        status: 'active',
      },
      {
        code: 'BCH-ACC-C',
        name: 'Accounting Weekend C',
        courseId: c4.id,
        teacherId: t2.id,
        startDate: start7MonthsAgo,
        expectedEndDate: addMonthsISO(start7MonthsAgo, 3),
        scheduleDays: 'Sat, Sun',
        startTime: '10:00',
        endTime: '13:00',
        room: 'Room 4',
        capacity: 22,
        status: 'completed',
      },
    ])
    .returning();

  const [b1, b2, b3, b4] = insertedBatches;

  // Students
  const studentSeeds = [
    { code: 'DI-2026-001', name: 'Aarav Patel', phone: '+91 98765 10001', email: 'aarav.patel@mail.com', parent: 'Suresh Patel', parentPhone: '+91 98765 20001', courseId: c1.id, batchId: b1.id, adm: start5MonthsAgo, status: 'active' },
    { code: 'DI-2026-002', name: 'Diya Sharma', phone: '+91 98765 10002', email: 'diya.sharma@mail.com', parent: 'Meena Sharma', parentPhone: '+91 98765 20002', courseId: c1.id, batchId: b1.id, adm: start5MonthsAgo, status: 'active' },
    { code: 'DI-2026-003', name: 'Rohan Joshi', phone: '+91 98765 10003', email: 'rohan.joshi@mail.com', parent: 'Kiran Joshi', parentPhone: '+91 98765 20003', courseId: c2.id, batchId: b2.id, adm: start2MonthsAgo, status: 'active' },
    { code: 'DI-2026-004', name: 'Sneha Verma', phone: '+91 98765 10004', email: 'sneha.verma@mail.com', parent: 'Arun Verma', parentPhone: '+91 98765 20004', courseId: c3.id, batchId: b3.id, adm: start3MonthsAgo, status: 'active' },
    { code: 'DI-2026-005', name: 'Kabir Mehta', phone: '+91 98765 10005', email: 'kabir.mehta@mail.com', parent: 'Nitin Mehta', parentPhone: '+91 98765 20005', courseId: c2.id, batchId: b2.id, adm: start2MonthsAgo, status: 'active' },
    { code: 'DI-2026-006', name: 'Neha Rao', phone: '+91 98765 10006', email: 'neha.rao@mail.com', parent: 'Sanjay Rao', parentPhone: '+91 98765 20006', courseId: c4.id, batchId: b4.id, adm: start7MonthsAgo, status: 'completed' },
    { code: 'DI-2026-007', name: 'Aditya Singh', phone: '+91 98765 10007', email: 'aditya.singh@mail.com', parent: 'Rakesh Singh', parentPhone: '+91 98765 20007', courseId: c1.id, batchId: b1.id, adm: addMonthsISO(today, -6), status: 'active' },
    { code: 'DI-2026-008', name: 'Isha Kapoor', phone: '+91 98765 10008', email: 'isha.kapoor@mail.com', parent: 'Sunita Kapoor', parentPhone: '+91 98765 20008', courseId: c3.id, batchId: b3.id, adm: start3MonthsAgo, status: 'active' },
  ];

  const insertedStudents = await db
    .insert(students)
    .values(
      studentSeeds.map((s) => ({
        studentCode: s.code,
        fullName: s.name,
        email: s.email,
        phone: s.phone,
        parentName: s.parent,
        parentPhone: s.parentPhone,
        address: 'Sector 14, City Center',
        admissionDate: s.adm,
        courseId: s.courseId,
        batchId: s.batchId,
        status: s.status,
      })),
    )
    .returning();

  // Enrollments + Fee Schedules
  const enrollmentRecords = [];
  for (let i = 0; i < insertedStudents.length; i++) {
    const s = insertedStudents[i];
    const course = insertedCourses.find((c) => c.id === s.courseId)!;
    const isCompleted = s.status === 'completed';
    const isOverdueSeed = s.studentCode === 'DI-2026-007';
    const startDate = isOverdueSeed ? addMonthsISO(today, -7) : s.admissionDate;
    const expectedEndDate = isOverdueSeed ? addMonthsISO(today, -1) : addMonthsISO(startDate, course.durationMonths);
    const [enr] = await db
      .insert(enrollments)
      .values({
        studentId: s.id,
        courseId: course.id,
        batchId: s.batchId,
        startDate,
        expectedEndDate,
        actualEndDate: isCompleted ? addMonthsISO(startDate, course.durationMonths) : '',
        totalMonths: course.durationMonths,
        totalFee: course.totalFee,
        discountAmount: '0.00',
        status: isCompleted ? 'completed' : isOverdueSeed ? 'overdue' : 'active',
      })
      .returning();
    enrollmentRecords.push({ student: s, enrollment: enr, course });

    const instCount = course.installmentsCount;
    const instAmount = Math.round(Number(course.totalFee) / instCount);
    for (let k = 1; k <= instCount; k++) {
      const due = addMonthsISO(startDate, Math.floor(((k - 1) * course.durationMonths) / instCount));
      const paidSeed =
        isCompleted ||
        k === 1 ||
        (k === 2 && ['DI-2026-001', 'DI-2026-004'].includes(s.studentCode));
      await db.insert(feeSchedules).values({
        enrollmentId: enr.id,
        studentId: s.id,
        installmentNumber: k,
        title: `Installment ${k} of ${instCount}`,
        dueDate: due,
        amount: String(instAmount),
        status: paidSeed ? 'paid' : due < today ? 'overdue' : 'pending',
      });
    }
  }

  // Course extension sample
  const overdueEnr = enrollmentRecords.find((r) => r.student.studentCode === 'DI-2026-007');
  if (overdueEnr) {
    await db.insert(courseExtensions).values({
      enrollmentId: overdueEnr.enrollment.id,
      studentId: overdueEnr.student.id,
      previousEndDate: addMonthsISO(today, -2),
      newEndDate: addMonthsISO(today, -1),
      extraMonths: 1,
      reason: 'Medical leave approved for final capstone module',
    });
  }

  // Attendance for last 10 days for active batches
  for (let dOffset = 0; dOffset < 10; dOffset++) {
    const dt = new Date();
    dt.setUTCDate(dt.getUTCDate() - dOffset);
    const dateStr = dt.toISOString().slice(0, 10);
    for (const r of enrollmentRecords) {
      if (!r.student.batchId || r.student.status === 'completed') continue;
      const roll = (r.student.id + dOffset) % 10;
      const status = roll === 0 ? 'absent' : roll === 1 ? 'late' : roll === 2 && dOffset === 3 ? 'leave' : 'present';
      await db
        .insert(attendance)
        .values({
          studentId: r.student.id,
          batchId: r.student.batchId,
          attendanceDate: dateStr,
          status,
          remarks: status === 'late' ? 'Arrived 10 mins late' : '',
        })
        .onConflictDoNothing();
    }
  }

  // Payments (mix of verified and pending verification)
  const paymentSeedList = [
    { idx: 0, amount: '24000.00', method: 'upi', date: addMonthsISO(today, -3), ref: 'UPI429810293841', status: 'verified', receipt: 'DI-RCP-2026-001' },
    { idx: 1, amount: '12000.00', method: 'cash', date: addMonthsISO(today, -4), ref: 'CASH-RC-882', status: 'verified', receipt: 'DI-RCP-2026-002' },
    { idx: 2, amount: '12000.00', method: 'bank_transfer', date: addMonthsISO(today, -2), ref: 'NEFT2601882910', status: 'verified', receipt: 'DI-RCP-2026-003' },
    { idx: 3, amount: '20000.00', method: 'upi', date: addMonthsISO(today, -1), ref: 'UPI550192837465', status: 'verified', receipt: 'DI-RCP-2026-004' },
    { idx: 4, amount: '12000.00', method: 'upi', date: today, ref: 'UPI991029384756', status: 'pending', receipt: 'DI-RCP-2026-005' },
    { idx: 5, amount: '15000.00', method: 'bank_transfer', date: addMonthsISO(today, -5), ref: 'IMPS7738192044', status: 'verified', receipt: 'DI-RCP-2026-006' },
    { idx: 6, amount: '12000.00', method: 'upi', date: addMonthsISO(today, -5), ref: 'UPI334829102837', status: 'verified', receipt: 'DI-RCP-2026-007' },
    { idx: 7, amount: '10000.00', method: 'upi', date: today, ref: 'UPI882736451920', status: 'pending', receipt: 'DI-RCP-2026-008' },
  ];

  for (const p of paymentSeedList) {
    const rec = enrollmentRecords[p.idx];
    await db.insert(payments).values({
      receiptNumber: p.receipt,
      studentId: rec.student.id,
      enrollmentId: rec.enrollment.id,
      amount: p.amount,
      method: p.method,
      paymentDate: p.date,
      referenceNumber: p.ref,
      status: p.status,
      notes: p.status === 'pending' ? 'Submitted via manual UPI — awaiting admin verification' : 'Verified and receipt issued',
      verifiedAt: p.status === 'verified' ? new Date() : null,
    });
  }

  // Issued certificate for completed student
  const completedRec = enrollmentRecords[5];
  await db.insert(certificates).values({
    certificateNumber: 'DI-CERT-2026-0001',
    verificationCode: 'VRF-NRAO26A1',
    studentId: completedRec.student.id,
    courseId: completedRec.course.id,
    enrollmentId: completedRec.enrollment.id,
    issueDate: addMonthsISO(today, -4),
    completionDate: addMonthsISO(today, -4),
    grade: 'A+',
    remarks: 'Completed with distinction in practical GST filing.',
    status: 'issued',
  });

  // Notifications
  await db.insert(notifications).values([
    {
      title: '2 payments awaiting verification',
      message: 'Kabir Mehta and Isha Kapoor submitted UPI fee transfers requiring administrator approval.',
      type: 'payment',
      recipientRole: 'admin',
      linkTab: 'fees',
    },
    {
      title: 'Upcoming course completion',
      message: 'FSWD Morning A batch completes within 30 days. Review certificate eligibility.',
      type: 'course',
      recipientRole: 'all',
      linkTab: 'courses',
    },
    {
      title: 'Certificate issued',
      message: 'Certificate DI-CERT-2026-0001 issued to Neha Rao for Tally & GST Accounting.',
      type: 'certificate',
      recipientRole: 'all',
      linkTab: 'certificates',
    },
  ]);
}
