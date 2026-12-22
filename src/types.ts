export type AppRole = 'super_admin' | 'admin' | 'teacher' | 'staff';

export type NavTab =
  | 'home'
  | 'students'
  | 'attendance'
  | 'fees'
  | 'more'
  | 'courses'
  | 'batches'
  | 'payments'
  | 'certificates'
  | 'teachers'
  | 'reports'
  | 'settings';

export interface Profile {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: AppRole;
  phone: string | null;
  avatarUrl: string | null;
  isActive: boolean;
  createdAt?: string;
}

export interface InstituteSettings {
  id: number;
  instituteName: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  upiId: string;
  upiName: string;
  bankName: string;
  bankAccount: string;
  bankIfsc: string;
  receiptPrefix: string;
  certificatePrefix: string;
  studentIdPrefix: string;
  directorName: string;
  directorTitle: string;
  currencySymbol: string;
  minAttendanceForCert: number;
}

export interface Teacher {
  id: number;
  employeeCode: string;
  fullName: string;
  email: string;
  phone: string;
  specialization: string;
  qualification: string;
  joiningDate: string;
  status: string;
}

export interface Course {
  id: number;
  code: string;
  name: string;
  category: string;
  description: string;
  durationMonths: number;
  totalFee: string;
  totalFeeNum: number;
  installmentsCount: number;
  teacherId: number | null;
  teacherName: string;
  batchCount: number;
  studentCount: number;
  status: string;
}

export interface Batch {
  id: number;
  code: string;
  name: string;
  courseId: number;
  courseName: string;
  teacherId: number | null;
  teacherName: string;
  startDate: string;
  expectedEndDate: string;
  scheduleDays: string;
  startTime: string;
  endTime: string;
  room: string;
  capacity: number;
  studentCount: number;
  status: string;
}

export interface StudentRow {
  id: number;
  studentCode: string;
  fullName: string;
  email: string;
  phone: string;
  parentName: string;
  parentPhone: string;
  address: string;
  dateOfBirth: string;
  gender: string;
  admissionDate: string;
  photoFileId: string | null;
  idDocFileId: string | null;
  idDocName: string;
  courseId: number | null;
  batchId: number | null;
  courseName: string;
  batchName: string;
  status: string;
  notes: string;
  totalFee: number;
  paidAmount: number;
  balance: number;
  pendingVerifyAmount: number;
  feeStatus: 'paid' | 'partial' | 'verifying' | 'unpaid';
  attendancePct: number;
  progressPct: number;
  courseProgressStatus: string;
}

export interface EnrollmentTrackerItem {
  id: number;
  studentId: number;
  studentName: string;
  studentCode: string;
  courseId: number;
  courseName: string;
  batchName: string;
  startDate: string;
  expectedEndDate: string;
  actualEndDate: string | null;
  totalMonths: number;
  completedMonths: number;
  remainingMonths: number;
  progressPct: number;
  isOverdue: boolean;
  isAlmostDone: boolean;
  effectiveStatus: 'active' | 'almost' | 'completed' | 'overdue';
  status: string;
  extensions: Array<{
    id: number;
    previousEndDate: string;
    newEndDate: string;
    extraMonths: number;
    reason: string;
    createdAt: string;
  }>;
}

export interface PaymentRow {
  id: number;
  receiptNumber: string;
  studentId: number;
  studentName: string;
  studentCode: string;
  studentPhone: string;
  courseName: string;
  enrollmentId: number | null;
  amount: string;
  amountNum: number;
  method: 'upi' | 'cash' | 'bank_transfer';
  paymentDate: string;
  referenceNumber: string;
  screenshotFileId: string | null;
  notes: string;
  status: 'pending' | 'verified' | 'rejected';
  rejectionReason: string;
  submittedByName: string;
  verifiedByName: string;
  verifiedAt: string | null;
  createdAt: string;
}

export interface CertificateRow {
  id: number;
  certificateNumber: string;
  verificationCode: string;
  studentId: number;
  studentName: string;
  studentCode: string;
  courseId: number;
  courseName: string;
  durationMonths: number;
  issueDate: string;
  completionDate: string;
  grade: string;
  remarks: string;
  status: 'issued' | 'revoked';
  revokedReason: string;
}

export interface AttendanceRow {
  studentId: number;
  studentCode: string;
  fullName: string;
  photoFileId: string | null;
  attendancePct: number;
  status: 'present' | 'absent' | 'late' | 'leave' | null;
  remarks: string;
  alreadyMarked: boolean;
}

export interface NotificationItem {
  id: number;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  linkTab: string;
  createdAt: string;
}

export interface DashboardData {
  stats: {
    totalStudents: number;
    activeStudents: number;
    todayAttendancePct: number;
    todayPresentCount: number;
    todayTotalMarked: number;
    pendingFeesTotal: number;
    totalVerifiedCollected: number;
    totalBilled: number;
    pendingVerificationCount: number;
    pendingVerificationAmount: number;
    certificatesIssued: number;
  };
  recentAdmissions: Array<{
    id: number;
    studentCode: string;
    fullName: string;
    courseName: string;
    batchName: string;
    admissionDate: string;
    status: string;
    photoFileId: string | null;
  }>;
  recentPayments: Array<{
    id: number;
    receiptNumber: string;
    studentName: string;
    amount: number;
    method: string;
    paymentDate: string;
    status: string;
    referenceNumber: string;
  }>;
  pendingFees: Array<{
    studentId: number;
    studentCode: string;
    fullName: string;
    courseName: string;
    totalFee: number;
    paidAmount: number;
    balance: number;
  }>;
  upcomingCompletions: Array<{
    enrollmentId: number;
    studentId: number;
    studentName: string;
    courseName: string;
    expectedEndDate: string;
    progressPct: number;
    isOverdue: boolean;
    daysRemaining: number;
  }>;
  attendanceOverview: Array<{
    date: string;
    label: string;
    present: number;
    absent: number;
    late: number;
    total: number;
  }>;
  notifications: NotificationItem[];
}
