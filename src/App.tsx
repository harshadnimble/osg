import React, { useEffect, useState, useCallback } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  Home,
  Users,
  CalendarCheck,
  IndianRupee,
  LayoutGrid,
  Bell,
  ArrowLeft,
  BookOpen,
  CalendarClock,
  CreditCard,
  Award,
  GraduationCap,
  BarChart3,
  Settings,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { auth, authFetch, logOut } from './lib/firebase';
import { clearOfflineAttendanceQueue, getOfflineAttendanceQueue, useOnlineStatus } from './lib/pwa';
import type {
  Batch,
  Course,
  DashboardData,
  InstituteSettings,
  NavTab,
  Profile,
  Teacher,
} from './types';
import { DashboardView } from './components/DashboardView';
import { StudentsView } from './components/StudentsView';
import { AttendanceView } from './components/AttendanceView';
import { CoursesView } from './components/CoursesView';
import { FeesPaymentsView } from './components/FeesPaymentsView';
import { CertificatesView } from './components/CertificatesView';
import { MoreMenuView, ReportsView, SettingsView, TeachersView } from './components/MoreViews';
import { BottomSheet, OfflineBanner, Toast } from './components/ui';

const DEFAULT_SETTINGS: InstituteSettings = {
  id: 1,
  instituteName: 'Diamond Institute of Excellence',
  tagline: 'Career & Skill Development Academy',
  address: '42 Heritage Plaza, Main Ring Road',
  phone: '+91 98250 12345',
  email: 'admin@diamondinstitute.edu',
  website: 'diamondinstitute.edu',
  upiId: 'diamondinstitute@upi',
  upiName: 'Diamond Institute',
  bankName: 'HDFC Bank',
  bankAccount: '50200012345678',
  bankIfsc: 'HDFC0000123',
  receiptPrefix: 'DI-RCP',
  certificatePrefix: 'DI-CERT',
  studentIdPrefix: 'DI',
  directorName: 'Dr. Rajesh Mehta',
  directorTitle: 'Principal Director',
  currencySymbol: '₹',
  minAttendanceForCert: 75,
};

const DEFAULT_PROFILE: Profile = {
  id: 0,
  uid: 'workspace-admin',
  email: 'admin@diamondinstitute.edu',
  fullName: 'Institute Admin',
  role: 'super_admin',
  phone: '',
  avatarUrl: '',
  isActive: true,
};

const TAB_TITLES: Record<NavTab, string> = {
  home: 'Diamond Institute',
  students: 'Students',
  attendance: 'Attendance',
  fees: 'Fees & Payments',
  more: 'More',
  courses: 'Courses & Duration',
  batches: 'Batches',
  payments: 'Payment Verification',
  certificates: 'Certificates',
  teachers: 'Teachers',
  reports: 'Reports',
  settings: 'Settings',
};

const MORE_SUB_TABS: NavTab[] = ['courses', 'batches', 'payments', 'certificates', 'teachers', 'reports', 'settings'];

export default function App() {
  const isOnline = useOnlineStatus();
  const [bootReady, setBootReady] = useState(false);
  const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE);
  const [settings, setSettings] = useState<InstituteSettings>(DEFAULT_SETTINGS);
  const [bootError, setBootError] = useState<string | null>(null);

  const [tab, setTab] = useState<NavTab>('home');
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [dashLoading, setDashLoading] = useState(false);
  const [courses, setCourses] = useState<Course[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);

  const [toast, setToast] = useState<{ message: string; tone: 'info' | 'success' | 'error' } | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [queueCount, setQueueCount] = useState(() => getOfflineAttendanceQueue().length);

  // Public QR verification sheet (when opened with ?verify=CODE)
  const initialVerifyCode = new URLSearchParams(window.location.search).get('verify') || '';
  const [verifyOpen, setVerifyOpen] = useState(Boolean(initialVerifyCode));
  const [verifyResult, setVerifyResult] = useState<{
    valid: boolean;
    error?: string;
    certificate?: {
      certificateNumber: string;
      studentName: string;
      courseName: string;
      completionDate: string;
      grade: string;
    };
  } | null>(null);

  // Quick-action signals
  const [openAddStudentSignal, setOpenAddStudentSignal] = useState(0);
  const [openAddPaymentSignal, setOpenAddPaymentSignal] = useState(0);
  const [openIssueCertSignal, setOpenIssueCertSignal] = useState(0);
  const [openStudentId, setOpenStudentId] = useState<number | null>(null);

  const notify = useCallback((message: string, tone: 'info' | 'success' | 'error' = 'info') => {
    setToast({ message, tone });
  }, []);

  const refreshQueueCount = useCallback(() => {
    setQueueCount(getOfflineAttendanceQueue().length);
  }, []);

  const loadDashboard = useCallback(async () => {
    setDashLoading(true);
    try {
      const res = await authFetch('/api/dashboard');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load dashboard');
      setDashboard(data);
    } catch (err) {
      console.error('Dashboard fetch failed:', err);
    } finally {
      setDashLoading(false);
    }
  }, []);

  const loadCatalog = useCallback(async () => {
    try {
      const [cRes, bRes, tRes] = await Promise.all([
        authFetch('/api/courses'),
        authFetch('/api/batches'),
        authFetch('/api/teachers'),
      ]);
      const [cData, bData, tData] = await Promise.all([cRes.json(), bRes.json(), tRes.json()]);
      if (cRes.ok) setCourses(cData.courses || []);
      if (bRes.ok) setBatches(bData.batches || []);
      if (tRes.ok) setTeachers(tData.teachers || []);
    } catch (err) {
      console.error('Catalog fetch failed:', err);
    }
  }, []);

  const bootstrapWorkspace = useCallback(async () => {
    setBootError(null);
    try {
      const res = await authFetch('/api/me');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load workspace');
      if (data.profile) setProfile(data.profile);
      if (data.settings) setSettings(data.settings);
      await Promise.all([loadDashboard(), loadCatalog()]);
    } catch (err) {
      setBootError(err instanceof Error ? err.message : 'Unable to connect to institute server.');
    } finally {
      setBootReady(true);
    }
  }, [loadDashboard, loadCatalog]);

  const syncOfflineAttendance = useCallback(async () => {
    const queue = getOfflineAttendanceQueue();
    if (queue.length === 0) return;
    let synced = 0;
    for (const item of queue) {
      try {
        const res = await authFetch('/api/attendance/bulk', {
          method: 'POST',
          body: JSON.stringify({
            batchId: item.batchId,
            date: item.date,
            allowEdit: item.allowEdit,
            entries: item.entries,
          }),
        });
        if (res.ok) synced++;
      } catch {
        break;
      }
    }
    if (synced === queue.length) {
      clearOfflineAttendanceQueue();
      refreshQueueCount();
      notify(`Synced ${synced} offline attendance sheet(s).`, 'success');
      loadDashboard();
    } else if (synced > 0) {
      notify(`Synced ${synced} of ${queue.length} queued sheet(s).`, 'info');
    }
  }, [notify, refreshQueueCount, loadDashboard]);

  useEffect(() => {
    if (isOnline && bootReady && queueCount > 0) {
      syncOfflineAttendance();
    }
  }, [isOnline, bootReady, queueCount, syncOfflineAttendance]);

  useEffect(() => {
    if (!initialVerifyCode) return;
    fetch(`/api/public/verify/${encodeURIComponent(initialVerifyCode)}`)
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (!ok) setVerifyResult({ valid: false, error: d.error || 'Certificate not found.' });
        else setVerifyResult(d);
      })
      .catch(() => setVerifyResult({ valid: false, error: 'Unable to reach verification server.' }));
  }, [initialVerifyCode]);

  // Open directly into the app workspace (no blocking login page).
  // Re-syncs profile if a user optionally signs in via Google inside Settings.
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, () => {
      bootstrapWorkspace();
    });
    return () => unsub();
  }, [bootstrapWorkspace]);

  const handleSignOut = async () => {
    await logOut();
    notify('Switched back to workspace view.', 'info');
  };

  const handleQuickAction = (action: 'add_student' | 'mark_attendance' | 'add_payment' | 'issue_cert') => {
    if (action === 'add_student') {
      setTab('students');
      setOpenAddStudentSignal((n) => n + 1);
    } else if (action === 'mark_attendance') {
      setTab('attendance');
    } else if (action === 'add_payment') {
      setTab('fees');
      setOpenAddPaymentSignal((n) => n + 1);
    } else if (action === 'issue_cert') {
      setTab('certificates');
      setOpenIssueCertSignal((n) => n + 1);
    }
  };

  const markNotifRead = async (id: number, linkTab: string) => {
    try {
      await authFetch(`/api/notifications/${id}/read`, { method: 'POST' });
      setDashboard((prev) =>
        prev
          ? { ...prev, notifications: prev.notifications.map((n) => (n.id === id ? { ...n, isRead: true } : n)) }
          : prev,
      );
    } catch {
      // Ignore
    }
    setNotifOpen(false);
    if (linkTab && linkTab in TAB_TITLES) setTab(linkTab as NavTab);
  };

  if (!bootReady) {
    return (
      <div className="min-h-screen bg-[#0F2547] flex flex-col items-center justify-center p-6 text-white">
        <img
          src="/src/assets/images/diamond_institute_emblem_1797950839700.jpg"
          alt="Diamond Institute"
          className="w-16 h-16 rounded-2xl object-cover shadow-lg border border-white/15 mb-4"
          referrerPolicy="no-referrer"
        />
        <p className="font-display font-bold text-lg tracking-tight">Diamond Institute</p>
        <p className="text-xs text-blue-200 mt-1">Loading workspace...</p>
      </div>
    );
  }

  const unreadCount = dashboard?.notifications.filter((n) => !n.isRead).length ?? 0;
  const isSubTab = MORE_SUB_TABS.includes(tab);

  const primaryBottomTabs: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'students', label: 'Students', icon: Users },
    { id: 'attendance', label: 'Attendance', icon: CalendarCheck },
    { id: 'fees', label: 'Fees', icon: IndianRupee },
    { id: 'more', label: 'More', icon: LayoutGrid },
  ];

  const desktopSidebarSecondary: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'courses', label: 'Courses & Duration', icon: BookOpen },
    { id: 'batches', label: 'Batches', icon: CalendarClock },
    { id: 'payments', label: 'Verification', icon: CreditCard },
    { id: 'certificates', label: 'Certificates', icon: Award },
    { id: 'teachers', label: 'Teachers', icon: GraduationCap },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-[#F4F6FA] text-slate-900 flex overflow-x-hidden">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 lg:left-0 bg-[#0F2547] text-white z-30">
        <div className="px-5 py-5 flex items-center gap-3 border-b border-white/10">
          <img
            src="/src/assets/images/diamond_institute_emblem_1797950839700.jpg"
            alt="Diamond Institute"
            className="w-9 h-9 rounded-xl object-cover border border-white/20"
            referrerPolicy="no-referrer"
          />
          <div className="min-w-0">
            <p className="font-display font-bold text-sm truncate">Diamond Institute</p>
            <p className="text-[11px] text-blue-200 truncate capitalize">{profile.role.replace('_', ' ')}</p>
          </div>
        </div>
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {primaryBottomTabs
            .filter((t) => t.id !== 'more')
            .map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`w-full min-h-[42px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors ${
                    active ? 'bg-white text-[#0F2547] font-semibold' : 'text-blue-100 hover:bg-white/10'
                  }`}
                >
                  <item.icon className="w-[18px] h-[18px] shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          <div className="pt-4 pb-1 px-3 text-[11px] font-medium text-blue-300">Operations</div>
          {desktopSidebarSecondary.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full min-h-[40px] px-3.5 rounded-xl flex items-center gap-3 text-[13px] font-medium transition-colors ${
                  active ? 'bg-white text-[#0F2547] font-semibold' : 'text-blue-100 hover:bg-white/10'
                }`}
              >
                <item.icon className="w-[17px] h-[17px] shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
        <div className="p-4 border-t border-white/10 text-xs">
          <p className="font-semibold text-white truncate">{profile.fullName}</p>
          <p className="text-[11px] text-blue-200 truncate">{profile.email}</p>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Offline & Sync Banner */}
        <OfflineBanner pendingCount={queueCount} onSync={syncOfflineAttendance} />

        {/* Minimal Sticky Top App Bar (compact 56px) */}
        <header className="sticky top-0 z-30 h-14 bg-white/92 backdrop-blur-md border-b border-slate-200/80 px-4 lg:px-8 flex items-center justify-between gap-3 pt-safe">
          <div className="flex items-center gap-2.5 min-w-0">
            {isSubTab ? (
              <button
                type="button"
                onClick={() => setTab('more')}
                aria-label="Back to More"
                className="lg:hidden min-h-[40px] min-w-[40px] -ml-2 flex items-center justify-center rounded-xl text-[#0F2547] hover:bg-slate-100"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            ) : (
              <img
                src="/src/assets/images/diamond_institute_emblem_1797950839700.jpg"
                alt="Diamond Institute"
                className="lg:hidden w-8 h-8 rounded-lg object-cover shrink-0"
                referrerPolicy="no-referrer"
              />
            )}
            <h1 className="text-base lg:text-lg font-display font-bold text-[#0F2547] truncate">
              {TAB_TITLES[tab]}
            </h1>
          </div>

          <button
            type="button"
            onClick={() => setNotifOpen(true)}
            aria-label="Notifications"
            className="relative min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#0F2547] hover:bg-slate-100 transition-colors shrink-0"
          >
            <Bell className="w-5 h-5" />
            {unreadCount > 0 && (
              <span className="absolute top-2.5 right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                {unreadCount}
              </span>
            )}
          </button>
        </header>

        {/* Scrollable Content */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 lg:px-8 py-4 lg:py-6 pb-24 lg:pb-10">
          {bootError && (
            <div className="mb-4 p-3.5 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-3 text-xs text-rose-800">
              <span>{bootError}</span>
              <button
                type="button"
                onClick={bootstrapWorkspace}
                className="font-semibold underline whitespace-nowrap shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {tab === 'home' && (
            <DashboardView
              data={dashboard}
              loading={dashLoading}
              settings={settings}
              userRole={profile.role}
              onNavigate={setTab}
              onQuickAction={handleQuickAction}
              onOpenStudent={(id) => {
                setTab('students');
                setOpenStudentId(id);
              }}
            />
          )}

          {tab === 'students' && (
            <StudentsView
              courses={courses}
              batches={batches}
              settings={settings}
              userRole={profile.role}
              openAddSignal={openAddStudentSignal}
              openStudentId={openStudentId}
              onClearOpenStudent={() => setOpenStudentId(null)}
              onNotify={notify}
              onRefreshDashboard={loadDashboard}
            />
          )}

          {tab === 'attendance' && (
            <AttendanceView
              batches={batches}
              userRole={profile.role}
              onNotify={notify}
              onRefreshDashboard={loadDashboard}
              onQueueChanged={refreshQueueCount}
            />
          )}

          {(tab === 'fees' || tab === 'payments') && (
            <FeesPaymentsView
              initialFilter={tab === 'payments' ? 'pending' : 'all'}
              settings={settings}
              userRole={profile.role}
              openAddSignal={openAddPaymentSignal}
              onNotify={notify}
              onRefreshDashboard={loadDashboard}
            />
          )}

          {tab === 'more' && <MoreMenuView onNavigate={setTab} userRole={profile.role} />}

          {(tab === 'courses' || tab === 'batches') && (
            <CoursesView
              initialSection={tab === 'batches' ? 'batches' : 'courses'}
              courses={courses}
              batches={batches}
              teachers={teachers}
              settings={settings}
              userRole={profile.role}
              onReloadCatalog={loadCatalog}
              onNotify={notify}
            />
          )}

          {tab === 'certificates' && (
            <CertificatesView
              courses={courses}
              settings={settings}
              userRole={profile.role}
              openIssueSignal={openIssueCertSignal}
              onNotify={notify}
              onRefreshDashboard={loadDashboard}
            />
          )}

          {tab === 'teachers' && (
            <TeachersView
              teachers={teachers}
              userRole={profile.role}
              onReload={loadCatalog}
              onNotify={notify}
            />
          )}

          {tab === 'reports' && <ReportsView settings={settings} onNotify={notify} />}

          {tab === 'settings' && (
            <SettingsView
              profile={profile}
              settings={settings}
              onSettingsUpdated={setSettings}
              onNotify={notify}
              onSignOut={handleSignOut}
            />
          )}
        </main>
      </div>

      {/* Fixed Bottom Navigation (Mobile / Tablet) — 5 thumb-friendly tabs */}
      <nav
        aria-label="Primary mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/90 pb-safe"
      >
        <div className="grid grid-cols-5 h-16 items-center">
          {primaryBottomTabs.map((item) => {
            const active = tab === item.id || (item.id === 'more' && isSubTab);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`h-full flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  active ? 'text-[#0F2547]' : 'text-slate-400 hover:text-slate-600'
                }`}
              >
                <item.icon className={`w-[21px] h-[21px] ${active ? 'stroke-[2.4]' : 'stroke-[1.9]'}`} />
                <span className={`text-[10px] leading-tight whitespace-nowrap ${active ? 'font-bold' : 'font-medium'}`}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Notifications Bottom Sheet */}
      <BottomSheet
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        title="Notifications"
        subtitle={`${unreadCount} unread alert(s)`}
      >
        {!dashboard || dashboard.notifications.length === 0 ? (
          <p className="text-xs text-slate-500 text-center py-8">All caught up.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {dashboard.notifications.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => markNotifRead(n.id, n.linkTab)}
                className={`w-full py-3 px-2 -mx-2 rounded-xl text-left hover:bg-slate-50 transition-colors ${
                  !n.isRead ? 'bg-blue-50/40' : ''
                }`}
              >
                <p className={`text-xs ${!n.isRead ? 'font-bold text-[#0F2547]' : 'font-semibold text-slate-800'}`}>
                  {n.title}
                </p>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{n.message}</p>
              </button>
            ))}
          </div>
        )}
      </BottomSheet>

      {/* QR Certificate Verification Result Sheet (when opened via ?verify=CODE) */}
      <BottomSheet
        open={verifyOpen}
        onClose={() => setVerifyOpen(false)}
        title="Certificate Verification"
        subtitle={initialVerifyCode}
      >
        {!verifyResult ? (
          <p className="text-xs text-slate-500 py-4">Checking certificate registry...</p>
        ) : verifyResult.certificate ? (
          <div className={`rounded-2xl p-4 border ${verifyResult.valid ? 'bg-emerald-50/70 border-emerald-200' : 'bg-rose-50/70 border-rose-200'}`}>
            <div className="flex items-center gap-2 mb-3">
              {verifyResult.valid ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
              ) : (
                <XCircle className="w-5 h-5 text-rose-700 shrink-0" />
              )}
              <span className={`text-sm font-bold ${verifyResult.valid ? 'text-emerald-900' : 'text-rose-900'}`}>
                {verifyResult.valid ? 'Authentic Certificate' : 'Certificate Revoked'}
              </span>
            </div>
            <dl className="grid grid-cols-2 gap-y-2.5 gap-x-3 text-xs">
              <div><dt className="text-slate-500">Student</dt><dd className="font-semibold text-slate-900">{verifyResult.certificate.studentName}</dd></div>
              <div><dt className="text-slate-500">Certificate No</dt><dd className="font-mono font-medium text-slate-900">{verifyResult.certificate.certificateNumber}</dd></div>
              <div className="col-span-2"><dt className="text-slate-500">Course</dt><dd className="font-semibold text-slate-900">{verifyResult.certificate.courseName}</dd></div>
              <div><dt className="text-slate-500">Completed</dt><dd className="font-medium text-slate-900">{verifyResult.certificate.completionDate}</dd></div>
              <div><dt className="text-slate-500">Grade</dt><dd className="font-semibold text-slate-900">{verifyResult.certificate.grade}</dd></div>
            </dl>
          </div>
        ) : (
          <div className="rounded-2xl p-4 bg-rose-50 border border-rose-200 text-xs text-rose-800">
            {verifyResult.error || 'No matching certificate found.'}
          </div>
        )}
      </BottomSheet>

      <Toast
        message={toast?.message ?? null}
        tone={toast?.tone}
        onClose={() => setToast(null)}
      />
    </div>
  );
}
