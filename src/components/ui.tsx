import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  X,
  Download,
  WifiOff,
  Clock,
  Share,
  Smartphone,
} from 'lucide-react';
import { fetchProtectedFileUrl } from '../lib/files';
import { useOnlineStatus, usePWAInstall } from '../lib/pwa';

export function ProtectedImage({
  fileId,
  alt,
  className = '',
  fallback,
}: {
  fileId: string | null | undefined;
  alt: string;
  className?: string;
  fallback: React.ReactNode;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setFailed(false);
    if (!fileId) {
      setSrc(null);
      return;
    }
    fetchProtectedFileUrl(fileId)
      .then((url) => {
        if (active) setSrc(url);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [fileId]);

  if (!src || failed) return <>{fallback}</>;
  return <img src={src} alt={alt} className={className} referrerPolicy="no-referrer" />;
}

export function AvatarInitials({
  name,
  fileId,
  size = 'md',
}: {
  name: string;
  fileId?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
  const sizeClass =
    size === 'sm'
      ? 'h-9 w-9 text-xs'
      : size === 'lg'
        ? 'h-14 w-14 text-base'
        : size === 'xl'
          ? 'h-20 w-20 text-xl'
          : 'h-11 w-11 text-sm';

  return (
    <ProtectedImage
      fileId={fileId}
      alt={name}
      className={`${sizeClass} shrink-0 rounded-2xl object-cover bg-slate-100`}
      fallback={
        <div
          className={`${sizeClass} shrink-0 rounded-2xl bg-[#E6EDF7] text-[#0F2547] font-display font-bold flex items-center justify-center`}
          aria-hidden="true"
        >
          {initials || 'DI'}
        </div>
      }
    />
  );
}

// Bottom Sheet on mobile, clean centered modal panel on desktop
export function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-[#09172C]/50 backdrop-blur-[2px] animate-fade-in">
      <div className="absolute inset-0" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative z-10 w-full md:max-w-lg max-h-[92vh] bg-white rounded-t-3xl md:rounded-3xl flex flex-col shadow-2xl animate-sheet-up overflow-hidden"
      >
        {/* Drag handle on mobile */}
        <div className="md:hidden pt-2.5 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1.5 rounded-full bg-slate-200" />
        </div>
        <div className="px-5 pt-2 pb-3.5 md:pt-5 flex items-start justify-between gap-4 border-b border-slate-100 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base md:text-lg font-bold text-[#0F2547] truncate">{title}</h2>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5 truncate">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="px-5 py-3.5 border-t border-slate-100 bg-white pb-safe shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

// Clean unboxed semantic status text (zero static pill boxes)
export function StatusText({ status }: { status: string }) {
  const s = status.toLowerCase();
  if (['active', 'paid', 'verified', 'issued', 'present', 'completed'].includes(s)) {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span className="capitalize">{s.replace('_', ' ')}</span>
      </span>
    );
  }
  if (['pending', 'verifying', 'partial', 'late', 'almost', 'on_hold', 'leave'].includes(s)) {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span className="capitalize">{s === 'verifying' ? 'In review' : s.replace('_', ' ')}</span>
      </span>
    );
  }
  if (['overdue', 'rejected', 'absent', 'revoked', 'dropped', 'unpaid'].includes(s)) {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 whitespace-nowrap">
        {s === 'overdue' || s === 'unpaid' ? (
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <XCircle className="w-3.5 h-3.5 shrink-0" />
        )}
        <span className="capitalize">{s.replace('_', ' ')}</span>
      </span>
    );
  }
  return <span className="text-xs font-medium text-slate-600 capitalize">{s.replace('_', ' ')}</span>;
}

export function ProgressBar({
  value,
  tone = 'navy',
  height = 'h-2',
}: {
  value: number;
  tone?: 'navy' | 'blue' | 'emerald' | 'amber' | 'rose';
  height?: string;
}) {
  const pct = Math.max(0, Math.min(100, value));
  const fill =
    tone === 'emerald'
      ? 'bg-emerald-600'
      : tone === 'amber'
        ? 'bg-amber-500'
        : tone === 'rose'
          ? 'bg-rose-600'
          : tone === 'blue'
            ? 'bg-blue-600'
            : 'bg-[#0F2547]';
  return (
    <div className={`w-full ${height} rounded-full bg-slate-100 overflow-hidden`} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className={`${height} ${fill} rounded-full transition-all duration-300`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 p-8 text-center">
      <div className="w-12 h-12 rounded-2xl bg-[#F2F5FA] text-[#0F2547] flex items-center justify-center mx-auto mb-3">
        <Icon className="w-6 h-6" />
      </div>
      <h3 className="text-sm font-bold text-slate-900">{title}</h3>
      <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto leading-relaxed">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function OfflineBanner({ pendingCount, onSync }: { pendingCount: number; onSync: () => void }) {
  const isOnline = useOnlineStatus();
  if (isOnline && pendingCount === 0) return null;

  return (
    <div
      className={`px-4 py-2 text-xs font-medium flex items-center justify-between gap-3 ${
        !isOnline ? 'bg-amber-600 text-white' : 'bg-[#0F2547] text-white'
      }`}
    >
      <div className="flex items-center gap-2 min-w-0">
        <WifiOff className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate">
          {!isOnline
            ? 'Offline mode. Payments require internet; attendance drafts queue safely.'
            : `${pendingCount} offline attendance draft(s) ready to sync.`}
        </span>
      </div>
      {isOnline && pendingCount > 0 && (
        <button
          type="button"
          onClick={onSync}
          className="px-2.5 py-1 rounded-lg bg-white text-[#0F2547] font-semibold whitespace-nowrap shrink-0"
        >
          Sync now
        </button>
      )}
    </div>
  );
}

export function PWAInstallCard() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return (
      <div className="bg-[#F2F5FA] rounded-2xl p-4 flex items-center gap-3">
        <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[#0F2547]">App installed</p>
          <p className="text-xs text-slate-600">Running in standalone mobile app mode.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 p-4">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-[#0F2547] text-white flex items-center justify-center shrink-0">
          <Smartphone className="w-5 h-5" />
        </div>
        <div className="flex-1 min-w-0">
          <h4 className="text-sm font-bold text-[#0F2547]">Install DiamondEdu App</h4>
          <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
            Add to your Android or iPhone home screen for instant full-screen launch and offline attendance drafts.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {isInstallable && (
              <button
                type="button"
                onClick={install}
                className="min-h-[40px] px-4 rounded-xl bg-[#0F2547] text-white text-xs font-semibold flex items-center gap-2 hover:bg-[#16325C] transition-colors"
              >
                <Download className="w-4 h-4" />
                Install App
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowGuide((v) => !v)}
              className="min-h-[40px] px-3.5 rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-200 transition-colors"
            >
              <Share className="w-3.5 h-3.5" />
              {showGuide ? 'Hide instructions' : isIOS ? 'iPhone instructions' : 'Install instructions'}
            </button>
          </div>
          {showGuide && (
            <div className="mt-3 pt-3 border-t border-slate-100 space-y-2 text-xs text-slate-600">
              <div>
                <p className="font-semibold text-slate-900">iPhone / iPad (Safari)</p>
                <p>Tap Share in the Safari toolbar, then select Add to Home Screen.</p>
              </div>
              <div>
                <p className="font-semibold text-slate-900">Android (Chrome)</p>
                <p>Tap the three-dot menu in the browser bar, then choose Install app or Add to Home screen.</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function Toast({ message, tone = 'info', onClose }: { message: string | null; tone?: 'info' | 'success' | 'error'; onClose: () => void }) {
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(onClose, 3600);
    return () => clearTimeout(t);
  }, [message, onClose]);

  if (!message) return null;
  const bg = tone === 'error' ? 'bg-rose-700' : tone === 'success' ? 'bg-emerald-700' : 'bg-[#0F2547]';
  return (
    <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] max-w-[92vw] md:max-w-md animate-fade-in">
      <div className={`${bg} text-white px-4 py-2.5 rounded-2xl shadow-xl text-xs font-medium flex items-center gap-2.5`}>
        <span className="truncate">{message}</span>
        <button type="button" onClick={onClose} aria-label="Dismiss notification" className="opacity-80 hover:opacity-100 shrink-0">
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

export const inputCls =
  'w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-colors';

export const labelCls = 'block text-xs font-semibold text-slate-700 mb-1.5';

export const primaryBtnCls =
  'min-h-[44px] px-4 rounded-xl bg-[#0F2547] text-white text-sm font-semibold hover:bg-[#16325C] active:scale-[0.99] transition-all disabled:opacity-50 disabled:pointer-events-none flex items-center justify-center gap-2';

export const secondaryBtnCls =
  'min-h-[44px] px-4 rounded-xl bg-slate-100 text-slate-800 text-sm font-semibold hover:bg-slate-200 active:scale-[0.99] transition-all disabled:opacity-50 flex items-center justify-center gap-2';
