import React from 'react';
import {
  UserPlus,
  CalendarCheck,
  IndianRupee,
  Award,
  ChevronRight,
  Users,
  Clock,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import type { DashboardData, InstituteSettings, NavTab } from '../types';
import { formatMoney } from '../lib/pdf';
import { AvatarInitials, ProgressBar, PWAInstallCard, StatusText } from './ui';

export function DashboardView({
  data,
  loading,
  settings,
  userRole,
  onNavigate,
  onQuickAction,
  onOpenStudent,
}: {
  data: DashboardData | null;
  loading: boolean;
  settings: InstituteSettings;
  userRole: string;
  onNavigate: (tab: NavTab) => void;
  onQuickAction: (action: 'add_student' | 'mark_attendance' | 'add_payment' | 'issue_cert') => void;
  onOpenStudent: (id: number) => void;
}) {
  const sym = settings.currencySymbol || '₹';

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-24 bg-white rounded-2xl border border-slate-200/70 animate-pulse" />
          ))}
        </div>
        <div className="h-32 bg-white rounded-2xl border border-slate-200/70 animate-pulse" />
      </div>
    );
  }

  if (!data) return null;

  const { stats } = data;
  const maxBar = Math.max(1, ...data.attendanceOverview.map((d) => d.total));
  const collectionPct = stats.totalBilled > 0 ? Math.round((stats.totalVerifiedCollected / stats.totalBilled) * 100) : 0;

  return (
    <div className="space-y-5">
      {/* Executive Welcome Card (navy focal anchor) */}
      <div className="bg-[#0F2547] rounded-3xl p-5 text-white shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-blue-200 font-medium">Today&apos;s Operations</p>
            <h2 className="text-2xl sm:text-3xl font-display font-bold tabular-nums mt-1">
              {formatMoney(stats.totalVerifiedCollected, sym)}
            </h2>
            <p className="text-xs text-slate-300 mt-1 tabular-nums">
              Verified fee collection · {collectionPct}% of {formatMoney(stats.totalBilled, sym)} billed
            </p>
          </div>
          <div className="text-right shrink-0">
            <p className="text-xs text-blue-200">Attendance</p>
            <p className="text-2xl font-display font-bold tabular-nums mt-0.5">
              {stats.todayTotalMarked > 0 ? `${stats.todayAttendancePct}%` : '—'}
            </p>
            <p className="text-[11px] text-slate-300 tabular-nums">
              {stats.todayPresentCount}/{stats.todayTotalMarked} today
            </p>
          </div>
        </div>
        <div className="mt-4">
          <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
            <div className="h-full bg-blue-400 rounded-full transition-all" style={{ width: `${collectionPct}%` }} />
          </div>
        </div>
      </div>

      {/* Quick Actions — large thumb-friendly targets */}
      <section aria-label="Quick actions">
        <div className="grid grid-cols-4 gap-2 sm:gap-3">
          {[
            { id: 'add_student' as const, label: 'Add Student', icon: UserPlus, show: userRole !== 'teacher' },
            { id: 'mark_attendance' as const, label: 'Attendance', icon: CalendarCheck, show: true },
            { id: 'add_payment' as const, label: 'Add Payment', icon: IndianRupee, show: userRole !== 'teacher' },
            { id: 'issue_cert' as const, label: 'Certificate', icon: Award, show: userRole === 'super_admin' || userRole === 'admin' },
          ]
            .filter((a) => a.show)
            .map((act) => (
              <button
                key={act.id}
                type="button"
                onClick={() => onQuickAction(act.id)}
                className="min-h-[76px] px-1.5 py-2.5 rounded-2xl bg-white border border-slate-200/80 flex flex-col items-center justify-center gap-1.5 hover:border-[#0F2547]/40 active:scale-[0.98] transition-all"
              >
                <span className="w-9 h-9 rounded-xl bg-[#F2F5FA] text-[#0F2547] flex items-center justify-center">
                  <act.icon className="w-[18px] h-[18px]" />
                </span>
                <span className="text-[11px] font-semibold text-slate-800 leading-tight text-center truncate w-full">
                  {act.label}
                </span>
              </button>
            ))}
        </div>
      </section>

      {/* 6 Core KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('students')}
          className="text-left bg-white rounded-2xl border border-slate-200/80 p-4 hover:border-slate-300 transition-colors"
        >
          <p className="text-xs text-slate-500 font-medium flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-[#0F2547]" />
            Total Students
          </p>
          <p className="text-2xl font-display font-bold text-[#0F2547] tabular-nums mt-1.5">
            {stats.totalStudents}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">{stats.activeStudents} active now</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('attendance')}
          className="text-left bg-white rounded-2xl border border-slate-200/80 p-4 hover:border-slate-300 transition-colors"
        >
          <p className="text-xs text-slate-500 font-medium flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-700" />
            Active Students
          </p>
          <p className="text-2xl font-display font-bold text-[#0F2547] tabular-nums mt-1.5">
            {stats.activeStudents}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            {stats.totalStudents > 0 ? `${Math.round((stats.activeStudents / stats.totalStudents) * 100)}% enrolled` : '0%'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('fees')}
          className="text-left bg-white rounded-2xl border border-slate-200/80 p-4 hover:border-slate-300 transition-colors"
        >
          <p className="text-xs text-slate-500 font-medium flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-rose-700" />
            Pending Fees
          </p>
          <p className="text-xl sm:text-2xl font-display font-bold text-[#0F2547] tabular-nums mt-1.5 truncate">
            {formatMoney(stats.pendingFeesTotal, sym)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Verified balance due</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('payments')}
          className="text-left bg-white rounded-2xl border border-slate-200/80 p-4 hover:border-slate-300 transition-colors"
        >
          <p className="text-xs text-slate-500 font-medium flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
            Pending Verify
          </p>
          <p className="text-2xl font-display font-bold text-[#0F2547] tabular-nums mt-1.5">
            {stats.pendingVerificationCount}
          </p>
          <p className="text-[11px] text-amber-700 font-medium mt-0.5 tabular-nums">
            {formatMoney(stats.pendingVerificationAmount, sym)} awaiting
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('attendance')}
          className="text-left bg-white rounded-2xl border border-slate-200/80 p-4 hover:border-slate-300 transition-colors"
        >
          <p className="text-xs text-slate-500 font-medium">Today&apos;s Attendance</p>
          <p className="text-2xl font-display font-bold text-[#0F2547] tabular-nums mt-1.5">
            {stats.todayTotalMarked > 0 ? `${stats.todayAttendancePct}%` : '—'}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            {stats.todayPresentCount} present · {stats.todayTotalMarked} marked
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('certificates')}
          className="text-left bg-white rounded-2xl border border-slate-200/80 p-4 hover:border-slate-300 transition-colors"
        >
          <p className="text-xs text-slate-500 font-medium flex items-center gap-1.5">
            <Award className="w-3.5 h-3.5 text-blue-700" />
            Certificates
          </p>
          <p className="text-2xl font-display font-bold text-[#0F2547] tabular-nums mt-1.5">
            {stats.certificatesIssued}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">QR-verified issued</p>
        </button>
      </section>

      {/* Main 2-column responsive content area */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 7-Day Attendance Overview */}
        <section className="bg-white rounded-2xl border border-slate-200/80 p-4">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-[#0F2547]">Attendance Overview</h3>
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="text-xs font-semibold text-blue-700 hover:underline"
            >
              Mark today
            </button>
          </div>
          <div className="grid grid-cols-7 gap-2 items-end h-32">
            {data.attendanceOverview.map((d) => {
              const presentPct = d.total > 0 ? Math.round(((d.present + d.late) / d.total) * 100) : 0;
              const barHeight = d.total > 0 ? Math.max(12, Math.round((d.total / maxBar) * 100)) : 8;
              return (
                <div key={d.date} className="flex flex-col items-center justify-end h-full gap-1.5">
                  <span className="text-[10px] font-medium text-slate-500 tabular-nums">
                    {d.total > 0 ? `${presentPct}%` : '-'}
                  </span>
                  <div className="w-full max-w-[28px] h-20 rounded-lg bg-slate-100 flex items-end overflow-hidden">
                    <div
                      className={`w-full rounded-lg transition-all ${
                        d.total === 0 ? 'bg-slate-200' : presentPct >= 75 ? 'bg-[#0F2547]' : 'bg-amber-500'
                      }`}
                      style={{ height: `${barHeight}%` }}
                    />
                  </div>
                  <span className="text-[11px] font-medium text-slate-600">{d.label}</span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Upcoming Course Completions */}
        <section className="bg-white rounded-2xl border border-slate-200/80 p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-[#0F2547]">Upcoming Course Completions</h3>
            <button
              type="button"
              onClick={() => onNavigate('courses')}
              className="text-xs font-semibold text-blue-700 hover:underline"
            >
              Tracker
            </button>
          </div>
          {data.upcomingCompletions.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No courses completing within 60 days.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.upcomingCompletions.map((item) => (
                <button
                  key={item.enrollmentId}
                  type="button"
                  onClick={() => onOpenStudent(item.studentId)}
                  className="w-full py-2.5 text-left hover:bg-slate-50 -mx-2 px-2 rounded-xl transition-colors"
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-semibold text-slate-900 truncate">{item.studentName}</span>
                    <span className={`text-[11px] font-semibold tabular-nums shrink-0 ${item.isOverdue ? 'text-rose-700' : 'text-slate-600'}`}>
                      {item.isOverdue ? 'Overdue' : `${item.daysRemaining}d left`}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 truncate mb-1.5">
                    {item.courseName} · Ends {item.expectedEndDate}
                  </p>
                  <ProgressBar
                    value={item.progressPct}
                    tone={item.isOverdue ? 'rose' : item.progressPct >= 80 ? 'amber' : 'navy'}
                    height="h-1.5"
                  />
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Recent Admissions */}
        <section className="bg-white rounded-2xl border border-slate-200/80 p-4">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-bold text-[#0F2547]">Recent Admissions</h3>
            <button
              type="button"
              onClick={() => onNavigate('students')}
              className="text-xs font-semibold text-blue-700 hover:underline"
            >
              View all
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {data.recentAdmissions.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onOpenStudent(s.id)}
                className="w-full py-2.5 flex items-center gap-3 text-left hover:bg-slate-50 -mx-2 px-2 rounded-xl transition-colors"
              >
                <AvatarInitials name={s.fullName} fileId={s.photoFileId} size="sm" />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-slate-900 truncate">{s.fullName}</p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {s.studentCode} · {s.courseName || 'Unassigned'}
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            ))}
          </div>
        </section>

        {/* Recent Payments & Pending Fees */}
        <section className="bg-white rounded-2xl border border-slate-200/80 p-4">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-bold text-[#0F2547]">Recent Payments</h3>
            <button
              type="button"
              onClick={() => onNavigate('fees')}
              className="text-xs font-semibold text-blue-700 hover:underline"
            >
              All fees
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {data.recentPayments.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onNavigate('payments')}
                className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 -mx-2 px-2 rounded-xl transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 truncate">{p.studentName}</p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {p.method.toUpperCase()} · {p.paymentDate}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-xs font-bold text-[#0F2547] tabular-nums">{formatMoney(p.amount, sym)}</p>
                  <StatusText status={p.status} />
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>

      {/* Pending Fee Balances Strip */}
      <section className="bg-white rounded-2xl border border-slate-200/80 p-4">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-bold text-[#0F2547]">Top Pending Fees</h3>
          <button
            type="button"
            onClick={() => onNavigate('fees')}
            className="text-xs font-semibold text-blue-700 hover:underline"
          >
            Manage fees
          </button>
        </div>
        {data.pendingFees.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">All student fees are cleared.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {data.pendingFees.map((f) => (
              <button
                key={f.studentId}
                type="button"
                onClick={() => onOpenStudent(f.studentId)}
                className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 -mx-2 px-2 rounded-xl transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 truncate">{f.fullName}</p>
                  <p className="text-[11px] text-slate-500 truncate">{f.courseName}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-xs font-bold text-rose-700 tabular-nums">{formatMoney(f.balance, sym)}</p>
                  <p className="text-[10px] text-slate-500 tabular-nums">of {formatMoney(f.totalFee, sym)}</p>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Install prompt banner */}
      <PWAInstallCard />
    </div>
  );
}
