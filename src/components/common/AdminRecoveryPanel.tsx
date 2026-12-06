import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  Send,
  ShieldCheck,
  User
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatApiErrorMessage } from '../../services/storageService';

interface AdminRecoveryPanelProps {
  onBackToLogin: () => void;
  onSuccess: (message: string) => void;
  initialEmail?: string;
}

export const AdminRecoveryPanel: React.FC<AdminRecoveryPanelProps> = ({
  onBackToLogin,
  onSuccess,
  initialEmail = ''
}) => {
  const { adminAuthStatus, requestAdminEmailReset, confirmAdminEmailReset } = useApp();

  const [step, setStep] = useState<'request' | 'confirm'>('request');
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState('');
  const [newUsername, setNewUsername] = useState('admin');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    text: string;
    emailProviderMissing?: boolean;
  } | null>(null);

  const handleRequestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setFeedback({ ok: false, text: 'Masukkan alamat email pemulihan Admin yang valid.' });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    const res = await requestAdminEmailReset(cleanEmail);
    setSubmitting(false);

    if (res.ok) {
      setFeedback({
        ok: true,
        text: formatApiErrorMessage(
          res.message,
          'Kode verifikasi 6 digit telah dikirim ke email pemulihan Admin jika terdaftar.'
        )
      });
      setStep('confirm');
    } else {
      setFeedback({
        ok: false,
        emailProviderMissing: res.emailProviderMissing,
        text: formatApiErrorMessage(res.message, 'Gagal mengirim kode verifikasi email.')
      });
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const cleanEmail = email.trim();
    const cleanCode = code.trim();
    const cleanUser = newUsername.trim();

    if (!cleanEmail || !cleanEmail.includes('@')) {
      setFeedback({ ok: false, text: 'Masukkan alamat email pemulihan Admin.' });
      return;
    }
    if (!/^\d{6}$/.test(cleanCode)) {
      setFeedback({ ok: false, text: 'Kode verifikasi wajib 6 digit angka dari email.' });
      return;
    }
    if (cleanUser.length < 3) {
      setFeedback({ ok: false, text: 'Username Admin baru minimal 3 karakter.' });
      return;
    }
    if (newPassword.length < 6) {
      setFeedback({ ok: false, text: 'Sandi Admin baru minimal 6 karakter.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({ ok: false, text: 'Konfirmasi sandi baru tidak cocok.' });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    const res = await confirmAdminEmailReset({
      email: cleanEmail,
      code: cleanCode,
      newUsername: cleanUser,
      newPassword
    });
    setSubmitting(false);

    if (res.ok) {
      onSuccess(
        formatApiErrorMessage(
          res.message,
          'Username dan sandi Admin berhasil diperbarui melalui verifikasi email.'
        )
      );
    } else {
      setFeedback({
        ok: false,
        text: formatApiErrorMessage(res.message, 'Gagal memverifikasi kode reset Admin.')
      });
    }
  };

  return (
    <div className="w-full max-w-md space-y-4 bg-slate-800/60 border border-slate-700 rounded-2xl p-6">
      <div className="text-center space-y-2">
        <div className="w-12 h-12 mx-auto rounded-xl bg-sky-500/15 border border-sky-500/35 flex items-center justify-center text-sky-400">
          <Mail className="w-6 h-6" />
        </div>
        <h3 className="text-base font-bold text-white">
          Pemulihan Username &amp; Sandi Admin via Email
        </h3>
        <p className="text-xs text-slate-400 leading-relaxed">
          Gunakan email pemulihan Admin terdaftar
          {adminAuthStatus.recoveryEmailMasked ? (
            <>
              {' '}
              (<code className="text-sky-300 font-semibold">{adminAuthStatus.recoveryEmailMasked}</code>)
            </>
          ) : null}{' '}
          untuk mereset username dan kata sandi Admin.
        </p>
      </div>

      {adminAuthStatus.envOverrideActive && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-amber-200 text-[11px] leading-relaxed">
          Perhatian: <code className="font-bold">ADMIN_PASSCODE</code> sedang aktif di server.
          Kosongkan atau ubah variabel tersebut di Secrets server jika ingin mereset sandi melalui email.
        </div>
      )}

      {step === 'request' ? (
        <form onSubmit={handleRequestCode} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Email Pemulihan Admin Terdaftar:
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
              <input
                type="email"
                required
                autoFocus
                value={email}
                onChange={e => {
                  setEmail(e.target.value);
                  if (feedback) setFeedback(null);
                }}
                placeholder="Masukkan email pemulihan Admin..."
                className="w-full pl-9 pr-3.5 py-2.5 text-sm bg-slate-900 border border-slate-700 rounded-xl text-white placeholder:text-slate-500 focus:outline-hidden focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          {feedback && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                feedback.ok
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
              }`}
            >
              {feedback.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <div className="space-y-1 leading-relaxed">
                <p>{feedback.text}</p>
                {feedback.emailProviderMissing && (
                  <p className="text-[11px] text-amber-200/90">
                    Untuk Gmail SMTP, isi <code>SMTP_HOST=&quot;smtp.gmail.com&quot;</code>,{' '}
                    <code>SMTP_PORT=&quot;465&quot;</code>, <code>SMTP_USER</code>, dan Sandi Aplikasi
                    Gmail pada <code>SMTP_PASS</code> di pengaturan Secrets server.
                  </p>
                )}
              </div>
            </div>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onBackToLogin}
              className="flex-1 py-2.5 text-xs font-semibold bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-xl text-slate-300 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Kembali Login</span>
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 py-2.5 text-xs font-bold bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{submitting ? 'Mengirim...' : 'Kirim Kode Reset'}</span>
            </button>
          </div>

          <div className="text-center pt-1">
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setStep('confirm');
              }}
              className="text-[11px] text-sky-400 hover:text-sky-300 font-semibold cursor-pointer"
            >
              Sudah menerima kode verifikasi 6 digit? Masukkan kode →
            </button>
          </div>
        </form>
      ) : (
        <form onSubmit={handleConfirmReset} className="space-y-3.5">
          {feedback && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                feedback.ok
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
              }`}
            >
              {feedback.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span className="leading-relaxed">{feedback.text}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Email Pemulihan Admin:
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="Email pemulihan Admin..."
              className="w-full px-3.5 py-2 text-xs bg-slate-900 border border-slate-700 rounded-xl text-white focus:outline-hidden focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Kode Verifikasi 6 Digit (dari Email):
            </label>
            <input
              type="text"
              inputMode="numeric"
              required
              autoFocus
              maxLength={6}
              value={code}
              onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="Contoh: 482910"
              className="w-full px-3.5 py-2 text-sm font-mono tracking-[0.25em] text-center bg-slate-900 border border-sky-500/50 rounded-xl text-amber-300 focus:outline-hidden focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Username Admin Baru:
            </label>
            <div className="relative">
              <User className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
              <input
                type="text"
                required
                minLength={3}
                maxLength={50}
                value={newUsername}
                onChange={e => setNewUsername(e.target.value)}
                placeholder="Contoh: admin"
                className="w-full pl-8 pr-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-xl text-white focus:outline-hidden focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Sandi Baru (Min. 6):
              </label>
              <div className="relative">
                <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  placeholder="Sandi baru..."
                  className="w-full pl-8 pr-8 py-2 text-xs bg-slate-900 border border-slate-700 rounded-xl text-white focus:outline-hidden focus:ring-2 focus:ring-sky-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPass(!showPass)}
                  className="absolute right-2.5 top-2 text-slate-400 hover:text-white cursor-pointer"
                >
                  {showPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Ulangi Sandi Baru:
              </label>
              <input
                type={showPass ? 'text' : 'password'}
                required
                minLength={6}
                value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
                placeholder="Konfirmasi sandi..."
                className="w-full px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-xl text-white focus:outline-hidden focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setStep('request');
              }}
              className="flex-1 py-2.5 text-xs font-semibold bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-xl text-slate-300 cursor-pointer"
            >
              Kirim Ulang Kode
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 py-2.5 text-xs font-bold bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{submitting ? 'Memverifikasi...' : 'Simpan & Masuk'}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
