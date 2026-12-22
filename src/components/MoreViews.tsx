import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  CalendarClock,
  CreditCard,
  Award,
  GraduationCap,
  BarChart3,
  Settings,
  ChevronRight,
  Plus,
  Download,
  FileSpreadsheet,
  LogOut,
  LogIn,
  Shield,
  History,
} from 'lucide-react';
import { authFetch, signInWithGoogle } from '../lib/firebase';
import { exportReportExcel, exportReportPDF } from '../lib/pdf';
import type { InstituteSettings, NavTab, Profile, Teacher } from '../types';
import {
  AvatarInitials,
  BottomSheet,
  inputCls,
  labelCls,
  primaryBtnCls,
  PWAInstallCard,
} from './ui';

export function MoreMenuView({
  onNavigate,
  userRole,
}: {
  onNavigate: (tab: NavTab) => void;
  userRole: string;
}) {
  const items: Array<{ id: NavTab; label: string; desc: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'courses', label: 'Courses & Duration', desc: 'Programs, fees & timelines', icon: BookOpen },
    { id: 'batches', label: 'Batches', desc: 'Class schedules & capacity', icon: CalendarClock },
    { id: 'payments', label: 'Payment Verification', desc: 'UPI proofs, approvals & receipts', icon: CreditCard },
    { id: 'certificates', label: 'Certificates', desc: 'Generate A4 PDFs & QR codes', icon: Award },
    { id: 'teachers', label: 'Teachers', desc: 'Faculty directory & subjects', icon: GraduationCap },
    { id: 'reports', label: 'Reports', desc: 'PDF & Excel institute exports', icon: BarChart3 },
    { id: 'settings', label: 'Settings & App', desc: `Branding, UPI, PWA${userRole === 'super_admin' ? ' & roles' : ''}`, icon: Settings },
  ];

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200/80 divide-y divide-slate-100 overflow-hidden">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onNavigate(item.id)}
            className="w-full min-h-[64px] px-4 py-3 flex items-center gap-3.5 text-left hover:bg-slate-50 active:bg-slate-100 transition-colors"
          >
            <span className="w-10 h-10 rounded-xl bg-[#F2F5FA] text-[#0F2547] flex items-center justify-center shrink-0">
              <item.icon className="w-5 h-5" />
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-[#0F2547]">{item.label}</p>
              <p className="text-xs text-slate-500 truncate">{item.desc}</p>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        ))}
      </div>

      <PWAInstallCard />
    </div>
  );
}

export function TeachersView({
  teachers,
  userRole,
  onReload,
  onNotify,
}: {
  teachers: Teacher[];
  userRole: string;
  onReload: () => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const canManage = userRole === 'super_admin' || userRole === 'admin';
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ fullName: '', phone: '', email: '', specialization: '', qualification: '' });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await authFetch('/api/teachers', { method: 'POST', body: JSON.stringify(form) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not add teacher');
      setOpen(false);
      setForm({ fullName: '', phone: '', email: '', specialization: '', qualification: '' });
      await onReload();
      onNotify('Instructor added.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-slate-600">{teachers.length} active faculty member(s)</p>
        {canManage && (
          <button type="button" onClick={() => setOpen(true)} className={`${primaryBtnCls} min-h-[38px] text-xs px-3.5`}>
            <Plus className="w-4 h-4" />
            Add Teacher
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {teachers.map((t) => (
          <div key={t.id} className="bg-white rounded-2xl border border-slate-200/80 p-4 flex items-start gap-3">
            <AvatarInitials name={t.fullName} size="md" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-[#0F2547] truncate">{t.fullName}</p>
              <p className="text-xs text-slate-600 truncate">{t.specialization || t.qualification || 'Faculty'}</p>
              <p className="text-[11px] font-mono text-slate-500 mt-1">{t.employeeCode} · {t.phone}</p>
            </div>
          </div>
        ))}
      </div>

      <BottomSheet
        open={open}
        onClose={() => setOpen(false)}
        title="Add Instructor"
        footer={<button type="submit" form="teacher-form" disabled={saving} className={`${primaryBtnCls} w-full`}>{saving ? 'Saving...' : 'Save Instructor'}</button>}
      >
        <form id="teacher-form" onSubmit={handleSave} className="space-y-3.5">
          <div>
            <label className={labelCls}>Full Name *</label>
            <input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Phone *</label>
              <input required type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Email</label>
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputCls} />
            </div>
          </div>
          <div>
            <label className={labelCls}>Specialization</label>
            <input value={form.specialization} onChange={(e) => setForm({ ...form, specialization: e.target.value })} placeholder="e.g. Web Development" className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Qualification</label>
            <input value={form.qualification} onChange={(e) => setForm({ ...form, qualification: e.target.value })} placeholder="e.g. M.Tech CS" className={inputCls} />
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}

export function ReportsView({
  settings,
  onNotify,
}: {
  settings: InstituteSettings;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const reports = [
    { id: 'students', title: 'Student Reports', desc: 'Complete directory, courses, batches & status' },
    { id: 'attendance', title: 'Attendance Reports', desc: 'Present, late, absent & attendance percentages' },
    { id: 'fees', title: 'Fee Reports', desc: 'All submitted & verified fee transactions' },
    { id: 'pending-payments', title: 'Pending Payment Reports', desc: 'Outstanding balances by student' },
    { id: 'courses', title: 'Course Completion Reports', desc: 'Duration tracker, progress & overdue courses' },
    { id: 'certificates', title: 'Certificate Reports', desc: 'Issued & revoked certificates with QR codes' },
  ];

  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ title: string; columns: string[]; rows: (string | number)[][] } | null>(null);

  const runExport = async (id: string, mode: 'pdf' | 'xlsx' | 'preview') => {
    setLoadingId(`${id}-${mode}`);
    try {
      const res = await authFetch(`/api/reports/${id}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not generate report');
      if (mode === 'pdf') {
        exportReportPDF(data.title, data.columns, data.rows, settings);
        onNotify(`${data.title} PDF downloaded.`, 'success');
      } else if (mode === 'xlsx') {
        exportReportExcel(data.title, data.columns, data.rows);
        onNotify(`${data.title} Excel file downloaded.`, 'success');
      } else {
        setPreview(data);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Export failed', 'error');
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-600">Download real-time database reports as formatted PDF or Excel (.xlsx).</p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {reports.map((r) => (
          <div key={r.id} className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
            <div>
              <h3 className="text-sm font-bold text-[#0F2547]">{r.title}</h3>
              <p className="text-xs text-slate-500 mt-0.5">{r.desc}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={loadingId === `${r.id}-pdf`}
                onClick={() => runExport(r.id, 'pdf')}
                className="flex-1 min-h-[40px] rounded-xl bg-[#0F2547] text-white text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                PDF
              </button>
              <button
                type="button"
                disabled={loadingId === `${r.id}-xlsx`}
                onClick={() => runExport(r.id, 'xlsx')}
                className="flex-1 min-h-[40px] rounded-xl bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Excel
              </button>
              <button
                type="button"
                onClick={() => runExport(r.id, 'preview')}
                className="min-h-[40px] px-3 rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold"
              >
                View
              </button>
            </div>
          </div>
        ))}
      </div>

      <BottomSheet
        open={Boolean(preview)}
        onClose={() => setPreview(null)}
        title={preview?.title || 'Report Preview'}
        subtitle={preview ? `${preview.rows.length} row(s)` : undefined}
        footer={
          preview ? (
            <div className="flex gap-2">
              <button type="button" onClick={() => exportReportPDF(preview.title, preview.columns, preview.rows, settings)} className={`${primaryBtnCls} flex-1 text-xs`}>
                <Download className="w-4 h-4" /> Export PDF
              </button>
              <button type="button" onClick={() => exportReportExcel(preview.title, preview.columns, preview.rows)} className="flex-1 min-h-[44px] rounded-xl bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5">
                <FileSpreadsheet className="w-4 h-4" /> Export Excel
              </button>
            </div>
          ) : undefined
        }
      >
        {preview && (
          <div className="overflow-x-auto -mx-2 px-2">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200">
                  {preview.columns.map((c) => (
                    <th key={c} className="py-2 pr-3 font-bold text-[#0F2547] whitespace-nowrap">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {preview.rows.map((row, idx) => (
                  <tr key={idx}>
                    {row.map((cell, ci) => (
                      <td key={ci} className="py-2 pr-3 text-slate-700 whitespace-nowrap tabular-nums">{String(cell)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </BottomSheet>
    </div>
  );
}

export function SettingsView({
  profile,
  settings,
  onSettingsUpdated,
  onNotify,
  onSignOut,
}: {
  profile: Profile;
  settings: InstituteSettings;
  onSettingsUpdated: (s: InstituteSettings) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  onSignOut: () => void;
}) {
  const isAdmin = profile.role === 'super_admin' || profile.role === 'admin';
  const isSuper = profile.role === 'super_admin';

  const [form, setForm] = useState(settings);
  const [saving, setSaving] = useState(false);
  const [team, setTeam] = useState<Array<{ id: number; email: string; fullName: string; role: string; isActive: boolean }>>([]);
  const [logs, setLogs] = useState<Array<{ id: number; actorEmail: string; action: string; summary: string; createdAt: string }>>([]);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  useEffect(() => {
    if (!isAdmin) return;
    authFetch('/api/profiles').then((r) => r.json()).then((d) => d.profiles && setTeam(d.profiles)).catch(() => {});
    authFetch('/api/audit-logs').then((r) => r.json()).then((d) => d.logs && setLogs(d.logs)).catch(() => {});
  }, [isAdmin]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await authFetch('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          instituteName: form.instituteName,
          tagline: form.tagline,
          address: form.address,
          phone: form.phone,
          email: form.email,
          website: form.website,
          upiId: form.upiId,
          upiName: form.upiName,
          bankName: form.bankName,
          bankAccount: form.bankAccount,
          bankIfsc: form.bankIfsc,
          directorName: form.directorName,
          directorTitle: form.directorTitle,
          currencySymbol: form.currencySymbol,
          minAttendanceForCert: Number(form.minAttendanceForCert),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update settings');
      onSettingsUpdated(data.settings);
      onNotify('Institute settings saved.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const changeRole = async (id: number, role: string) => {
    try {
      const res = await authFetch(`/api/profiles/${id}`, { method: 'PATCH', body: JSON.stringify({ role }) });
      if (!res.ok) throw new Error('Could not update role');
      setTeam((prev) => prev.map((t) => (t.id === id ? { ...t, role } : t)));
      onNotify('Staff role updated.', 'success');
    } catch {
      onNotify('Failed to update role.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      {/* Signed-in account card */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <AvatarInitials name={profile.fullName} size="md" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-[#0F2547] truncate">{profile.fullName}</p>
            <p className="text-xs text-slate-500 truncate">{profile.email}</p>
            <p className="text-[11px] font-semibold text-blue-700 capitalize mt-0.5">{profile.role.replace('_', ' ')}</p>
          </div>
        </div>
        {profile.uid === 'workspace-admin' ? (
          <button
            type="button"
            onClick={() => signInWithGoogle().catch(() => onNotify('Sign-in cancelled.', 'info'))}
            className="min-h-[40px] px-3 rounded-xl bg-[#0F2547] text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 hover:bg-[#16325C]"
          >
            <LogIn className="w-4 h-4" />
            Sign in
          </button>
        ) : (
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[40px] px-3 rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold flex items-center gap-1.5 shrink-0 hover:bg-slate-200"
          >
            <LogOut className="w-4 h-4" />
            Sign out
          </button>
        )}
      </div>

      {/* PWA Install Card */}
      <PWAInstallCard />

      {/* Institute Settings Form */}
      {isAdmin && (
        <form onSubmit={handleSave} className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3.5">
          <h3 className="text-sm font-bold text-[#0F2547]">Institute &amp; Payment Settings</h3>
          <div>
            <label className={labelCls}>Institute Name</label>
            <input value={form.instituteName} onChange={(e) => setForm({ ...form, instituteName: e.target.value })} className={inputCls} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Phone</label>
              <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Email</label>
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputCls} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>UPI ID</label>
              <input value={form.upiId} onChange={(e) => setForm({ ...form, upiId: e.target.value })} className={`${inputCls} font-mono`} />
            </div>
            <div>
              <label className={labelCls}>Bank Name</label>
              <input value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} className={inputCls} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Bank IFSC</label>
              <input value={form.bankIfsc} onChange={(e) => setForm({ ...form, bankIfsc: e.target.value })} className={`${inputCls} font-mono`} />
            </div>
            <div>
              <label className={labelCls}>Min Cert Attendance (%)</label>
              <input type="number" min="0" max="100" value={form.minAttendanceForCert} onChange={(e) => setForm({ ...form, minAttendanceForCert: Number(e.target.value) })} className={inputCls} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Director Name</label>
              <input value={form.directorName} onChange={(e) => setForm({ ...form, directorName: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Director Title</label>
              <input value={form.directorTitle} onChange={(e) => setForm({ ...form, directorTitle: e.target.value })} className={inputCls} />
            </div>
          </div>
          <button type="submit" disabled={saving} className={`${primaryBtnCls} w-full`}>
            {saving ? 'Saving settings...' : 'Save Settings'}
          </button>
        </form>
      )}

      {/* Team Access & Roles */}
      {isAdmin && team.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#0F2547]" />
            <h3 className="text-sm font-bold text-[#0F2547]">Team Access &amp; Roles</h3>
          </div>
          <div className="divide-y divide-slate-100">
            {team.map((m) => (
              <div key={m.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 truncate">{m.fullName}</p>
                  <p className="text-[11px] text-slate-500 truncate">{m.email}</p>
                </div>
                {isSuper && m.id !== profile.id ? (
                  <select
                    value={m.role}
                    onChange={(e) => changeRole(m.id, e.target.value)}
                    className="min-h-[36px] px-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-semibold text-[#0F2547]"
                  >
                    <option value="super_admin">Super Admin</option>
                    <option value="admin">Admin</option>
                    <option value="teacher">Teacher</option>
                    <option value="staff">Staff</option>
                  </select>
                ) : (
                  <span className="text-xs font-semibold text-slate-600 capitalize whitespace-nowrap">{m.role.replace('_', ' ')}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Audit Trail */}
      {isAdmin && logs.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#0F2547]" />
            <h3 className="text-sm font-bold text-[#0F2547]">Recent Audit Trail</h3>
          </div>
          <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
            {logs.slice(0, 20).map((l) => (
              <div key={l.id} className="py-2 text-xs">
                <p className="font-medium text-slate-900">{l.summary}</p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {l.actorEmail} · {l.createdAt.slice(0, 16).replace('T', ' ')}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
