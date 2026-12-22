import React, { useEffect, useState, useCallback } from 'react';
import { BookOpen, CalendarClock, Plus, CheckCircle2, Clock } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { formatMoney } from '../lib/pdf';
import type { Batch, Course, EnrollmentTrackerItem, InstituteSettings, Teacher } from '../types';
import {
  BottomSheet,
  EmptyState,
  inputCls,
  labelCls,
  primaryBtnCls,
  ProgressBar,
  secondaryBtnCls,
  StatusText,
} from './ui';

export function CoursesView({
  initialSection = 'courses',
  courses,
  batches,
  teachers,
  settings,
  userRole,
  onReloadCatalog,
  onNotify,
}: {
  initialSection?: 'courses' | 'batches' | 'tracker';
  courses: Course[];
  batches: Batch[];
  teachers: Teacher[];
  settings: InstituteSettings;
  userRole: string;
  onReloadCatalog: () => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const sym = settings.currencySymbol || '₹';
  const canManage = userRole === 'super_admin' || userRole === 'admin';

  const [section, setSection] = useState<'courses' | 'batches' | 'tracker'>(initialSection);
  useEffect(() => setSection(initialSection), [initialSection]);

  // Tracker state
  const [trackerFilter, setTrackerFilter] = useState<'all' | 'active' | 'almost' | 'completed' | 'overdue'>('all');
  const [trackerItems, setTrackerItems] = useState<EnrollmentTrackerItem[]>([]);
  const [trackerLoading, setTrackerLoading] = useState(false);

  // Add Course Sheet
  const [courseOpen, setCourseOpen] = useState(false);
  const [courseForm, setCourseForm] = useState({
    name: '',
    category: 'Diploma',
    description: '',
    durationMonths: '6',
    totalFee: '25000',
    installmentsCount: '3',
    teacherId: '',
  });
  const [saving, setSaving] = useState(false);

  // Add Batch Sheet
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchForm, setBatchForm] = useState({
    name: '',
    courseId: courses[0]?.id ? String(courses[0].id) : '',
    teacherId: '',
    startDate: new Date().toISOString().slice(0, 10),
    scheduleDays: 'Mon, Wed, Fri',
    startTime: '09:30',
    endTime: '11:30',
    room: 'Lab 1',
    capacity: '25',
  });

  // Extension Sheet
  const [extendItem, setExtendItem] = useState<EnrollmentTrackerItem | null>(null);
  const [extMonths, setExtMonths] = useState('1');
  const [extReason, setExtReason] = useState('');

  const loadTracker = useCallback(async () => {
    setTrackerLoading(true);
    try {
      const res = await authFetch(`/api/enrollments/tracker?filter=${trackerFilter}`);
      const data = await res.json();
      if (res.ok) setTrackerItems(data.enrollments || []);
    } catch {
      onNotify('Failed to load course progress tracker.', 'error');
    } finally {
      setTrackerLoading(false);
    }
  }, [trackerFilter, onNotify]);

  useEffect(() => {
    if (section === 'tracker') loadTracker();
  }, [section, loadTracker]);

  const handleAddCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await authFetch('/api/courses', {
        method: 'POST',
        body: JSON.stringify({
          name: courseForm.name.trim(),
          category: courseForm.category,
          description: courseForm.description.trim(),
          durationMonths: Number(courseForm.durationMonths),
          totalFee: Number(courseForm.totalFee),
          installmentsCount: Number(courseForm.installmentsCount),
          teacherId: courseForm.teacherId ? Number(courseForm.teacherId) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create course');
      setCourseOpen(false);
      setCourseForm({ name: '', category: 'Diploma', description: '', durationMonths: '6', totalFee: '25000', installmentsCount: '3', teacherId: '' });
      await onReloadCatalog();
      onNotify('Course created.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await authFetch('/api/batches', {
        method: 'POST',
        body: JSON.stringify({
          name: batchForm.name.trim(),
          courseId: Number(batchForm.courseId || courses[0]?.id),
          teacherId: batchForm.teacherId ? Number(batchForm.teacherId) : null,
          startDate: batchForm.startDate,
          scheduleDays: batchForm.scheduleDays.trim(),
          startTime: batchForm.startTime,
          endTime: batchForm.endTime,
          room: batchForm.room.trim(),
          capacity: Number(batchForm.capacity),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create batch');
      setBatchOpen(false);
      setBatchForm((p) => ({ ...p, name: '' }));
      await onReloadCatalog();
      onNotify('Batch created.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleExtend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extendItem) return;
    setSaving(true);
    try {
      const res = await authFetch(`/api/enrollments/${extendItem.id}/extend`, {
        method: 'POST',
        body: JSON.stringify({ extraMonths: Number(extMonths), reason: extReason.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not extend course');
      setExtendItem(null);
      setExtMonths('1');
      setExtReason('');
      onNotify('Course duration extended.', 'success');
      loadTracker();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Extension failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleComplete = async (item: EnrollmentTrackerItem) => {
    try {
      const res = await authFetch(`/api/enrollments/${item.id}/complete`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to mark completed');
      onNotify(`Marked ${item.studentName} as completed.`, 'success');
      loadTracker();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Action failed', 'error');
    }
  };

  return (
    <div className="space-y-4">
      {/* Segmented header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
          {([
            { id: 'courses' as const, label: 'Courses' },
            { id: 'batches' as const, label: 'Batches' },
            { id: 'tracker' as const, label: 'Duration Tracker' },
          ]).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSection(t.id)}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                section === t.id ? 'bg-white text-[#0F2547] shadow-sm' : 'text-slate-600'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {canManage && section === 'courses' && (
          <button type="button" onClick={() => setCourseOpen(true)} className={`${primaryBtnCls} min-h-[38px] text-xs px-3.5`}>
            <Plus className="w-4 h-4" />
            Add Course
          </button>
        )}
        {canManage && section === 'batches' && (
          <button
            type="button"
            onClick={() => {
              setBatchForm((p) => ({ ...p, courseId: p.courseId || String(courses[0]?.id || '') }));
              setBatchOpen(true);
            }}
            className={`${primaryBtnCls} min-h-[38px] text-xs px-3.5`}
          >
            <Plus className="w-4 h-4" />
            Add Batch
          </button>
        )}
      </div>

      {/* Courses List */}
      {section === 'courses' && (
        courses.length === 0 ? (
          <EmptyState icon={BookOpen} title="No courses yet" description="Create your first course with duration and fee structure." />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {courses.map((c) => (
              <div key={c.id} className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-slate-500">
                      {c.code} · {c.category}
                    </p>
                    <h3 className="text-sm font-bold text-[#0F2547] mt-0.5">{c.name}</h3>
                  </div>
                  <p className="text-sm font-display font-bold text-[#0F2547] tabular-nums shrink-0">
                    {formatMoney(c.totalFeeNum, sym)}
                  </p>
                </div>
                {c.description && <p className="text-xs text-slate-600 line-clamp-2">{c.description}</p>}
                <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                  <span className="tabular-nums">{c.durationMonths} months</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{c.installmentsCount} installments</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{c.batchCount} batches</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{c.studentCount} students</span>
                </div>
                {c.teacherName && <p className="text-[11px] text-slate-500">Lead: {c.teacherName}</p>}
              </div>
            ))}
          </div>
        )
      )}

      {/* Batches List */}
      {section === 'batches' && (
        batches.length === 0 ? (
          <EmptyState icon={CalendarClock} title="No batches created" description="Schedule batches and assign instructors and students." />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {batches.map((b) => {
              const fillPct = b.capacity > 0 ? Math.min(100, Math.round((b.studentCount / b.capacity) * 100)) : 0;
              return (
                <div key={b.id} className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-mono text-slate-500">{b.code} · {b.room}</p>
                      <h3 className="text-sm font-bold text-[#0F2547] mt-0.5">{b.name}</h3>
                      <p className="text-xs text-slate-600 truncate">{b.courseName}</p>
                    </div>
                    <StatusText status={b.status} />
                  </div>
                  <p className="text-xs text-slate-600">
                    {b.scheduleDays} · {b.startTime}–{b.endTime}
                  </p>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] text-slate-500 tabular-nums">
                      <span>{b.teacherName || 'Unassigned faculty'}</span>
                      <span>{b.studentCount}/{b.capacity} seats</span>
                    </div>
                    <ProgressBar value={fillPct} tone={fillPct >= 90 ? 'amber' : 'navy'} height="h-1.5" />
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}

      {/* Course Duration Tracker */}
      {section === 'tracker' && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            {([
              { id: 'all' as const, label: 'All' },
              { id: 'active' as const, label: 'Active' },
              { id: 'almost' as const, label: 'Almost Completed' },
              { id: 'overdue' as const, label: 'Overdue' },
              { id: 'completed' as const, label: 'Completed' },
            ]).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setTrackerFilter(f.id)}
                className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  trackerFilter === f.id
                    ? 'bg-[#0F2547] text-white'
                    : 'bg-white border border-slate-200 text-slate-600'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {trackerLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-32 bg-white rounded-2xl border border-slate-200/70 animate-pulse" />
              ))}
            </div>
          ) : trackerItems.length === 0 ? (
            <EmptyState icon={Clock} title="No matching enrollments" description="Adjust your duration filter to view other student timelines." />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {trackerItems.map((item) => (
                <div key={item.id} className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#0F2547] truncate">{item.studentName}</p>
                      <p className="text-xs text-slate-600 truncate">{item.courseName}</p>
                    </div>
                    <StatusText status={item.effectiveStatus === 'almost' ? 'almost' : item.effectiveStatus} />
                  </div>

                  <div className="space-y-1.5">
                    <ProgressBar
                      value={item.status === 'completed' ? 100 : item.progressPct}
                      tone={
                        item.effectiveStatus === 'completed'
                          ? 'emerald'
                          : item.effectiveStatus === 'overdue'
                            ? 'rose'
                            : item.effectiveStatus === 'almost'
                              ? 'amber'
                              : 'navy'
                      }
                    />
                    <div className="flex justify-between text-[11px] text-slate-600 tabular-nums">
                      <span>{item.completedMonths}/{item.totalMonths} mo completed</span>
                      <span className="font-semibold">{item.status === 'completed' ? '100%' : `${item.progressPct}%`}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 bg-[#F4F6FA] rounded-xl p-2.5 tabular-nums">
                    <div>
                      <span className="text-slate-400 block">Start</span>
                      <span className="font-semibold text-slate-800">{item.startDate}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Expected End</span>
                      <span className="font-semibold text-slate-800">{item.expectedEndDate}</span>
                    </div>
                  </div>

                  {item.extensions.length > 0 && (
                    <div className="text-[11px] text-slate-500">
                      Extended {item.extensions.length}x · Latest: +{item.extensions[0].extraMonths} mo ({item.extensions[0].reason})
                    </div>
                  )}

                  {canManage && item.status !== 'completed' && (
                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setExtendItem(item)}
                        className={`${secondaryBtnCls} flex-1 min-h-[38px] text-xs`}
                      >
                        Extend
                      </button>
                      <button
                        type="button"
                        onClick={() => handleComplete(item)}
                        className={`${primaryBtnCls} flex-1 min-h-[38px] text-xs`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Mark Complete
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Add Course Sheet */}
      <BottomSheet
        open={courseOpen}
        onClose={() => setCourseOpen(false)}
        title="Add New Course"
        footer={
          <button type="submit" form="course-form" disabled={saving} className={`${primaryBtnCls} w-full`}>
            {saving ? 'Saving...' : 'Create Course'}
          </button>
        }
      >
        <form id="course-form" onSubmit={handleAddCourse} className="space-y-3.5">
          <div>
            <label className={labelCls}>Course Name *</label>
            <input required value={courseForm.name} onChange={(e) => setCourseForm({ ...courseForm, name: e.target.value })} placeholder="e.g. Digital Marketing Mastery" className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Category</label>
              <select value={courseForm.category} onChange={(e) => setCourseForm({ ...courseForm, category: e.target.value })} className={inputCls}>
                <option value="Diploma">Diploma</option>
                <option value="Certification">Certification</option>
                <option value="Vocational">Vocational</option>
                <option value="Crash Course">Crash Course</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Duration (Months) *</label>
              <input required type="number" min="1" max="60" value={courseForm.durationMonths} onChange={(e) => setCourseForm({ ...courseForm, durationMonths: e.target.value })} className={inputCls} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Total Fee ({sym}) *</label>
              <input required type="number" min="0" value={courseForm.totalFee} onChange={(e) => setCourseForm({ ...courseForm, totalFee: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Installments</label>
              <input required type="number" min="1" max="24" value={courseForm.installmentsCount} onChange={(e) => setCourseForm({ ...courseForm, installmentsCount: e.target.value })} className={inputCls} />
            </div>
          </div>
          <div>
            <label className={labelCls}>Lead Instructor</label>
            <select value={courseForm.teacherId} onChange={(e) => setCourseForm({ ...courseForm, teacherId: e.target.value })} className={inputCls}>
              <option value="">Assign later</option>
              {teachers.map((t) => <option key={t.id} value={t.id}>{t.fullName}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Description</label>
            <textarea rows={2} value={courseForm.description} onChange={(e) => setCourseForm({ ...courseForm, description: e.target.value })} className={`${inputCls} py-2.5`} placeholder="Key topics and outcomes" />
          </div>
        </form>
      </BottomSheet>

      {/* Add Batch Sheet */}
      <BottomSheet
        open={batchOpen}
        onClose={() => setBatchOpen(false)}
        title="Create Batch"
        footer={
          <button type="submit" form="batch-form" disabled={saving} className={`${primaryBtnCls} w-full`}>
            {saving ? 'Saving...' : 'Create Batch'}
          </button>
        }
      >
        <form id="batch-form" onSubmit={handleAddBatch} className="space-y-3.5">
          <div>
            <label className={labelCls}>Batch Name *</label>
            <input required value={batchForm.name} onChange={(e) => setBatchForm({ ...batchForm, name: e.target.value })} placeholder="e.g. Morning Batch C" className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Course *</label>
            <select required value={batchForm.courseId} onChange={(e) => setBatchForm({ ...batchForm, courseId: e.target.value })} className={inputCls}>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Start Date</label>
              <input required type="date" value={batchForm.startDate} onChange={(e) => setBatchForm({ ...batchForm, startDate: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Instructor</label>
              <select value={batchForm.teacherId} onChange={(e) => setBatchForm({ ...batchForm, teacherId: e.target.value })} className={inputCls}>
                <option value="">Assign later</option>
                {teachers.map((t) => <option key={t.id} value={t.id}>{t.fullName}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className={labelCls}>Schedule Days</label>
            <input value={batchForm.scheduleDays} onChange={(e) => setBatchForm({ ...batchForm, scheduleDays: e.target.value })} placeholder="Mon, Wed, Fri" className={inputCls} />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className={labelCls}>Start</label>
              <input type="time" value={batchForm.startTime} onChange={(e) => setBatchForm({ ...batchForm, startTime: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>End</label>
              <input type="time" value={batchForm.endTime} onChange={(e) => setBatchForm({ ...batchForm, endTime: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Capacity</label>
              <input type="number" min="1" value={batchForm.capacity} onChange={(e) => setBatchForm({ ...batchForm, capacity: e.target.value })} className={inputCls} />
            </div>
          </div>
        </form>
      </BottomSheet>

      {/* Extend Course Duration Sheet */}
      <BottomSheet
        open={Boolean(extendItem)}
        onClose={() => setExtendItem(null)}
        title="Extend Course Duration"
        subtitle={extendItem ? `${extendItem.studentName} · Current end ${extendItem.expectedEndDate}` : undefined}
        footer={
          <button type="submit" form="extend-form" disabled={saving} className={`${primaryBtnCls} w-full`}>
            {saving ? 'Updating...' : 'Confirm Extension'}
          </button>
        }
      >
        <form id="extend-form" onSubmit={handleExtend} className="space-y-3.5">
          <div>
            <label className={labelCls}>Extra Months</label>
            <input required type="number" min="1" max="24" value={extMonths} onChange={(e) => setExtMonths(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Reason *</label>
            <textarea required rows={3} value={extReason} onChange={(e) => setExtReason(e.target.value)} placeholder="Explain why duration is being extended..." className={`${inputCls} py-2.5`} />
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}
