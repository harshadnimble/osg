import React, { useEffect, useState, useCallback } from 'react';
import { Calendar, Check, Users, Save, AlertCircle } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { enqueueAttendanceAction, useOnlineStatus } from '../lib/pwa';
import type { AttendanceRow, Batch } from '../types';
import { AvatarInitials, EmptyState, inputCls, primaryBtnCls } from './ui';

type AttStatus = 'present' | 'absent' | 'late' | 'leave';

export function AttendanceView({
  batches,
  userRole,
  onNotify,
  onRefreshDashboard,
  onQueueChanged,
}: {
  batches: Batch[];
  userRole: string;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  onRefreshDashboard: () => void;
  onQueueChanged: () => void;
}) {
  const isOnline = useOnlineStatus();
  const canEditExisting = userRole === 'super_admin' || userRole === 'admin' || userRole === 'teacher';

  const [mode, setMode] = useState<'mark' | 'calendar'>('mark');
  const [selectedBatchId, setSelectedBatchId] = useState<string>(batches[0]?.id ? String(batches[0].id) : '');
  const [date, setDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [month, setMonth] = useState<string>(new Date().toISOString().slice(0, 7));

  const [rows, setRows] = useState<AttendanceRow[]>([]);
  const [draft, setDraft] = useState<Map<number, AttStatus>>(new Map());
  const [alreadySavedCount, setAlreadySavedCount] = useState(0);
  const [editMode, setEditMode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [calendarDays, setCalendarDays] = useState<
    Array<{ date: string; present: number; absent: number; late: number; leave: number; total: number }>
  >([]);

  useEffect(() => {
    if (!selectedBatchId && batches[0]?.id) {
      setSelectedBatchId(String(batches[0].id));
    }
  }, [batches, selectedBatchId]);

  const loadDay = useCallback(async () => {
    if (!selectedBatchId) return;
    setLoading(true);
    try {
      const res = await authFetch(`/api/attendance?batchId=${encodeURIComponent(selectedBatchId)}&date=${encodeURIComponent(date)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load attendance');
      setRows(data.rows || []);
      setAlreadySavedCount(data.alreadySavedCount || 0);
      setEditMode(false);
      const nextDraft = new Map<number, AttStatus>();
      for (const r of (data.rows || []) as AttendanceRow[]) {
        if (r.status) nextDraft.set(r.studentId, r.status);
      }
      setDraft(nextDraft);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load batch roster', 'error');
    } finally {
      setLoading(false);
    }
  }, [selectedBatchId, date, onNotify]);

  const loadCalendar = useCallback(async () => {
    if (!selectedBatchId) return;
    try {
      const res = await authFetch(`/api/attendance/calendar?batchId=${encodeURIComponent(selectedBatchId)}&month=${encodeURIComponent(month)}`);
      const data = await res.json();
      if (res.ok) setCalendarDays(data.days || []);
    } catch {
      // Quiet fallback
    }
  }, [selectedBatchId, month]);

  useEffect(() => {
    if (mode === 'mark') loadDay();
    else loadCalendar();
  }, [mode, loadDay, loadCalendar]);

  const setOne = (studentId: number, status: AttStatus) => {
    if (alreadySavedCount > 0 && !editMode && draft.has(studentId)) return;
    setDraft((prev) => {
      const next = new Map(prev);
      next.set(studentId, status);
      return next;
    });
  };

  const setBulk = (status: AttStatus) => {
    const next = new Map<number, AttStatus>();
    for (const r of rows) next.set(r.studentId, status);
    setDraft(next);
  };

  const handleSave = async () => {
    const entries = rows
      .filter((r) => draft.has(r.studentId))
      .map((r) => ({ studentId: r.studentId, status: draft.get(r.studentId)! }));

    if (entries.length === 0) {
      onNotify('Mark at least one student before saving.', 'error');
      return;
    }

    if (!isOnline) {
      enqueueAttendanceAction({
        batchId: Number(selectedBatchId),
        date,
        allowEdit: editMode,
        entries,
      });
      onQueueChanged();
      onNotify('Saved attendance draft offline. It will sync when online.', 'info');
      return;
    }

    setSaving(true);
    try {
      const res = await authFetch('/api/attendance/bulk', {
        method: 'POST',
        body: JSON.stringify({
          batchId: Number(selectedBatchId),
          date,
          allowEdit: editMode,
          entries,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save attendance');
      onNotify(`Saved: ${data.insertedCount} new, ${data.updatedCount} updated.`, 'success');
      loadDay();
      onRefreshDashboard();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Monthly calendar grid computation
  const [yr, mo] = month.split('-').map(Number);
  const daysInMonth = new Date(yr, mo, 0).getDate();
  const firstWeekday = new Date(yr, mo - 1, 1).getDay();
  const dayStatsMap = new Map(calendarDays.map((d) => [d.date, d]));

  const summary = {
    present: Array.from(draft.values()).filter((v) => v === 'present').length,
    absent: Array.from(draft.values()).filter((v) => v === 'absent').length,
    late: Array.from(draft.values()).filter((v) => v === 'late').length,
    leave: Array.from(draft.values()).filter((v) => v === 'leave').length,
  };

  return (
    <div className="space-y-4">
      {/* Mode switcher */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl max-w-xs">
        <button
          type="button"
          onClick={() => setMode('mark')}
          className={`flex-1 min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
            mode === 'mark' ? 'bg-white text-[#0F2547] shadow-sm' : 'text-slate-600'
          }`}
        >
          Daily Sheet
        </button>
        <button
          type="button"
          onClick={() => setMode('calendar')}
          className={`flex-1 min-h-[38px] rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 ${
            mode === 'calendar' ? 'bg-white text-[#0F2547] shadow-sm' : 'text-slate-600'
          }`}
        >
          <Calendar className="w-3.5 h-3.5" />
          Calendar
        </button>
      </div>

      {/* Batch & Date Selectors */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-white rounded-2xl border border-slate-200/80 p-3.5">
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Batch</label>
          <select
            value={selectedBatchId}
            onChange={(e) => setSelectedBatchId(e.target.value)}
            className={inputCls}
          >
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} · {b.startTime}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">
            {mode === 'mark' ? 'Attendance Date' : 'Month'}
          </label>
          {mode === 'mark' ? (
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
          ) : (
            <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className={inputCls} />
          )}
        </div>
      </div>

      {mode === 'mark' ? (
        <>
          {/* Duplicate prevention notice */}
          {alreadySavedCount > 0 && (
            <div className="bg-[#F2F5FA] border border-slate-200 rounded-2xl p-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-[#0F2547]">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>
                  {alreadySavedCount} record(s) already saved for {date}.
                </span>
              </div>
              {canEditExisting && !editMode && (
                <button
                  type="button"
                  onClick={() => setEditMode(true)}
                  className="text-xs font-bold text-blue-700 whitespace-nowrap"
                >
                  Edit saved
                </button>
              )}
            </div>
          )}

          {/* Bulk actions & live tally */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={alreadySavedCount > 0 && !editMode}
                onClick={() => setBulk('present')}
                className="min-h-[38px] px-3 rounded-xl bg-emerald-700 text-white text-xs font-semibold disabled:opacity-40"
              >
                All Present
              </button>
              <button
                type="button"
                disabled={alreadySavedCount > 0 && !editMode}
                onClick={() => setBulk('absent')}
                className="min-h-[38px] px-3 rounded-xl bg-white border border-slate-200 text-rose-700 text-xs font-semibold disabled:opacity-40"
              >
                All Absent
              </button>
            </div>
            <div className="text-xs text-slate-600 tabular-nums">
              <span className="font-semibold text-emerald-700">{summary.present}P</span> ·{' '}
              <span className="font-semibold text-rose-700">{summary.absent}A</span> ·{' '}
              <span className="font-semibold text-amber-700">{summary.late}L</span> ·{' '}
              <span className="font-semibold text-slate-700">{summary.leave}LV</span>
            </div>
          </div>

          {loading ? (
            <div className="space-y-2.5">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-20 bg-white rounded-2xl border border-slate-200/70 animate-pulse" />
              ))}
            </div>
          ) : rows.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No students in this batch"
              description="Assign students to this batch in the Students tab to start marking attendance."
            />
          ) : (
            <div className="space-y-2.5 pb-16">
              {rows.map((r) => {
                const st = draft.get(r.studentId) ?? null;
                const locked = r.alreadyMarked && !editMode;
                return (
                  <div
                    key={r.studentId}
                    className="bg-white rounded-2xl border border-slate-200/80 p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center gap-3">
                      <AvatarInitials name={r.fullName} fileId={r.photoFileId} size="sm" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">{r.fullName}</p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {r.studentCode} · {r.attendancePct}% overall
                        </p>
                      </div>
                      {r.alreadyMarked && !editMode && (
                        <span className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                          <Check className="w-3.5 h-3.5" /> Saved
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {([
                        { id: 'present' as const, label: 'Present', active: 'bg-emerald-700 text-white border-emerald-700' },
                        { id: 'absent' as const, label: 'Absent', active: 'bg-rose-700 text-white border-rose-700' },
                        { id: 'late' as const, label: 'Late', active: 'bg-amber-600 text-white border-amber-600' },
                        { id: 'leave' as const, label: 'Leave', active: 'bg-[#0F2547] text-white border-[#0F2547]' },
                      ]).map((btn) => (
                        <button
                          key={btn.id}
                          type="button"
                          disabled={locked}
                          onClick={() => setOne(r.studentId, btn.id)}
                          className={`min-h-[42px] rounded-xl text-xs font-semibold border transition-all disabled:opacity-70 ${
                            st === btn.id
                              ? btn.active
                              : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {btn.label}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Sticky save bar above bottom nav */}
          {rows.length > 0 && (
            <div className="sticky bottom-20 lg:bottom-4 z-20 pt-2">
              <button
                type="button"
                onClick={handleSave}
                disabled={saving || (alreadySavedCount > 0 && !editMode && rows.every((r) => r.alreadyMarked))}
                className={`${primaryBtnCls} w-full min-h-[48px] shadow-lg shadow-[#0F2547]/20`}
              >
                <Save className="w-4 h-4" />
                {saving ? 'Saving attendance...' : !isOnline ? 'Queue Offline Attendance' : editMode ? 'Update Saved Attendance' : 'Save Attendance'}
              </button>
            </div>
          )}
        </>
      ) : (
        /* Monthly Calendar View */
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4">
          <div className="grid grid-cols-7 gap-1 text-center mb-2">
            {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((wd, i) => (
              <span key={i} className="text-[11px] font-semibold text-slate-400 py-1">{wd}</span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: firstWeekday }).map((_, i) => (
              <div key={`empty-${i}`} />
            ))}
            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const dayNum = idx + 1;
              const iso = `${month}-${String(dayNum).padStart(2, '0')}`;
              const stat = dayStatsMap.get(iso);
              const pct = stat && stat.total > 0 ? Math.round(((stat.present + stat.late) / stat.total) * 100) : null;
              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => {
                    setDate(iso);
                    setMode('mark');
                  }}
                  className={`min-h-[48px] rounded-xl flex flex-col items-center justify-center border text-xs transition-colors ${
                    pct === null
                      ? 'bg-slate-50 border-slate-100 text-slate-600'
                      : pct >= 75
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900 font-semibold'
                        : 'bg-amber-50 border-amber-200 text-amber-900 font-semibold'
                  }`}
                >
                  <span className="tabular-nums">{dayNum}</span>
                  {pct !== null && <span className="text-[9px] tabular-nums opacity-80">{pct}%</span>}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-slate-500 mt-3 text-center">
            Tap any day to open or review its attendance sheet.
          </p>
        </div>
      )}
    </div>
  );
}
