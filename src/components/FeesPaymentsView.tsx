import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  Plus,
  UploadCloud,
  CheckCircle2,
  XCircle,
  Download,
  Share2,
  ShieldCheck,
  Receipt,
  Image as ImageIcon,
  WifiOff,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { uploadPrivateFile } from '../lib/files';
import { formatMoney, generateReceiptPDF, shareOrDownloadPDF } from '../lib/pdf';
import { useOnlineStatus } from '../lib/pwa';
import type { InstituteSettings, PaymentRow, StudentRow } from '../types';
import {
  BottomSheet,
  EmptyState,
  inputCls,
  labelCls,
  primaryBtnCls,
  ProtectedImage,
  secondaryBtnCls,
  StatusText,
} from './ui';

export function FeesPaymentsView({
  initialFilter = 'all',
  settings,
  userRole,
  openAddSignal,
  onNotify,
  onRefreshDashboard,
}: {
  initialFilter?: 'all' | 'pending' | 'verified' | 'rejected';
  settings: InstituteSettings;
  userRole: string;
  openAddSignal: number;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  onRefreshDashboard: () => void;
}) {
  const isOnline = useOnlineStatus();
  const sym = settings.currencySymbol || '₹';
  const canSubmit = userRole === 'super_admin' || userRole === 'admin' || userRole === 'staff';
  const canVerify = userRole === 'super_admin' || userRole === 'admin';

  const [filter, setFilter] = useState<'all' | 'pending' | 'verified' | 'rejected'>(initialFilter);
  useEffect(() => setFilter(initialFilter), [initialFilter]);

  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [summary, setSummary] = useState({
    billedTotal: 0,
    verifiedTotal: 0,
    pendingTotal: 0,
    pendingCount: 0,
    outstandingTotal: 0,
  });
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [loading, setLoading] = useState(true);

  // Add Payment Sheet
  const [addOpen, setAddOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingShot, setUploadingShot] = useState(false);
  const [form, setForm] = useState({
    studentId: '',
    amount: '',
    method: 'upi' as 'upi' | 'cash' | 'bank_transfer',
    paymentDate: new Date().toISOString().slice(0, 10),
    referenceNumber: '',
    screenshotFileId: null as string | null,
    screenshotName: '',
    notes: '',
  });
  const shotRef = useRef<HTMLInputElement>(null);

  // Verification / Receipt Detail Sheet
  const [activePayment, setActivePayment] = useState<PaymentRow | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  const [verifying, setVerifying] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, sRes] = await Promise.all([
        authFetch(`/api/payments?status=${filter}`),
        authFetch('/api/students'),
      ]);
      const pData = await pRes.json();
      const sData = await sRes.json();
      if (pRes.ok) {
        setPayments(pData.payments || []);
        if (pData.summary) setSummary(pData.summary);
      }
      if (sRes.ok) setStudents(sData.students || []);
    } catch {
      onNotify('Unable to load payment records.', 'error');
    } finally {
      setLoading(false);
    }
  }, [filter, onNotify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (openAddSignal > 0 && canSubmit) {
      setAddOpen(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openAddSignal]);

  const handleUploadProof = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingShot(true);
    try {
      const uploaded = await uploadPrivateFile(file, 'payment_proof');
      setForm((prev) => ({
        ...prev,
        screenshotFileId: uploaded.fileId,
        screenshotName: uploaded.fileName,
      }));
      onNotify('Payment screenshot attached securely.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Screenshot upload failed', 'error');
    } finally {
      setUploadingShot(false);
    }
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) {
      onNotify('Payments cannot be submitted while offline. Please reconnect.', 'error');
      return;
    }
    if (!form.studentId || !Number(form.amount)) {
      onNotify('Select a student and enter a valid amount.', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await authFetch('/api/payments', {
        method: 'POST',
        body: JSON.stringify({
          studentId: Number(form.studentId),
          amount: Number(form.amount),
          method: form.method,
          paymentDate: form.paymentDate,
          referenceNumber: form.referenceNumber.trim(),
          screenshotFileId: form.screenshotFileId,
          notes: form.notes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not record payment');
      setAddOpen(false);
      setForm({
        studentId: '',
        amount: '',
        method: 'upi',
        paymentDate: new Date().toISOString().slice(0, 10),
        referenceNumber: '',
        screenshotFileId: null,
        screenshotName: '',
        notes: '',
      });
      onNotify('Payment submitted for administrator verification.', 'success');
      loadData();
      onRefreshDashboard();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Submission failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDecision = async (decision: 'verified' | 'rejected') => {
    if (!activePayment || !isOnline) {
      onNotify('Connect to the internet to verify payments.', 'error');
      return;
    }
    if (decision === 'rejected' && !rejectionReason.trim()) {
      onNotify('Please enter a reason for rejection.', 'error');
      return;
    }
    setVerifying(true);
    try {
      const res = await authFetch(`/api/payments/${activePayment.id}/verify`, {
        method: 'POST',
        body: JSON.stringify({ decision, rejectionReason: rejectionReason.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Verification failed');
      setActivePayment(null);
      setRejecting(false);
      setRejectionReason('');
      onNotify(
        decision === 'verified' ? 'Payment approved! Receipt is now ready.' : 'Payment rejected and logged.',
        decision === 'verified' ? 'success' : 'info',
      );
      loadData();
      onRefreshDashboard();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Decision failed', 'error');
    } finally {
      setVerifying(false);
    }
  };

  const handleReceipt = async (payment: PaymentRow, share = false) => {
    try {
      const blob = await generateReceiptPDF(payment, settings);
      const filename = `${payment.receiptNumber}.pdf`;
      if (share) {
        const mode = await shareOrDownloadPDF(blob, filename, `Receipt ${payment.receiptNumber}`);
        onNotify(mode === 'shared' ? 'Receipt shared.' : 'Receipt PDF downloaded.', 'success');
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        onNotify('Receipt PDF downloaded.', 'success');
      }
    } catch {
      onNotify('Could not generate receipt PDF.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      {/* Financial Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5">
          <p className="text-[11px] font-medium text-slate-500">Total Billed</p>
          <p className="text-lg font-display font-bold text-[#0F2547] tabular-nums mt-0.5 truncate">{formatMoney(summary.billedTotal, sym)}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5">
          <p className="text-[11px] font-medium text-slate-500">Verified Paid</p>
          <p className="text-lg font-display font-bold text-emerald-700 tabular-nums mt-0.5 truncate">{formatMoney(summary.verifiedTotal, sym)}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5">
          <p className="text-[11px] font-medium text-slate-500">Pending Balance</p>
          <p className="text-lg font-display font-bold text-rose-700 tabular-nums mt-0.5 truncate">{formatMoney(summary.outstandingTotal, sym)}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5">
          <p className="text-[11px] font-medium text-slate-500">In Verification</p>
          <p className="text-lg font-display font-bold text-amber-700 tabular-nums mt-0.5">
            {summary.pendingCount} <span className="text-xs font-normal text-slate-500">({formatMoney(summary.pendingTotal, sym)})</span>
          </p>
        </div>
      </div>

      {/* Offline warning for financial actions */}
      {!isOnline && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 flex items-center gap-2 text-xs text-amber-900">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>Payment submissions and approvals are disabled offline for financial accuracy.</span>
        </div>
      )}

      {/* Filter + Add bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {([
            { id: 'all' as const, label: 'All' },
            { id: 'pending' as const, label: `Verify (${summary.pendingCount})` },
            { id: 'verified' as const, label: 'Verified' },
            { id: 'rejected' as const, label: 'Rejected' },
          ]).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilter(t.id)}
              className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                filter === t.id ? 'bg-[#0F2547] text-white' : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        {canSubmit && (
          <button
            type="button"
            disabled={!isOnline}
            onClick={() => setAddOpen(true)}
            className={`${primaryBtnCls} min-h-[38px] text-xs px-3.5`}
          >
            <Plus className="w-4 h-4" />
            Record Payment
          </button>
        )}
      </div>

      {/* UPI Instruction Card */}
      <div className="bg-[#F2F5FA] rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="min-w-0">
          <p className="font-bold text-[#0F2547]">Manual Payment UPI / Bank</p>
          <p className="text-slate-600 font-mono truncate mt-0.5">
            {settings.upiId} · {settings.bankName} ({settings.bankIfsc})
          </p>
        </div>
        <span className="text-[11px] font-medium text-slate-500">Admin approval required</span>
      </div>

      {/* Payments List */}
      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 bg-white rounded-2xl border border-slate-200/70 animate-pulse" />
          ))}
        </div>
      ) : payments.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title="No payments in this view"
          description="Submitted UPI, cash, and bank transfer entries appear here for verification and receipt downloads."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {payments.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setActivePayment(p);
                setRejecting(false);
                setRejectionReason('');
              }}
              className="text-left bg-white rounded-2xl border border-slate-200/80 p-4 hover:border-[#0F2547]/30 transition-all"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#0F2547] truncate">{p.studentName}</p>
                  <p className="text-[11px] text-slate-500 truncate mt-0.5">
                    {p.receiptNumber} · {p.paymentDate}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-display font-bold text-[#0F2547] tabular-nums">{formatMoney(p.amountNum, sym)}</p>
                  <StatusText status={p.status} />
                </div>
              </div>
              <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-600">
                <span className="truncate font-mono">
                  {p.method.replace('_', ' ').toUpperCase()} {p.referenceNumber ? `· ${p.referenceNumber}` : ''}
                </span>
                {p.screenshotFileId && (
                  <span className="inline-flex items-center gap-1 text-blue-700 font-semibold shrink-0">
                    <ImageIcon className="w-3.5 h-3.5" /> Proof
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Submit Manual Payment Bottom Sheet */}
      <BottomSheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Record Manual Payment"
        subtitle="Enters admin verification queue before receipt is approved"
        footer={
          <button type="submit" form="payment-form" disabled={saving || !isOnline} className={`${primaryBtnCls} w-full`}>
            {saving ? 'Submitting...' : 'Submit for Verification'}
          </button>
        }
      >
        <form id="payment-form" onSubmit={handleSubmitPayment} className="space-y-3.5">
          <div>
            <label className={labelCls}>Student *</label>
            <select required value={form.studentId} onChange={(e) => setForm({ ...form, studentId: e.target.value })} className={inputCls}>
              <option value="">Select student</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName} ({s.studentCode}) · Due {formatMoney(s.balance, sym)}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Amount ({sym}) *</label>
              <input required type="number" min="1" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="12000" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Payment Date *</label>
              <input required type="date" value={form.paymentDate} onChange={(e) => setForm({ ...form, paymentDate: e.target.value })} className={inputCls} />
            </div>
          </div>
          <div>
            <label className={labelCls}>Payment Method *</label>
            <div className="grid grid-cols-3 gap-2">
              {([
                { id: 'upi' as const, label: 'UPI' },
                { id: 'cash' as const, label: 'Cash' },
                { id: 'bank_transfer' as const, label: 'Bank' },
              ]).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setForm({ ...form, method: m.id })}
                  className={`min-h-[42px] rounded-xl text-xs font-semibold border transition-colors ${
                    form.method === m.id
                      ? 'bg-[#0F2547] text-white border-[#0F2547]'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className={labelCls}>Transaction / UTR Reference</label>
            <input
              value={form.referenceNumber}
              onChange={(e) => setForm({ ...form, referenceNumber: e.target.value })}
              placeholder={form.method === 'cash' ? 'Optional cash voucher no.' : 'Enter UPI UTR or bank ref'}
              className={`${inputCls} font-mono`}
            />
          </div>
          <div>
            <label className={labelCls}>Payment Screenshot (Camera or Gallery)</label>
            <input ref={shotRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleUploadProof} />
            <button
              type="button"
              onClick={() => shotRef.current?.click()}
              disabled={uploadingShot}
              className={`${secondaryBtnCls} w-full text-xs justify-start`}
            >
              <UploadCloud className="w-4 h-4 shrink-0" />
              <span className="truncate">
                {uploadingShot ? 'Uploading screenshot...' : form.screenshotName || 'Capture or attach payment screenshot'}
              </span>
            </button>
          </div>
          <div>
            <label className={labelCls}>Notes</label>
            <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Installment remark or payer details" className={`${inputCls} py-2.5`} />
          </div>
        </form>
      </BottomSheet>

      {/* Verification & Receipt Sheet */}
      <BottomSheet
        open={Boolean(activePayment)}
        onClose={() => setActivePayment(null)}
        title={activePayment?.status === 'pending' ? 'Payment Verification' : 'Payment Receipt'}
        subtitle={activePayment ? `${activePayment.receiptNumber} · ${activePayment.studentCode}` : undefined}
        footer={
          activePayment?.status === 'verified' ? (
            <div className="flex gap-2">
              <button type="button" onClick={() => handleReceipt(activePayment, false)} className={`${primaryBtnCls} flex-1`}>
                <Download className="w-4 h-4" />
                PDF Receipt
              </button>
              <button type="button" onClick={() => handleReceipt(activePayment, true)} className={`${secondaryBtnCls} px-4`} aria-label="Share receipt">
                <Share2 className="w-4 h-4" />
              </button>
            </div>
          ) : activePayment?.status === 'pending' && canVerify && !rejecting ? (
            <div className="flex gap-2">
              <button
                type="button"
                disabled={verifying || !isOnline}
                onClick={() => setRejecting(true)}
                className="flex-1 min-h-[44px] rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-semibold flex items-center justify-center gap-1.5"
              >
                <XCircle className="w-4 h-4" />
                Reject
              </button>
              <button
                type="button"
                disabled={verifying || !isOnline}
                onClick={() => handleDecision('verified')}
                className="flex-1 min-h-[44px] rounded-xl bg-emerald-700 text-white text-sm font-semibold flex items-center justify-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                {verifying ? 'Saving...' : 'Approve'}
              </button>
            </div>
          ) : rejecting ? (
            <div className="flex gap-2">
              <button type="button" onClick={() => setRejecting(false)} className={`${secondaryBtnCls} flex-1`}>
                Cancel
              </button>
              <button
                type="button"
                disabled={verifying || !rejectionReason.trim()}
                onClick={() => handleDecision('rejected')}
                className="flex-1 min-h-[44px] rounded-xl bg-rose-700 text-white text-sm font-semibold disabled:opacity-50"
              >
                Confirm Rejection
              </button>
            </div>
          ) : undefined
        }
      >
        {activePayment && (
          <div className="space-y-4">
            <div className="bg-[#F4F6FA] rounded-2xl p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs text-slate-500">Amount Received</p>
                <p className="text-2xl font-display font-bold text-[#0F2547] tabular-nums">{formatMoney(activePayment.amountNum, sym)}</p>
              </div>
              <StatusText status={activePayment.status} />
            </div>

            <dl className="divide-y divide-slate-100 text-xs">
              <div className="py-2 flex justify-between gap-2"><dt className="text-slate-500">Student</dt><dd className="font-semibold text-slate-900">{activePayment.studentName}</dd></div>
              <div className="py-2 flex justify-between gap-2"><dt className="text-slate-500">Course</dt><dd className="font-medium text-slate-900">{activePayment.courseName}</dd></div>
              <div className="py-2 flex justify-between gap-2"><dt className="text-slate-500">Method</dt><dd className="font-semibold uppercase text-slate-900">{activePayment.method.replace('_', ' ')}</dd></div>
              <div className="py-2 flex justify-between gap-2"><dt className="text-slate-500">Reference / UTR</dt><dd className="font-mono font-medium text-slate-900">{activePayment.referenceNumber || '—'}</dd></div>
              <div className="py-2 flex justify-between gap-2"><dt className="text-slate-500">Payment Date</dt><dd className="font-medium text-slate-900">{activePayment.paymentDate}</dd></div>
              {activePayment.verifiedByName && (
                <div className="py-2 flex justify-between gap-2"><dt className="text-slate-500">Verified By</dt><dd className="font-medium text-slate-900">{activePayment.verifiedByName}</dd></div>
              )}
              {activePayment.rejectionReason && (
                <div className="py-2">
                  <dt className="text-rose-700 font-semibold">Rejection Reason</dt>
                  <dd className="text-rose-800 mt-0.5">{activePayment.rejectionReason}</dd>
                </div>
              )}
            </dl>

            {/* Payment Screenshot Proof */}
            {activePayment.screenshotFileId ? (
              <div>
                <p className="text-xs font-bold text-slate-700 mb-2">Uploaded Payment Proof</p>
                <ProtectedImage
                  fileId={activePayment.screenshotFileId}
                  alt="Payment screenshot proof"
                  className="w-full max-h-72 object-contain rounded-2xl bg-slate-100 border border-slate-200"
                  fallback={<div className="h-32 rounded-2xl bg-slate-100 flex items-center justify-center text-xs text-slate-500">Screenshot unavailable</div>}
                />
              </div>
            ) : (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-500">
                No payment screenshot attached.
              </div>
            )}

            {activePayment.status === 'pending' && !canVerify && (
              <div className="flex items-center gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Only authorized administrators can approve or reject payments.</span>
              </div>
            )}

            {rejecting && (
              <div>
                <label className={labelCls}>Rejection Reason *</label>
                <textarea
                  rows={3}
                  required
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="e.g. UTR reference not found in bank statement"
                  className={`${inputCls} py-2.5`}
                />
              </div>
            )}
          </div>
        )}
      </BottomSheet>
    </div>
  );
}
