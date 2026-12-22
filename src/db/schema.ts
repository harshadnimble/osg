import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. User profiles & RBAC roles (linked to Firebase Auth UID)
export const profiles = pgTable('profiles', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull(),
  role: text('role').notNull().default('staff'), // super_admin | admin | teacher | staff
  phone: text('phone').default(''),
  avatarUrl: text('avatar_url').default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 2. Institute settings (branding, UPI, bank details, prefixes)
export const instituteSettings = pgTable('institute_settings', {
  id: serial('id').primaryKey(),
  instituteName: text('institute_name').notNull().default('Diamond Institute of Excellence'),
  tagline: text('tagline').notNull().default('Career & Skill Development Academy'),
  address: text('address').notNull().default('42 Heritage Plaza, Main Ring Road'),
  phone: text('phone').notNull().default('+91 98250 12345'),
  email: text('email').notNull().default('admin@diamondinstitute.edu'),
  website: text('website').notNull().default('diamondinstitute.edu'),
  upiId: text('upi_id').notNull().default('diamondinstitute@upi'),
  upiName: text('upi_name').notNull().default('Diamond Institute'),
  bankName: text('bank_name').notNull().default('HDFC Bank'),
  bankAccount: text('bank_account').notNull().default('50200012345678'),
  bankIfsc: text('bank_ifsc').notNull().default('HDFC0000123'),
  receiptPrefix: text('receipt_prefix').notNull().default('DI-RCP'),
  certificatePrefix: text('certificate_prefix').notNull().default('DI-CERT'),
  studentIdPrefix: text('student_id_prefix').notNull().default('DI'),
  directorName: text('director_name').notNull().default('Dr. Rajesh Mehta'),
  directorTitle: text('director_title').notNull().default('Principal Director'),
  currencySymbol: text('currency_symbol').notNull().default('₹'),
  minAttendanceForCert: integer('min_attendance_for_cert').notNull().default(75),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 3. Private stored files (photos, ID docs, payment screenshots) — never public static
export const storedFiles = pgTable('stored_files', {
  id: text('id').primaryKey(), // UUID
  mimeType: text('mime_type').notNull(),
  fileName: text('file_name').notNull(),
  category: text('category').notNull(), // student_photo | student_doc | payment_proof
  sizeBytes: integer('size_bytes').notNull(),
  dataBase64: text('data_base64').notNull(),
  uploadedBy: integer('uploaded_by').references(() => profiles.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 4. Teachers / Instructors
export const teachers = pgTable('teachers', {
  id: serial('id').primaryKey(),
  employeeCode: text('employee_code').notNull().unique(),
  fullName: text('full_name').notNull(),
  email: text('email').notNull().default(''),
  phone: text('phone').notNull(),
  specialization: text('specialization').notNull().default(''),
  qualification: text('qualification').notNull().default(''),
  joiningDate: text('joining_date').notNull(), // YYYY-MM-DD
  status: text('status').notNull().default('active'), // active | inactive
  profileId: integer('profile_id').references(() => profiles.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 5. Courses
export const courses = pgTable('courses', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  category: text('category').notNull().default('Diploma'),
  description: text('description').notNull().default(''),
  durationMonths: integer('duration_months').notNull().default(6),
  totalFee: numeric('total_fee', { precision: 12, scale: 2 }).notNull().default('0'),
  installmentsCount: integer('installments_count').notNull().default(3),
  teacherId: integer('teacher_id').references(() => teachers.id),
  status: text('status').notNull().default('active'), // active | archived
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 6. Batches
export const batches = pgTable('batches', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  courseId: integer('course_id')
    .references(() => courses.id)
    .notNull(),
  teacherId: integer('teacher_id').references(() => teachers.id),
  startDate: text('start_date').notNull(), // YYYY-MM-DD
  expectedEndDate: text('expected_end_date').notNull(), // YYYY-MM-DD
  scheduleDays: text('schedule_days').notNull().default('Mon, Wed, Fri'),
  startTime: text('start_time').notNull().default('09:30'),
  endTime: text('end_time').notNull().default('11:30'),
  room: text('room').notNull().default('Lab 1'),
  capacity: integer('capacity').notNull().default(30),
  status: text('status').notNull().default('active'), // active | completed | upcoming
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => ({
  courseIdx: index('batches_course_idx').on(t.courseId),
}));

// 7. Students
export const students = pgTable('students', {
  id: serial('id').primaryKey(),
  studentCode: text('student_code').notNull().unique(),
  fullName: text('full_name').notNull(),
  email: text('email').notNull().default(''),
  phone: text('phone').notNull(),
  parentName: text('parent_name').notNull().default(''),
  parentPhone: text('parent_phone').notNull().default(''),
  address: text('address').notNull().default(''),
  dateOfBirth: text('date_of_birth').notNull().default(''),
  gender: text('gender').notNull().default(''),
  admissionDate: text('admission_date').notNull(), // YYYY-MM-DD
  photoFileId: text('photo_file_id').references(() => storedFiles.id),
  idDocFileId: text('id_doc_file_id').references(() => storedFiles.id),
  idDocName: text('id_doc_name').notNull().default(''),
  courseId: integer('course_id').references(() => courses.id),
  batchId: integer('batch_id').references(() => batches.id),
  status: text('status').notNull().default('active'), // active | completed | on_hold | dropped
  notes: text('notes').notNull().default(''),
  createdBy: integer('created_by').references(() => profiles.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  courseIdx: index('students_course_idx').on(t.courseId),
  batchIdx: index('students_batch_idx').on(t.batchId),
  statusIdx: index('students_status_idx').on(t.status),
}));

// 8. Enrollments (links student to course duration tracking)
export const enrollments = pgTable('enrollments', {
  id: serial('id').primaryKey(),
  studentId: integer('student_id')
    .references(() => students.id)
    .notNull(),
  courseId: integer('course_id')
    .references(() => courses.id)
    .notNull(),
  batchId: integer('batch_id').references(() => batches.id),
  startDate: text('start_date').notNull(), // YYYY-MM-DD
  expectedEndDate: text('expected_end_date').notNull(), // YYYY-MM-DD
  actualEndDate: text('actual_end_date').default(''),
  totalMonths: integer('total_months').notNull().default(6),
  totalFee: numeric('total_fee', { precision: 12, scale: 2 }).notNull().default('0'),
  discountAmount: numeric('discount_amount', { precision: 12, scale: 2 }).notNull().default('0'),
  status: text('status').notNull().default('active'), // active | completed | overdue | dropped
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  studentIdx: index('enrollments_student_idx').on(t.studentId),
  statusIdx: index('enrollments_status_idx').on(t.status),
}));

// 9. Course Extensions
export const courseExtensions = pgTable('course_extensions', {
  id: serial('id').primaryKey(),
  enrollmentId: integer('enrollment_id')
    .references(() => enrollments.id)
    .notNull(),
  studentId: integer('student_id')
    .references(() => students.id)
    .notNull(),
  previousEndDate: text('previous_end_date').notNull(),
  newEndDate: text('new_end_date').notNull(),
  extraMonths: integer('extra_months').notNull().default(1),
  reason: text('reason').notNull(),
  approvedBy: integer('approved_by').references(() => profiles.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 10. Attendance (UNIQUE per student + batch + date prevents duplicates)
export const attendance = pgTable('attendance', {
  id: serial('id').primaryKey(),
  studentId: integer('student_id')
    .references(() => students.id)
    .notNull(),
  batchId: integer('batch_id')
    .references(() => batches.id)
    .notNull(),
  attendanceDate: text('attendance_date').notNull(), // YYYY-MM-DD
  status: text('status').notNull().default('present'), // present | absent | late | leave
  remarks: text('remarks').notNull().default(''),
  markedBy: integer('marked_by').references(() => profiles.id),
  updatedBy: integer('updated_by').references(() => profiles.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  uniqueStudentBatchDate: uniqueIndex('attendance_student_batch_date_uidx').on(
    t.studentId,
    t.batchId,
    t.attendanceDate,
  ),
  dateIdx: index('attendance_date_idx').on(t.attendanceDate),
  batchDateIdx: index('attendance_batch_date_idx').on(t.batchId, t.attendanceDate),
}));

// 11. Fee Schedules / Installments
export const feeSchedules = pgTable('fee_schedules', {
  id: serial('id').primaryKey(),
  enrollmentId: integer('enrollment_id')
    .references(() => enrollments.id)
    .notNull(),
  studentId: integer('student_id')
    .references(() => students.id)
    .notNull(),
  installmentNumber: integer('installment_number').notNull(),
  title: text('title').notNull(),
  dueDate: text('due_date').notNull(), // YYYY-MM-DD
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  status: text('status').notNull().default('pending'), // pending | partial | paid | overdue
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => ({
  studentIdx: index('fee_schedules_student_idx').on(t.studentId),
  enrollmentIdx: index('fee_schedules_enrollment_idx').on(t.enrollmentId),
}));

// 12. Payments (Manual UPI, Cash, Bank Transfer + screenshot proof + admin verification)
export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  receiptNumber: text('receipt_number').notNull().unique(),
  studentId: integer('student_id')
    .references(() => students.id)
    .notNull(),
  enrollmentId: integer('enrollment_id').references(() => enrollments.id),
  feeScheduleId: integer('fee_schedule_id').references(() => feeSchedules.id),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  method: text('method').notNull(), // upi | cash | bank_transfer
  paymentDate: text('payment_date').notNull(), // YYYY-MM-DD
  referenceNumber: text('reference_number').notNull().default(''),
  screenshotFileId: text('screenshot_file_id').references(() => storedFiles.id),
  notes: text('notes').notNull().default(''),
  status: text('status').notNull().default('pending'), // pending | verified | rejected
  rejectionReason: text('rejection_reason').notNull().default(''),
  submittedBy: integer('submitted_by').references(() => profiles.id),
  verifiedBy: integer('verified_by').references(() => profiles.id),
  verifiedAt: timestamp('verified_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  studentIdx: index('payments_student_idx').on(t.studentId),
  statusIdx: index('payments_status_idx').on(t.status),
  dateIdx: index('payments_date_idx').on(t.paymentDate),
}));

// 13. Certificates (with unique certificate number & QR verification code)
export const certificates = pgTable('certificates', {
  id: serial('id').primaryKey(),
  certificateNumber: text('certificate_number').notNull().unique(),
  verificationCode: text('verification_code').notNull().unique(),
  studentId: integer('student_id')
    .references(() => students.id)
    .notNull(),
  courseId: integer('course_id')
    .references(() => courses.id)
    .notNull(),
  enrollmentId: integer('enrollment_id').references(() => enrollments.id),
  issueDate: text('issue_date').notNull(), // YYYY-MM-DD
  completionDate: text('completion_date').notNull(), // YYYY-MM-DD
  grade: text('grade').notNull().default('A'),
  remarks: text('remarks').notNull().default(''),
  status: text('status').notNull().default('issued'), // issued | revoked
  revokedReason: text('revoked_reason').notNull().default(''),
  revokedAt: timestamp('revoked_at'),
  issuedBy: integer('issued_by').references(() => profiles.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => ({
  studentIdx: index('certificates_student_idx').on(t.studentId),
}));

// 14. Notifications
export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  type: text('type').notNull().default('info'), // info | payment | attendance | certificate | course
  recipientRole: text('recipient_role').default('all'), // all | admin | super_admin | teacher | staff
  isRead: boolean('is_read').notNull().default(false),
  linkTab: text('link_tab').default('home'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 15. Audit Logs (immutable trail for payments, roles, certificates, edits)
export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorId: integer('actor_id').references(() => profiles.id),
  actorEmail: text('actor_email').notNull().default(''),
  actorRole: text('actor_role').notNull().default(''),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull().default(''),
  summary: text('summary').notNull(),
  metadata: jsonb('metadata').$type<Record<string, unknown>>(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => ({
  entityIdx: index('audit_logs_entity_idx').on(t.entityType, t.entityId),
  createdIdx: index('audit_logs_created_idx').on(t.createdAt),
}));
