import React, { useEffect, useState, useCallback } from 'react';
import QRCode from 'qrcode';
import { Award, Plus, Download, Share2, CheckCircle2, AlertTriangle, Ban } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { formatMoney, generateCertificatePDF, shareOrDownloadPDF } from '../lib/pdf';
import type { CertificateRow, Course, InstituteSettings, StudentRow } from '../types';
import {
  BottomSheet,
  EmptyState,
  inputCls,
  labelCls,
  primaryBtnCls,
  secondaryBtnCls,
  StatusText,
} from './ui';

interface Eligibility {
  studentId: number;
  studentName: string;
  courseId: number | null;
  attendancePct: number;
  minAttendanceRequired: number;
  attendanceMet: boolean;
  totalFee: number;
  verifiedPaid: number;
  feeBalance: number;
  feeCleared: boolean;
  alreadyIssued: boolean;
  eligible: boolean;
}

export function CertificatesView({
  courses,
  settings,
  userRole,
  openIssueSignal,
  onNotify,
  onRefreshDashboard,
}: {
  courses: Course[];
  settings: InstituteSettings;
  userRole: string;
  openIssueSignal: number;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  onRefreshDashboard: () => void;
}) {
  const sym = settings.currencySymbol || '₹';
  const canIssue = userRole === 'super_admin' || userRole === 'admin';

  const [certs, setCerts] = useState<CertificateRow[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [loading, setLoading] = useState(true);

  // Issue sheet
  const [issueOpen, setIssueOpen] = useState(false);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [courseId, setCourseId] = useState('');
  const [completionDate, setCompletionDate] = useState(new Date().toISOString().slice(0, 10));
  const [grade, setGrade] = useState('A');
  const [remarks, setRemarks] = useState('');
  const [eligibility, setEligibility] = useState<Eligibility | null>(null);
  const [issuing, setIssuing] = useState(false);

  // Preview & Revoke sheet
  const [previewCert, setPreviewCert] = useState<CertificateRow | null>(null);
  const [qrPreview, setQrPreview] = useState<string>('');
  const [revokeReason, setRevokeReason] = useState('');
  const [revoking, setRevoking] = useState(false);
  const [showRevoke, setShowRevoke] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, sRes] = await Promise.all([
        authFetch('/api/certificates'),
        authFetch('/api/students'),
      ]);
      const cData = await cRes.json();
      const sData = await sRes.json();
      if (cRes.ok) setCerts(cData.certificates || []);
      if (sRes.ok) setStudents(sData.students || []);
    } catch {
      onNotify('Failed to load certificates.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (openIssueSignal > 0 && canIssue) setIssueOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openIssueSignal]);

  useEffect(() => {
    if (!selectedStudentId) {
      setEligibility(null);
      return;
    }
    authFetch(`/api/certificates/eligibility/${selectedStudentId}`)
      .then((r) => r.json())
      .then((data) => {
        if (data.studentId) {
          setEligibility(data);
          if (data.courseId) setCourseId(String(data.courseId));
        }
      })
      .catch(() => {});
  }, [selectedStudentId]);

  useEffect(() => {
    if (!previewCert) {
      setQrPreview('');
      return;
    }
    const url = `${window.location.origin}/?verify=${encodeURIComponent(previewCert.verificationCode)}`;
    QRCode.toDataURL(url, { width: 160, margin: 1, color: { dark: '#0F2547', light: '#FFFFFF' } })
      .then(setQrPreview)
      .catch(() => setQrPreview(''));
  }, [previewCert]);

  const handleIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudentId || !courseId) return;
    setIssuing(true);
    try {
      const res = await authFetch('/api/certificates', {
        method: 'POST',
        body: JSON.stringify({
          studentId: Number(selectedStudentId),
          courseId: Number(courseId),
          completionDate,
          grade,
          remarks: remarks.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not issue certificate');
      setIssueOpen(false);
      setSelectedStudentId('');
      setRemarks('');
      onNotify(`Certificate ${data.certificate.certificateNumber} issued.`, 'success');
      loadData();
      onRefreshDashboard();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Issue failed', 'error');
    } finally {
      setIssuing(false);
    }
  };

  const handlePDF = async (cert: CertificateRow, share = false) => {
    try {
      const blob = await generateCertificatePDF(cert, settings);
      const filename = `${cert.certificateNumber}.pdf`;
      if (share) {
        const res = await shareOrDownloadPDF(blob, filename, `Certificate ${cert.certificateNumber}`);
        onNotify(res === 'shared' ? 'Certificate shared.' : 'A4 PDF downloaded.', 'success');
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        onNotify('A4 Landscape PDF downloaded.', 'success');
      }
    } catch {
      onNotify('Failed to generate certificate PDF.', 'error');
    }
  };

  const handleRevoke = async () => {
    if (!previewCert || !revokeReason.trim()) return;
    setRevoking(true);
    try {
      const res = await authFetch(`/api/certificates/${previewCert.id}/revoke`, {
        method: 'POST',
        body: JSON.stringify({ reason: revokeReason.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not revoke');
      setPreviewCert(null);
      setShowRevoke(false);
      setRevokeReason('');
      onNotify('Certificate revoked.', 'info');
      loadData();
      onRefreshDashboard();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Revoke failed', 'error');
    } finally {
      setRevoking(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-slate-600">A4 landscape certificates with unique serial numbers and QR verification.</p>
        {canIssue && (
          <button type="button" onClick={() => setIssueOpen(true)} className={`${primaryBtnCls} min-h-[38px] text-xs px-3.5 shrink-0`}>
            <Plus className="w-4 h-4" />
            Generate
          </button>
        )}
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="h-24 bg-white rounded-2xl border border-slate-200/70 animate-pulse" />
          ))}
        </div>
      ) : certs.length === 0 ? (
        <EmptyState
          icon={Award}
          title="No certificates issued"
          description="Verify student eligibility and generate QR-coded A4 landscape certificates."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {certs.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setPreviewCert(c);
                setShowRevoke(false);
                setRevokeReason('');
              }}
              className="text-left bg-white rounded-2xl border border-slate-200/80 p-4 hover:border-[#0F2547]/30 transition-all"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-mono text-slate-500">{c.certificateNumber}</p>
                  <p className="text-sm font-bold text-[#0F2547] truncate mt-0.5">{c.studentName}</p>
                  <p className="text-xs text-slate-600 truncate">{c.courseName}</p>
                </div>
                <StatusText status={c.status} />
              </div>
              <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                <span>Grade {c.grade} · Issued {c.issueDate}</span>
                <span className="font-mono text-[#0F2547]">{c.verificationCode}</span>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Generate Certificate Sheet */}
      <BottomSheet
        open={issueOpen}
        onClose={() => setIssueOpen(false)}
        title="Generate Certificate"
        subtitle="Automatic attendance & fee eligibility check"
        footer={
          <button type="submit" form="cert-form" disabled={issuing || !selectedStudentId} className={`${primaryBtnCls} w-full`}>
            {issuing ? 'Generating...' : 'Issue QR Certificate'}
          </button>
        }
      >
        <form id="cert-form" onSubmit={handleIssue} className="space-y-3.5">
          <div>
            <label className={labelCls}>Select Student *</label>
            <select required value={selectedStudentId} onChange={(e) => setSelectedStudentId(e.target.value)} className={inputCls}>
              <option value="">Choose a student...</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName} ({s.studentCode})
                </option>
              ))}
            </select>
          </div>

          {eligibility && (
            <div className={`rounded-2xl p-3.5 border text-xs space-y-2 ${eligibility.eligible ? 'bg-emerald-50/70 border-emerald-200' : 'bg-amber-50/70 border-amber-200'}`}>
              <div className="flex items-center gap-2 font-bold">
                {eligibility.eligible ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                    <span className="text-emerald-900">Student is eligible</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-4 h-4 text-amber-700" />
                    <span className="text-amber-900">Eligibility review advised</span>
                  </>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <p>
                  Attendance:{' '}
                  <strong className={eligibility.attendanceMet ? 'text-emerald-800' : 'text-rose-800'}>
                    {eligibility.attendancePct}%
                  </strong>{' '}
                  (min {eligibility.minAttendanceRequired}%)
                </p>
                <p>
                  Fee Balance:{' '}
                  <strong className={eligibility.feeCleared ? 'text-emerald-800' : 'text-rose-800'}>
                    {formatMoney(eligibility.feeBalance, sym)}
                  </strong>
                </p>
              </div>
            </div>
          )}

          <div>
            <label className={labelCls}>Course *</label>
            <select required value={courseId} onChange={(e) => setCourseId(e.target.value)} className={inputCls}>
              <option value="">Select course</option>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Completion Date</label>
              <input required type="date" value={completionDate} onChange={(e) => setCompletionDate(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Grade</label>
              <select value={grade} onChange={(e) => setGrade(e.target.value)} className={inputCls}>
                <option value="A+">A+ (Distinction)</option>
                <option value="A">A (Excellent)</option>
                <option value="B+">B+ (Very Good)</option>
                <option value="B">B (Good)</option>
                <option value="Pass">Pass</option>
              </select>
            </div>
          </div>

          <div>
            <label className={labelCls}>Remarks</label>
            <input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Optional achievement note" className={inputCls} />
          </div>
        </form>
      </BottomSheet>

      {/* Preview A4 Landscape Certificate Sheet */}
      <BottomSheet
        open={Boolean(previewCert)}
        onClose={() => setPreviewCert(null)}
        title="Certificate Preview"
        subtitle={previewCert?.certificateNumber}
        footer={
          previewCert ? (
            <div className="space-y-2">
              <div className="flex gap-2">
                <button type="button" onClick={() => handlePDF(previewCert, false)} className={`${primaryBtnCls} flex-1`}>
                  <Download className="w-4 h-4" />
                  Download A4 PDF
                </button>
                <button type="button" onClick={() => handlePDF(previewCert, true)} className={`${secondaryBtnCls} px-4`} aria-label="Share certificate">
                  <Share2 className="w-4 h-4" />
                </button>
              </div>
              {canIssue && previewCert.status === 'issued' && !showRevoke && (
                <button type="button" onClick={() => setShowRevoke(true)} className="w-full py-1.5 text-xs font-semibold text-rose-700 hover:underline">
                  Revoke certificate
                </button>
              )}
            </div>
          ) : undefined
        }
      >
        {previewCert && (
          <div className="space-y-4">
            {/* Scaled A4 Landscape Visual Card */}
            <div className="relative bg-white border-[3px] border-[#0F2547] rounded-xl p-1 shadow-sm aspect-[297/210] overflow-hidden">
              <div className="w-full h-full border border-blue-600/40 rounded-lg p-3 sm:p-5 flex flex-col justify-between text-center relative">
                <div className="bg-[#0F2547] h-2 -mx-3 -mt-3 sm:-mx-5 sm:-mt-5 mb-2" />
                <div>
                  <p className="text-[9px] sm:text-[11px] font-display font-bold text-[#0F2547] tracking-wide uppercase">
                    {settings.instituteName}
                  </p>
                  <p className="text-base sm:text-xl font-serif font-bold text-[#0F2547] mt-1">
                    Certificate of Completion
                  </p>
                </div>
                <div>
                  <p className="text-[9px] text-slate-500">This is to certify that</p>
                  <p className="text-lg sm:text-2xl font-serif font-bold text-slate-900 mt-0.5 truncate">
                    {previewCert.studentName}
                  </p>
                  <p className="text-[9px] text-slate-500 mt-1">completed</p>
                  <p className="text-xs sm:text-sm font-bold text-[#0F2547] truncate">{previewCert.courseName}</p>
                  <p className="text-[9px] text-slate-500 mt-0.5">
                    Grade {previewCert.grade} · {previewCert.completionDate}
                  </p>
                </div>
                <div className="flex items-end justify-between text-left">
                  <div className="flex items-center gap-1.5">
                    {qrPreview && <img src={qrPreview} alt="Verification QR" className="w-10 h-10 sm:w-12 sm:h-12" />}
                    <div className="text-[7px] sm:text-[8px] font-mono text-slate-600">
                      <p className="font-bold text-[#0F2547]">{previewCert.verificationCode}</p>
                      <p>Scan to verify</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-[8px] sm:text-[9px] font-bold text-[#0F2547] border-t border-[#0F2547] pt-0.5">
                      {settings.directorName}
                    </p>
                    <p className="text-[7px] text-slate-500">{settings.directorTitle}</p>
                  </div>
                </div>
                {previewCert.status === 'revoked' && (
                  <div className="absolute inset-0 flex items-center justify-center bg-white/40">
                    <span className="text-2xl sm:text-3xl font-bold text-rose-700 border-4 border-rose-700 px-4 py-1 -rotate-12">
                      REVOKED
                    </span>
                  </div>
                )}
              </div>
            </div>

            {showRevoke && (
              <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3.5 space-y-2.5">
                <label className="block text-xs font-bold text-rose-900">Revocation Reason *</label>
                <input
                  value={revokeReason}
                  onChange={(e) => setRevokeReason(e.target.value)}
                  placeholder="Enter reason for revoking this certificate"
                  className={inputCls}
                />
                <div className="flex gap-2">
                  <button type="button" onClick={() => setShowRevoke(false)} className={`${secondaryBtnCls} flex-1 text-xs min-h-[38px]`}>Cancel</button>
                  <button
                    type="button"
                    disabled={revoking || !revokeReason.trim()}
                    onClick={handleRevoke}
                    className="flex-1 min-h-[38px] rounded-xl bg-rose-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    Confirm Revoke
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </BottomSheet>
    </div>
  );
}
