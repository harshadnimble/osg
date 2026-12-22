import React, { useState } from 'react';
import { Award, CheckCircle2, ShieldCheck, XCircle, Search, ArrowRight } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';
import { BottomSheet, inputCls, primaryBtnCls } from './ui';

export function LoginView({ initialVerifyCode }: { initialVerifyCode?: string }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [verifyOpen, setVerifyOpen] = useState(Boolean(initialVerifyCode));
  const [verifyCode, setVerifyCode] = useState(initialVerifyCode || '');
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<{
    valid: boolean;
    error?: string;
    certificate?: {
      certificateNumber: string;
      verificationCode: string;
      studentName: string;
      courseName: string;
      issueDate: string;
      completionDate: string;
      grade: string;
      status: string;
      instituteName: string;
    };
  } | null>(null);

  React.useEffect(() => {
    if (initialVerifyCode) {
      runVerify(initialVerifyCode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialVerifyCode]);

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      console.error('Sign in failed:', err);
      setError('Sign-in was cancelled or blocked. Please allow popups and try again.');
    } finally {
      setLoading(false);
    }
  };

  async function runVerify(codeInput?: string) {
    const code = (codeInput ?? verifyCode).trim();
    if (!code) return;
    setVerifying(true);
    setVerifyResult(null);
    try {
      const res = await fetch(`/api/public/verify/${encodeURIComponent(code)}`);
      const data = await res.json();
      if (!res.ok) {
        setVerifyResult({ valid: false, error: data.error || 'Certificate not found.' });
      } else {
        setVerifyResult(data);
      }
    } catch {
      setVerifyResult({ valid: false, error: 'Unable to reach verification server right now.' });
    } finally {
      setVerifying(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F4F6FA] flex flex-col lg:grid lg:grid-cols-12">
      {/* Architectural Hero Band */}
      <div className="relative lg:col-span-7 h-56 sm:h-64 lg:h-screen bg-[#0F2547] overflow-hidden shrink-0">
        <img
          src="/src/assets/images/institute_campus_hero_1797950836264.jpg"
          alt="Diamond Institute campus interior"
          className="absolute inset-0 w-full h-full object-cover"
          referrerPolicy="no-referrer"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#09172C]/92 via-[#0F2547]/55 to-[#09172C]/25" />
        <div className="relative z-10 h-full flex flex-col justify-between p-6 lg:p-12">
          <div className="flex items-center gap-3">
            <img
              src="/src/assets/images/diamond_institute_emblem_1797950839700.jpg"
              alt="Diamond Institute emblem"
              className="w-10 h-10 rounded-xl object-cover shadow-md border border-white/20"
              referrerPolicy="no-referrer"
            />
            <span className="font-display font-bold text-white text-base tracking-tight">
              Diamond Institute
            </span>
          </div>
          <div className="max-w-lg">
            <h1 className="text-2xl sm:text-3xl lg:text-5xl font-display font-bold text-white leading-tight [text-wrap:balance]">
              Institute operations, built for mobile.
            </h1>
            <p className="hidden sm:block text-sm lg:text-base text-slate-200 mt-3 leading-relaxed">
              Manage admissions, one-tap batch attendance, manual payment verification, course duration tracking, and QR-verified certificates from your phone.
            </p>
          </div>
        </div>
      </div>

      {/* Sign-In Panel */}
      <div className="flex-1 lg:col-span-5 flex flex-col justify-center px-5 py-8 sm:px-10 lg:px-14">
        <div className="w-full max-w-sm mx-auto">
          <p className="text-xs font-semibold text-blue-700 mb-2">Staff &amp; Administrator Access</p>
          <h2 className="text-2xl font-display font-bold text-[#0F2547]">Sign in to manage</h2>
          <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
            Authorized access for Super Admins, Admins, Teachers, and Staff. No student login portal is used on this app.
          </p>

          {error && (
            <div className="mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={loading}
            className={`${primaryBtnCls} w-full mt-6 min-h-[48px] shadow-sm shadow-[#0F2547]/15`}
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#FFFFFF"
                d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z"
              />
            </svg>
            {loading ? 'Signing in...' : 'Continue with Google'}
          </button>

          <div className="mt-6 pt-6 border-t border-slate-200/80 space-y-3">
            <div className="flex items-start gap-2.5 text-xs text-slate-600">
              <ShieldCheck className="w-4 h-4 text-[#0F2547] shrink-0 mt-0.5" />
              <span>Role-based access controls protect student records, payment verification, and audit history.</span>
            </div>
            <button
              type="button"
              onClick={() => setVerifyOpen(true)}
              className="w-full min-h-[44px] px-4 rounded-xl bg-white border border-slate-200 text-[#0F2547] text-xs font-semibold flex items-center justify-between hover:bg-slate-50 transition-colors"
            >
              <span className="flex items-center gap-2">
                <Award className="w-4 h-4 text-blue-700" />
                Verify a Certificate QR Code
              </span>
              <ArrowRight className="w-4 h-4 text-slate-400" />
            </button>
          </div>
        </div>
      </div>

      <BottomSheet
        open={verifyOpen}
        onClose={() => setVerifyOpen(false)}
        title="Verify Certificate"
        subtitle="Enter a certificate number or QR verification code"
      >
        <div className="space-y-4">
          <div className="flex gap-2">
            <input
              type="text"
              value={verifyCode}
              onChange={(e) => setVerifyCode(e.target.value)}
              placeholder="e.g. VRF-NRAO26A1 or DI-CERT-2026-0001"
              className={inputCls}
            />
            <button
              type="button"
              onClick={() => runVerify()}
              disabled={verifying || !verifyCode.trim()}
              className={`${primaryBtnCls} shrink-0 px-4`}
            >
              <Search className="w-4 h-4" />
            </button>
          </div>

          {verifying && <p className="text-xs text-slate-500">Checking institute registry...</p>}

          {verifyResult && verifyResult.certificate && (
            <div
              className={`rounded-2xl p-4 border ${
                verifyResult.valid
                  ? 'bg-emerald-50/70 border-emerald-200'
                  : 'bg-rose-50/70 border-rose-200'
              }`}
            >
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
                <div>
                  <dt className="text-slate-500">Student</dt>
                  <dd className="font-semibold text-slate-900">{verifyResult.certificate.studentName}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Certificate No</dt>
                  <dd className="font-mono font-medium text-slate-900">{verifyResult.certificate.certificateNumber}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-slate-500">Course</dt>
                  <dd className="font-semibold text-slate-900">{verifyResult.certificate.courseName}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Completed</dt>
                  <dd className="font-medium text-slate-900">{verifyResult.certificate.completionDate}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Grade</dt>
                  <dd className="font-semibold text-slate-900">{verifyResult.certificate.grade}</dd>
                </div>
              </dl>
            </div>
          )}

          {verifyResult && !verifyResult.certificate && (
            <div className="rounded-2xl p-4 bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {verifyResult.error || 'No matching certificate found.'}
            </div>
          )}
        </div>
      </BottomSheet>
    </div>
  );
}
