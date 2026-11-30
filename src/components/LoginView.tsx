import React, { useEffect, useState } from 'react';
import { BookOpen, GraduationCap, KeyRound, LogIn, ShieldCheck, Users } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api.ts';
import type { DemoAccount, UserProfile, UserRole } from '../types.ts';

interface LoginViewProps {
  onLoginSuccess: (user: UserProfile) => void;
  dataSaver: boolean;
  initialAccessCode?: string;
}

export const LoginView: React.FC<LoginViewProps> = ({
  onLoginSuccess,
  dataSaver,
  initialAccessCode,
}) => {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [demoAccounts, setDemoAccounts] = useState<DemoAccount[]>([]);
  const [schoolName, setSchoolName] = useState('SD Negeri Sukomulyo 02');
  const [parentEnabled, setParentEnabled] = useState(true);
  const [demoTab, setDemoTab] = useState<UserRole>('siswa');
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    apiFetch<{
      accounts: DemoAccount[];
      school?: { name: string; allow_parent_access: number };
    }>('/api/demo-accounts')
      .then((res) => {
        setDemoAccounts(res.accounts || []);
        if (res.school?.name) setSchoolName(res.school.name);
        if (res.school) setParentEnabled(res.school.allow_parent_access === 1);
      })
      .catch(() => {
        // ignore initial fetch error
      });
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      setAuthToken(data.token);
      onLoginSuccess(data.user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal masuk ke aplikasi.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async (username: string) => {
    setError('');
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/demo-login', {
        method: 'POST',
        body: JSON.stringify({ username }),
      });
      setAuthToken(data.token);
      onLoginSuccess(data.user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal masuk dengan akun demo.');
    } finally {
      setLoading(false);
    }
  };

  const filteredDemo = demoAccounts.filter((acc) => acc.role === demoTab);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
      {initialAccessCode && (
        <div className="mb-6 flex items-center justify-between rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-100">
          <span>
            Kode akses ujian <strong className="font-mono-num">{initialAccessCode}</strong> terdeteksi. Masuk sebagai siswa untuk langsung mengerjakan paket tersebut.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
        {/* Left Hero Showcase */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <div className="mb-3 flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>{schoolName}</span>
              <span aria-hidden="true">·</span>
              <span>Kelas 6 SD/MI</span>
              <span aria-hidden="true">·</span>
              <span>Bahasa Indonesia &amp; Matematika</span>
            </div>

            <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl dark:text-white" style={{ textWrap: 'balance' }}>
              Belajar, Berlatih, dan Raih Hasil Terbaik!
            </h1>

            <p className="mt-3 max-w-xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
              Platform latihan, simulasi Tes Kemampuan Akademik (TKA), dan evaluasi kompetensi kelas 6 SD/MI dengan soal Pilihan Ganda, PGK Multiple Selection, PGK Kategori, serta pembahasan langkah demi langkah.
            </p>
          </div>

          <div className="my-6 overflow-hidden rounded-xl border border-slate-200 bg-blue-50 dark:border-slate-800 dark:bg-slate-800">
            {!dataSaver && !imgFailed ? (
              <img
                src="/src/assets/images/hero_tka_classroom_1796012548863.jpg"
                alt="Siswa kelas 6 SD belajar bersama di TKA SMART CLASS 6"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="h-56 w-full object-cover sm:h-64"
              />
            ) : (
              <div className="flex h-44 flex-col items-center justify-center gap-2 bg-gradient-to-br from-blue-600 to-blue-700 p-6 text-center text-white">
                <GraduationCap className="h-10 w-10 text-amber-300" />
                <p className="font-display text-lg font-semibold">TKA SMART CLASS 6</p>
                <p className="text-xs text-blue-100">Mode hemat kuota aktif · Ilustrasi disembunyikan</p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-5 sm:grid-cols-3 dark:border-slate-800">
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">3 Mode Evaluasi</p>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                Latihan santai, Simulasi TKA berwaktu, dan Ulangan Guru.
              </p>
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">Pembahasan Jelas</p>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                Langkah penyelesaian matematika dan rujukan teks bacaan.
              </p>
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">Analisis Kompetensi</p>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                Rekomendasi materi yang perlu dipelajari kembali secara otomatis.
              </p>
            </div>
          </div>
        </div>

        {/* Right Login + Demo Switcher */}
        <div className="flex flex-col justify-between gap-6 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <div className="mb-5">
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                Masuk ke Akun
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Gunakan username/email sekolah atau pilih akun demo di bawah.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/60 dark:text-red-200"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200">
                  Username atau Email
                </label>
                <input
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Contoh: siswa1 atau guru1"
                  required
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200">
                  Kata Sandi
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Kata sandi demo: tka2026"
                  required
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-60"
              >
                <LogIn className="h-4 w-4" />
                <span>{loading ? 'Memproses...' : 'Masuk Sekarang'}</span>
              </button>
            </form>
          </div>

          {/* Demo Account Quick Switcher */}
          <div className="border-t border-slate-200 pt-5 dark:border-slate-800">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Masuk Cepat Akun Demo (Sandi: tka2026)
              </span>
            </div>

            <div className="mb-3 grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setDemoTab('siswa')}
                className={`flex items-center justify-center gap-1 rounded-lg px-2 py-2 text-xs font-medium transition whitespace-nowrap ${
                  demoTab === 'siswa'
                    ? 'bg-white text-blue-700 shadow-sm dark:bg-slate-900 dark:text-blue-400'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                <GraduationCap className="h-3.5 w-3.5" />
                <span>Siswa</span>
              </button>
              <button
                type="button"
                onClick={() => setDemoTab('guru')}
                className={`flex items-center justify-center gap-1 rounded-lg px-2 py-2 text-xs font-medium transition whitespace-nowrap ${
                  demoTab === 'guru'
                    ? 'bg-white text-blue-700 shadow-sm dark:bg-slate-900 dark:text-blue-400'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Guru</span>
              </button>
              <button
                type="button"
                onClick={() => setDemoTab('admin')}
                className={`flex items-center justify-center gap-1 rounded-lg px-2 py-2 text-xs font-medium transition whitespace-nowrap ${
                  demoTab === 'admin'
                    ? 'bg-white text-blue-700 shadow-sm dark:bg-slate-900 dark:text-blue-400'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Admin</span>
              </button>
              <button
                type="button"
                onClick={() => setDemoTab('orang_tua')}
                disabled={!parentEnabled}
                className={`flex items-center justify-center gap-1 rounded-lg px-2 py-2 text-xs font-medium transition whitespace-nowrap disabled:opacity-40 ${
                  demoTab === 'orang_tua'
                    ? 'bg-white text-blue-700 shadow-sm dark:bg-slate-900 dark:text-blue-400'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span>Wali</span>
              </button>
            </div>

            <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
              {filteredDemo.map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  disabled={loading}
                  onClick={() => handleDemoLogin(acc.username)}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-left transition hover:border-blue-400 hover:bg-blue-50/70 dark:border-slate-800 dark:bg-slate-950 dark:hover:border-blue-600 dark:hover:bg-blue-950/30"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                      {acc.full_name}
                    </p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {acc.username}
                      {acc.class_name ? ` · ${acc.class_name}` : ''}
                      {acc.specialty ? ` · ${acc.specialty}` : ''}
                    </p>
                  </div>
                  <span className="ml-2 inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400">
                    <KeyRound className="h-3.5 w-3.5" />
                    Masuk
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
