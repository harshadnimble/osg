import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  Search,
  UserPlus,
  Camera,
  FileText,
  ChevronRight,
  Users,
  Phone,
  Mail,
  Edit3,
  Download,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { fetchProtectedFileUrl, uploadPrivateFile } from '../lib/files';
import { formatMoney } from '../lib/pdf';
import type { Batch, Course, InstituteSettings, StudentRow } from '../types';
import {
  AvatarInitials,
  BottomSheet,
  EmptyState,
  inputCls,
  labelCls,
  primaryBtnCls,
  ProgressBar,
  secondaryBtnCls,
  StatusText,
} from './ui';

interface StudentDetailResponse {
  student: StudentRow;
  course: Course | null;
  batch: Batch | null;
  enrollments: Array<{
    id: number;
    startDate: string;
    expectedEndDate: string;
    totalMonths: number;
    status: string;
    metrics: { completedMonths: number; remainingMonths: number; progressPct: number; isOverdue: boolean };
  }>;
  extensions: Array<{ id: number; previousEndDate: string; newEndDate: string; extraMonths: number; reason: string }>;
  attendance: Array<{ id: number; attendanceDate: string; status: string; remarks: string }>;
  attendanceSummary: { total: number; present: number; absent: number; late: number; leave: number; percentage: number };
  feeSummary: { totalFee: number; verifiedPaid: number; pendingPaid: number; balance: number };
  feeSchedules: Array<{ id: number; installmentNumber: number; title: string; dueDate: string; amount: string; status: string }>;
  payments: Array<{ id: number; receiptNumber: string; amount: string; method: string; paymentDate: string; status: string; referenceNumber: string }>;
  certificates: Array<{ id: number; certificateNumber: string; grade: string; issueDate: string; status: string }>;
}

export function StudentsView({
  courses,
  batches,
  settings,
  userRole,
  openAddSignal,
  openStudentId,
  onClearOpenStudent,
  onNotify,
  onRefreshDashboard,
}: {
  courses: Course[];
  batches: Batch[];
  settings: InstituteSettings;
  userRole: string;
  openAddSignal: number;
  openStudentId: number | null;
  onClearOpenStudent: () => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  onRefreshDashboard: () => void;
}) {
  const sym = settings.currencySymbol || '₹';
  const canEdit = userRole === 'super_admin' || userRole === 'admin' || userRole === 'staff';

  const [students, setStudents] = useState<StudentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [courseFilter, setCourseFilter] = useState('');

  // Add/Edit Student Sheet
  const [formOpen, setFormOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<StudentRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);

  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    parentName: '',
    parentPhone: '',
    address: '',
    gender: '',
    dateOfBirth: '',
    courseId: '',
    batchId: '',
    discountAmount: '0',
    status: 'active',
    notes: '',
    photoFileId: null as string | null,
    idDocFileId: null as string | null,
    idDocName: '',
  });

  const photoInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);

  // Student Profile Sheet
  const [detail, setDetail] = useState<StudentDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [profileTab, setProfileTab] = useState<'overview' | 'course' | 'attendance' | 'fees' | 'certificates'>('overview');

  const loadStudents = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (courseFilter) params.set('courseId', courseFilter);
      const res = await authFetch(`/api/students?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load students');
      setStudents(data.students || []);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load students', 'error');
    } finally {
      setLoading(false);
    }
  }, [query, statusFilter, courseFilter, onNotify]);

  useEffect(() => {
    const t = setTimeout(loadStudents, 180);
    return () => clearTimeout(t);
  }, [loadStudents]);

  const openAddForm = () => {
    setEditingStudent(null);
    setForm({
      fullName: '',
      phone: '',
      email: '',
      parentName: '',
      parentPhone: '',
      address: '',
      gender: '',
      dateOfBirth: '',
      courseId: courses[0]?.id ? String(courses[0].id) : '',
      batchId: '',
      discountAmount: '0',
      status: 'active',
      notes: '',
      photoFileId: null,
      idDocFileId: null,
      idDocName: '',
    });
    setFormOpen(true);
  };

  useEffect(() => {
    if (openAddSignal > 0 && canEdit) openAddForm();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openAddSignal]);

  const openProfile = useCallback(async (id: number) => {
    setDetailLoading(true);
    setProfileTab('overview');
    setDetail(null);
    try {
      const res = await authFetch(`/api/students/${id}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load student profile');
      setDetail(data);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not open profile', 'error');
    } finally {
      setDetailLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    if (openStudentId) {
      openProfile(openStudentId);
      onClearOpenStudent();
    }
  }, [openStudentId, openProfile, onClearOpenStudent]);

  const openEditForm = (s: StudentRow) => {
    setEditingStudent(s);
    setForm({
      fullName: s.fullName,
      phone: s.phone,
      email: s.email || '',
      parentName: s.parentName || '',
      parentPhone: s.parentPhone || '',
      address: s.address || '',
      gender: s.gender || '',
      dateOfBirth: s.dateOfBirth || '',
      courseId: s.courseId ? String(s.courseId) : '',
      batchId: s.batchId ? String(s.batchId) : '',
      discountAmount: '0',
      status: s.status,
      notes: s.notes || '',
      photoFileId: s.photoFileId,
      idDocFileId: s.idDocFileId,
      idDocName: s.idDocName || '',
    });
    setDetail(null);
    setFormOpen(true);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const uploaded = await uploadPrivateFile(file, 'student_photo');
      setForm((prev) => ({ ...prev, photoFileId: uploaded.fileId }));
      onNotify('Student photo uploaded securely.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Photo upload failed', 'error');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleDocUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingDoc(true);
    try {
      const uploaded = await uploadPrivateFile(file, 'student_doc');
      setForm((prev) => ({ ...prev, idDocFileId: uploaded.fileId, idDocName: uploaded.fileName }));
      onNotify('Document uploaded securely.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Document upload failed', 'error');
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.fullName.trim() || !form.phone.trim()) {
      onNotify('Student name and phone number are required.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        fullName: form.fullName.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        parentName: form.parentName.trim(),
        parentPhone: form.parentPhone.trim(),
        address: form.address.trim(),
        gender: form.gender,
        dateOfBirth: form.dateOfBirth,
        courseId: form.courseId ? Number(form.courseId) : null,
        batchId: form.batchId ? Number(form.batchId) : null,
        discountAmount: Number(form.discountAmount) || 0,
        status: form.status,
        notes: form.notes.trim(),
        photoFileId: form.photoFileId,
        idDocFileId: form.idDocFileId,
        idDocName: form.idDocName,
      };
      const url = editingStudent ? `/api/students/${editingStudent.id}` : '/api/students';
      const method = editingStudent ? 'PATCH' : 'POST';
      const res = await authFetch(url, { method, body: JSON.stringify(payload) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save student');
      setFormOpen(false);
      onNotify(editingStudent ? 'Student updated.' : 'Student admitted successfully.', 'success');
      loadStudents();
      onRefreshDashboard();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const filteredBatches = form.courseId
    ? batches.filter((b) => String(b.courseId) === form.courseId)
    : batches;

  const openDocument = async (fileId: string, name: string) => {
    try {
      const url = await fetchProtectedFileUrl(fileId);
      const a = document.createElement('a');
      a.href = url;
      a.download = name || 'document';
      a.click();
    } catch {
      onNotify('Unable to open document.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      {/* Search + Add toolbar */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, ID, or phone"
            className={`${inputCls} pl-10 bg-white`}
          />
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={openAddForm}
            className={`${primaryBtnCls} shrink-0 px-3.5`}
          >
            <UserPlus className="w-4 h-4" />
            <span className="hidden sm:inline">Add Student</span>
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
        {(['all', 'active', 'completed', 'on_hold'] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              statusFilter === st
                ? 'bg-[#0F2547] text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {st === 'all' ? 'All' : st === 'on_hold' ? 'On Hold' : st.charAt(0).toUpperCase() + st.slice(1)}
          </button>
        ))}
        <select
          value={courseFilter}
          onChange={(e) => setCourseFilter(e.target.value)}
          aria-label="Filter by course"
          className="min-h-[36px] px-3 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 shrink-0"
        >
          <option value="">All Courses</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </div>

      {/* Student List */}
      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 bg-white rounded-2xl border border-slate-200/70 animate-pulse" />
          ))}
        </div>
      ) : students.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No students found"
          description="Try clearing your filters or admit a new student to begin tracking attendance and fees."
          action={
            canEdit ? (
              <button type="button" onClick={openAddForm} className={primaryBtnCls}>
                <UserPlus className="w-4 h-4" />
                Add first student
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {students.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => openProfile(s.id)}
              className="text-left bg-white rounded-2xl border border-slate-200/80 p-3.5 hover:border-[#0F2547]/30 active:scale-[0.99] transition-all"
            >
              <div className="flex items-start gap-3">
                <AvatarInitials name={s.fullName} fileId={s.photoFileId} size="md" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-[#0F2547] truncate">{s.fullName}</p>
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                  </div>
                  <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                    {s.studentCode} · {s.batchName}
                  </p>
                  <p className="text-xs text-slate-700 truncate mt-1">{s.courseName}</p>
                </div>
              </div>
              <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-3 min-w-0">
                  <StatusText status={s.status} />
                  <span className="text-slate-300" aria-hidden="true">|</span>
                  <span className="text-slate-600 tabular-nums">{s.attendancePct}% att</span>
                </div>
                <div className="shrink-0">
                  <StatusText status={s.feeStatus} />
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Add / Edit Student Bottom Sheet */}
      <BottomSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingStudent ? 'Edit Student' : 'New Admission'}
        subtitle={editingStudent ? editingStudent.studentCode : 'Auto-generates student ID and fee schedule'}
        footer={
          <button type="submit" form="student-form" disabled={saving} className={`${primaryBtnCls} w-full`}>
            {saving ? 'Saving...' : editingStudent ? 'Save Changes' : 'Admit Student'}
          </button>
        }
      >
        <form id="student-form" onSubmit={handleSave} className="space-y-4">
          {/* Camera / Gallery Photo Upload */}
          <div className="flex items-center gap-4 bg-[#F2F5FA] p-3.5 rounded-2xl">
            <AvatarInitials name={form.fullName || 'New'} fileId={form.photoFileId} size="lg" />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-[#0F2547]">Student Photo</p>
              <p className="text-[11px] text-slate-500 mt-0.5">Use phone camera or gallery (compressed automatically)</p>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={handlePhotoUpload}
              />
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                disabled={uploadingPhoto}
                className="mt-2 min-h-[36px] px-3 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-[#0F2547] inline-flex items-center gap-1.5"
              >
                <Camera className="w-3.5 h-3.5" />
                {uploadingPhoto ? 'Uploading...' : form.photoFileId ? 'Change photo' : 'Capture / Upload'}
              </button>
            </div>
          </div>

          <div>
            <label className={labelCls}>Full Name *</label>
            <input
              required
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              placeholder="Student full name"
              className={inputCls}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Phone Number *</label>
              <input
                required
                type="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+91 98765 00000"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Email</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="optional@email.com"
                className={inputCls}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Course</label>
              <select
                value={form.courseId}
                onChange={(e) => setForm({ ...form, courseId: e.target.value, batchId: '' })}
                className={inputCls}
              >
                <option value="">Select course</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({formatMoney(c.totalFeeNum, sym)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Batch</label>
              <select
                value={form.batchId}
                onChange={(e) => setForm({ ...form, batchId: e.target.value })}
                className={inputCls}
              >
                <option value="">Select batch</option>
                {filteredBatches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.startTime})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {!editingStudent ? (
              <div>
                <label className={labelCls}>Discount ({sym})</label>
                <input
                  type="number"
                  min="0"
                  value={form.discountAmount}
                  onChange={(e) => setForm({ ...form, discountAmount: e.target.value })}
                  className={inputCls}
                />
              </div>
            ) : (
              <div>
                <label className={labelCls}>Status</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className={inputCls}
                >
                  <option value="active">Active</option>
                  <option value="completed">Completed</option>
                  <option value="on_hold">On Hold</option>
                  <option value="dropped">Dropped</option>
                </select>
              </div>
            )}
            <div>
              <label className={labelCls}>Gender</label>
              <select
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value })}
                className={inputCls}
              >
                <option value="">Select</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Parent / Guardian</label>
              <input
                value={form.parentName}
                onChange={(e) => setForm({ ...form, parentName: e.target.value })}
                placeholder="Guardian name"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Guardian Phone</label>
              <input
                type="tel"
                value={form.parentPhone}
                onChange={(e) => setForm({ ...form, parentPhone: e.target.value })}
                placeholder="+91"
                className={inputCls}
              />
            </div>
          </div>

          <div>
            <label className={labelCls}>Address</label>
            <input
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              placeholder="Street, city"
              className={inputCls}
            />
          </div>

          {/* Document upload */}
          <div>
            <label className={labelCls}>ID / Document Upload</label>
            <input
              ref={docInputRef}
              type="file"
              accept="image/*,application/pdf"
              className="hidden"
              onChange={handleDocUpload}
            />
            <button
              type="button"
              onClick={() => docInputRef.current?.click()}
              disabled={uploadingDoc}
              className={`${secondaryBtnCls} w-full justify-start text-xs`}
            >
              <FileText className="w-4 h-4 shrink-0" />
              <span className="truncate">
                {uploadingDoc ? 'Uploading document...' : form.idDocName || 'Upload ID card or admission document (PDF/image)'}
              </span>
            </button>
          </div>
        </form>
      </BottomSheet>

      {/* Student Profile Bottom Sheet with 5 Mobile Tabs */}
      <BottomSheet
        open={Boolean(detail || detailLoading)}
        onClose={() => setDetail(null)}
        title={detail ? detail.student.fullName : 'Loading profile...'}
        subtitle={detail ? `${detail.student.studentCode} · ${detail.course?.name || 'No course'}` : undefined}
        footer={
          detail && canEdit ? (
            <button type="button" onClick={() => openEditForm(detail.student)} className={`${primaryBtnCls} w-full`}>
              <Edit3 className="w-4 h-4" />
              Edit Student Profile
            </button>
          ) : undefined
        }
      >
        {detailLoading || !detail ? (
          <div className="space-y-3 py-6">
            <div className="h-16 bg-slate-100 rounded-2xl animate-pulse" />
            <div className="h-28 bg-slate-100 rounded-2xl animate-pulse" />
          </div>
        ) : (
          <div className="space-y-4">
            {/* Profile Header */}
            <div className="flex items-center gap-3.5">
              <AvatarInitials name={detail.student.fullName} fileId={detail.student.photoFileId} size="lg" />
              <div className="min-w-0 flex-1">
                <StatusText status={detail.student.status} />
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1"><Phone className="w-3.5 h-3.5" />{detail.student.phone}</span>
                  {detail.student.email && (
                    <span className="inline-flex items-center gap-1 truncate"><Mail className="w-3.5 h-3.5" />{detail.student.email}</span>
                  )}
                </div>
              </div>
            </div>

            {/* 5 Mobile Tabs */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto no-scrollbar">
              {(['overview', 'course', 'attendance', 'fees', 'certificates'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setProfileTab(tab)}
                  className={`flex-1 min-h-[36px] px-2.5 rounded-lg text-xs font-semibold capitalize whitespace-nowrap transition-colors ${
                    profileTab === tab ? 'bg-white text-[#0F2547] shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            {profileTab === 'overview' && (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-3 bg-[#F4F6FA] rounded-2xl p-3.5">
                  <div>
                    <p className="text-slate-500">Attendance</p>
                    <p className="text-lg font-display font-bold text-[#0F2547] tabular-nums mt-0.5">{detail.attendanceSummary.percentage}%</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Pending Fee</p>
                    <p className="text-lg font-display font-bold text-[#0F2547] tabular-nums mt-0.5">{formatMoney(detail.feeSummary.balance, sym)}</p>
                  </div>
                </div>
                <dl className="divide-y divide-slate-100">
                  <div className="py-2.5 flex justify-between gap-2"><dt className="text-slate-500">Admission Date</dt><dd className="font-medium text-slate-900">{detail.student.admissionDate}</dd></div>
                  <div className="py-2.5 flex justify-between gap-2"><dt className="text-slate-500">Batch</dt><dd className="font-medium text-slate-900">{detail.batch?.name || 'Unassigned'}</dd></div>
                  <div className="py-2.5 flex justify-between gap-2"><dt className="text-slate-500">Guardian</dt><dd className="font-medium text-slate-900">{detail.student.parentName || '—'}</dd></div>
                  <div className="py-2.5 flex justify-between gap-2"><dt className="text-slate-500">Guardian Phone</dt><dd className="font-medium text-slate-900">{detail.student.parentPhone || '—'}</dd></div>
                  <div className="py-2.5 flex justify-between gap-2"><dt className="text-slate-500">Address</dt><dd className="font-medium text-slate-900 text-right">{detail.student.address || '—'}</dd></div>
                </dl>
                {detail.student.idDocFileId && (
                  <button
                    type="button"
                    onClick={() => openDocument(detail.student.idDocFileId!, detail.student.idDocName)}
                    className={`${secondaryBtnCls} w-full text-xs`}
                  >
                    <Download className="w-4 h-4" />
                    Download {detail.student.idDocName || 'ID Document'}
                  </button>
                )}
              </div>
            )}

            {profileTab === 'course' && (
              <div className="space-y-3">
                {detail.enrollments.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-6">No course enrollment linked.</p>
                ) : (
                  detail.enrollments.map((e) => (
                    <div key={e.id} className="bg-[#F4F6FA] rounded-2xl p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-bold text-[#0F2547]">{detail.course?.name || 'Course'}</p>
                        <StatusText status={e.metrics.isOverdue && e.status !== 'completed' ? 'overdue' : e.status} />
                      </div>
                      <p className="text-xs text-slate-600 tabular-nums">
                        {e.startDate} to {e.expectedEndDate} · {e.totalMonths} months
                      </p>
                      <ProgressBar value={e.metrics.progressPct} tone={e.metrics.isOverdue ? 'rose' : 'navy'} />
                      <div className="flex justify-between text-[11px] text-slate-600 tabular-nums">
                        <span>{e.metrics.completedMonths} mo completed</span>
                        <span>{e.metrics.progressPct}% · {e.metrics.remainingMonths} mo left</span>
                      </div>
                    </div>
                  ))
                )}
                {detail.extensions.length > 0 && (
                  <div>
                    <h4 className="text-xs font-bold text-slate-700 mb-2">Extension History</h4>
                    <div className="space-y-2">
                      {detail.extensions.map((ext) => (
                        <div key={ext.id} className="bg-white border border-slate-200 rounded-xl p-3 text-xs">
                          <p className="font-semibold text-slate-900">+{ext.extraMonths} month(s) until {ext.newEndDate}</p>
                          <p className="text-slate-500 mt-0.5">{ext.reason}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {profileTab === 'attendance' && (
              <div className="space-y-3">
                <div className="grid grid-cols-4 gap-2 text-center">
                  {[
                    { label: 'Present', val: detail.attendanceSummary.present, cls: 'text-emerald-700' },
                    { label: 'Absent', val: detail.attendanceSummary.absent, cls: 'text-rose-700' },
                    { label: 'Late', val: detail.attendanceSummary.late, cls: 'text-amber-700' },
                    { label: 'Leave', val: detail.attendanceSummary.leave, cls: 'text-slate-700' },
                  ].map((x) => (
                    <div key={x.label} className="bg-[#F4F6FA] rounded-xl p-2.5">
                      <p className={`text-lg font-display font-bold tabular-nums ${x.cls}`}>{x.val}</p>
                      <p className="text-[11px] text-slate-500">{x.label}</p>
                    </div>
                  ))}
                </div>
                <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
                  {detail.attendance.slice(0, 20).map((a) => (
                    <div key={a.id} className="py-2 flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800 tabular-nums">{a.attendanceDate}</span>
                      <StatusText status={a.status} />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {profileTab === 'fees' && (
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-2 text-center bg-[#F4F6FA] rounded-2xl p-3">
                  <div>
                    <p className="text-[11px] text-slate-500">Total Fee</p>
                    <p className="text-sm font-bold text-[#0F2547] tabular-nums mt-0.5">{formatMoney(detail.feeSummary.totalFee, sym)}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">Verified</p>
                    <p className="text-sm font-bold text-emerald-700 tabular-nums mt-0.5">{formatMoney(detail.feeSummary.verifiedPaid, sym)}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">Balance</p>
                    <p className="text-sm font-bold text-rose-700 tabular-nums mt-0.5">{formatMoney(detail.feeSummary.balance, sym)}</p>
                  </div>
                </div>
                {detail.feeSchedules.length > 0 && (
                  <div>
                    <h4 className="text-xs font-bold text-slate-700 mb-1.5">Installments</h4>
                    <div className="divide-y divide-slate-100">
                      {detail.feeSchedules.map((fs) => (
                        <div key={fs.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                          <div>
                            <p className="font-semibold text-slate-800">{fs.title}</p>
                            <p className="text-[11px] text-slate-500">Due {fs.dueDate}</p>
                          </div>
                          <div className="text-right">
                            <p className="font-bold tabular-nums">{formatMoney(Number(fs.amount), sym)}</p>
                            <StatusText status={fs.status} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {detail.payments.length > 0 && (
                  <div>
                    <h4 className="text-xs font-bold text-slate-700 mb-1.5">Payment History</h4>
                    <div className="divide-y divide-slate-100">
                      {detail.payments.map((p) => (
                        <div key={p.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                          <div>
                            <p className="font-mono font-medium text-slate-800">{p.receiptNumber}</p>
                            <p className="text-[11px] text-slate-500">{p.method.toUpperCase()} · {p.paymentDate}</p>
                          </div>
                          <div className="text-right">
                            <p className="font-bold tabular-nums">{formatMoney(Number(p.amount), sym)}</p>
                            <StatusText status={p.status} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {profileTab === 'certificates' && (
              <div className="space-y-2.5">
                {detail.certificates.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-6">No certificates issued for this student yet.</p>
                ) : (
                  detail.certificates.map((c) => (
                    <div key={c.id} className="bg-[#F4F6FA] rounded-2xl p-3.5 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-mono font-bold text-[#0F2547]">{c.certificateNumber}</p>
                        <p className="text-[11px] text-slate-600 mt-0.5">Issued {c.issueDate} · Grade {c.grade}</p>
                      </div>
                      <StatusText status={c.status} />
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </BottomSheet>
    </div>
  );
}
