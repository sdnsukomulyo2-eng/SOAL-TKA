import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  BookOpen,
  Calculator,
  CheckCircle2,
  Clock,
  CreditCard,
  KeyRound,
  Play,
  Printer,
  RotateCcw,
  Star,
  Target,
  TrendingUp,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { ExamPackage, UserProfile } from '../types.ts';

interface StudentDashboardProps {
  user: UserProfile;
  dataSaver: boolean;
  initialAccessCode?: string;
  onStartSession: (sessionId: number) => void;
  onViewResult: (resultId: number) => void;
}

interface DashboardPayload {
  student: {
    id: number;
    nisn: string;
    student_number: string;
    weekly_target: number;
    stars: number;
    class_name: string;
    school_name: string;
    npsn: string;
  };
  stats: {
    totalCompleted: number;
    latestScore: number | null;
    avgScore: number;
    weeklyDone: number;
    weeklyTarget: number;
    stars: number;
    wrongQuestionsCount: number;
  };
  badges: Array<{
    id: number;
    badge_code: string;
    title: string;
    description: string;
    earned_at: string;
  }>;
  competency: {
    materials: Array<{
      materialId: number;
      materialName: string;
      subjectName: string;
      competency: string;
      masteryPercent: number;
      attempts: number;
    }>;
    bestMaterial: string | null;
    lowestMaterial: string | null;
    recommendations: string[];
  };
  packages: ExamPackage[];
  history: Array<{
    id: number;
    package_title: string;
    mode: string;
    subject_name: string;
    final_score: number;
    correct_count: number;
    wrong_count: number;
    blank_count: number;
    duration_seconds: number;
    created_at: string;
  }>;
}

export const StudentDashboard: React.FC<StudentDashboardProps> = ({
  user,
  dataSaver,
  initialAccessCode,
  onStartSession,
  onViewResult,
}) => {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [accessCode, setAccessCode] = useState(initialAccessCode || '');
  const [joining, setJoining] = useState(false);
  const [showCardModal, setShowCardModal] = useState(false);
  const [binImgErr, setBinImgErr] = useState(false);
  const [matImgErr, setMatImgErr] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<DashboardPayload>('/api/student/dashboard');
      setData(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal memuat dashboard siswa.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const startPackage = async (packageId: number) => {
    setError('');
    try {
      const res = await apiFetch<{ sessionId: number; autoSubmitted?: boolean; resultId?: number }>(
        '/api/sessions/start',
        {
          method: 'POST',
          body: JSON.stringify({ packageId }),
        }
      );
      if (res.autoSubmitted && res.resultId) {
        onViewResult(res.resultId);
      } else {
        onStartSession(res.sessionId);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Tidak dapat memulai sesi ujian.');
    }
  };

  const handleJoinCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessCode.trim()) return;
    setJoining(true);
    setError('');
    try {
      const res = await apiFetch<{ package: ExamPackage }>('/api/student/join-code', {
        method: 'POST',
        body: JSON.stringify({ accessCode }),
      });
      await startPackage(res.package.id);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Kode ujian tidak ditemukan.');
    } finally {
      setJoining(false);
    }
  };

  const handleRetryWrong = async () => {
    setError('');
    try {
      const res = await apiFetch<{ sessionId: number }>('/api/student/retry-wrong', {
        method: 'POST',
      });
      onStartSession(res.sessionId);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal membuat latihan ulang.');
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
          Memuat ruang belajar siswa...
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        <div className="rounded-2xl border border-red-200 bg-white p-6 text-red-700 dark:border-red-900 dark:bg-slate-900 dark:text-red-300">
          {error || 'Gagal memuat data siswa.'}
        </div>
      </div>
    );
  }

  const { student, stats, badges, competency, packages, history } = data;
  const binPracticePkg = packages.find((p) => p.subject_name === 'Bahasa Indonesia' && p.mode === 'latihan');
  const matPracticePkg = packages.find((p) => p.subject_name === 'Matematika' && p.mode === 'latihan');
  const weeklyPercent = Math.min(100, Math.round((stats.weeklyDone / Math.max(1, stats.weeklyTarget)) * 100));

  // Build SVG score trend points
  const chartPoints = [...history].slice(0, 8).reverse();
  const encouragingMessage =
    stats.avgScore >= 85
      ? 'Luar biasa! Pertahankan ketelitian dan semangat belajarmu.'
      : stats.avgScore >= 70
        ? 'Kemajuanmu sangat baik! Sedikit lagi seluruh materi akan kamu kuasai.'
        : 'Terus berlatih dengan tenang! Setiap latihan membuat pemahamanmu makin kuat.';

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/60 dark:text-red-200">
          {error}
        </div>
      )}

      {/* Greeting & Motivational Banner */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {student.school_name} · {student.class_name} · NISN {student.nisn}
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold text-slate-900 sm:text-3xl dark:text-white">
              Halo, {user.full_name}!
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
              {encouragingMessage}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 dark:border-amber-900 dark:bg-amber-950/50">
              <Star className="h-5 w-5 fill-amber-400 text-amber-500" />
              <div>
                <p className="font-mono-num text-lg font-bold text-amber-900 dark:text-amber-200">
                  {stats.stars} Bintang
                </p>
                <p className="text-xs text-amber-700 dark:text-amber-300">Poin Latihan</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowCardModal(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <CreditCard className="h-4 w-4" />
              <span>Kartu Peserta</span>
            </button>

            {stats.wrongQuestionsCount > 0 && (
              <button
                type="button"
                onClick={handleRetryWrong}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-blue-700"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Latih Ulang Soal Salah ({stats.wrongQuestionsCount})</span>
              </button>
            )}
          </div>
        </div>

        {/* 4 Summary Metrics + Weekly Target */}
        <div className="mt-6 grid grid-cols-2 gap-4 border-t border-slate-200 pt-5 lg:grid-cols-4 dark:border-slate-800">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Latihan Dikerjakan</p>
            <p className="mt-1 font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
              {stats.totalCompleted}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Nilai Latihan Terakhir</p>
            <p className="mt-1 font-mono-num text-2xl font-bold text-blue-600 dark:text-blue-400">
              {stats.latestScore !== null ? stats.latestScore : '-'}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Rata-rata Nilai Latihan</p>
            <p className="mt-1 font-mono-num text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              {stats.totalCompleted > 0 ? stats.avgScore : '-'}
            </p>
          </div>
          <div>
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Target Mingguan</span>
              <span className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">
                {stats.weeklyDone}/{stats.weeklyTarget}
              </span>
            </div>
            <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all"
                style={{ width: `${weeklyPercent}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Subject Cards + Join by Code */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-8">
          {/* Bahasa Indonesia Card */}
          <div className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            {!dataSaver && !binImgErr ? (
              <img
                src="/src/assets/images/subject_bahasa_indonesia_1796012548622.jpg"
                alt="Ilustrasi Bahasa Indonesia Kelas 6"
                referrerPolicy="no-referrer"
                onError={() => setBinImgErr(true)}
                className="h-36 w-full object-cover"
              />
            ) : (
              <div className="flex h-24 items-center gap-3 bg-blue-600 px-5 text-white">
                <BookOpen className="h-7 w-7" />
                <span className="font-display text-lg font-bold">Bahasa Indonesia</span>
              </div>
            )}
            <div className="flex flex-1 flex-col justify-between p-5">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Bahasa Indonesia
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  Literasi bacaan, ide pokok, simpulan, makna kata, teks sastra, dan tabel.
                </p>
              </div>
              <button
                type="button"
                disabled={!binPracticePkg}
                onClick={() => binPracticePkg && startPackage(binPracticePkg.id)}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50"
              >
                <Play className="h-4 w-4" />
                <span>Mulai Latihan Bahasa Indonesia</span>
              </button>
            </div>
          </div>

          {/* Matematika Card */}
          <div className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            {!dataSaver && !matImgErr ? (
              <img
                src="/src/assets/images/subject_matematika_1796012549492.jpg"
                alt="Ilustrasi Matematika Kelas 6"
                referrerPolicy="no-referrer"
                onError={() => setMatImgErr(true)}
                className="h-36 w-full object-cover"
              />
            ) : (
              <div className="flex h-24 items-center gap-3 bg-emerald-600 px-5 text-white">
                <Calculator className="h-7 w-7" />
                <span className="font-display text-lg font-bold">Matematika</span>
              </div>
            )}
            <div className="flex flex-1 flex-col justify-between p-5">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Matematika
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  Bilangan, pecahan, FPB &amp; KPK, bangun datar/ruang, pengukuran, dan data.
                </p>
              </div>
              <button
                type="button"
                disabled={!matPracticePkg}
                onClick={() => matPracticePkg && startPackage(matPracticePkg.id)}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
              >
                <Play className="h-4 w-4" />
                <span>Mulai Latihan Matematika</span>
              </button>
            </div>
          </div>
        </div>

        {/* Join by Access Code + Badges */}
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Masuk dengan Kode Ujian
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Masukkan kode dari guru (contoh: TKA6A, BIN6A, MAT6A).
            </p>
            <form onSubmit={handleJoinCode} className="mt-3 flex gap-2">
              <input
                type="text"
                value={accessCode}
                onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
                placeholder="Kode Ujian"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono-num text-sm uppercase text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
              <button
                type="submit"
                disabled={joining}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <KeyRound className="h-4 w-4" />
                <span>Buka</span>
              </button>
            </form>
          </div>

          <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
              <Award className="h-4 w-4 text-amber-500" />
              <span>Lencana Pencapaian ({badges.length})</span>
            </h3>
            {badges.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Selesaikan latihan pertamamu untuk meraih lencana pertamamu!
              </p>
            ) : (
              <div className="mt-2.5 space-y-2">
                {badges.map((b) => (
                  <div
                    key={b.id}
                    className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 dark:border-amber-900/60 dark:bg-amber-950/30"
                  >
                    <p className="text-xs font-bold text-amber-900 dark:text-amber-200">{b.title}</p>
                    <p className="text-xs text-amber-800/80 dark:text-amber-300/80">{b.description}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Available Exam & Simulation Packages */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Latihan &amp; Simulasi TKA Tersedia
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pilih paket latihan bebas waktu atau simulasi TKA berbatas waktu.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {packages.map((pkg) => {
            const qCount = pkg.actual_question_count ?? pkg.question_count;
            const attemptsUsed = pkg.my_attempts ?? 0;
            const exhausted = attemptsUsed >= pkg.max_attempts && !pkg.ongoing_session_id;

            return (
              <div
                key={pkg.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>
                      {pkg.subject_name} · Mode {pkg.mode.toUpperCase()} · Kode{' '}
                      <strong className="font-mono-num text-slate-800 dark:text-slate-200">{pkg.access_code}</strong>
                    </span>
                    <span className="tabular-nums">
                      {attemptsUsed}/{pkg.max_attempts} percobaan
                    </span>
                  </div>
                  <h3 className="mt-1.5 font-display text-base font-bold text-slate-900 dark:text-white">
                    {pkg.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {pkg.description}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-3 dark:border-slate-800">
                  <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
                    <span className="tabular-nums">{qCount} soal</span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Clock className="h-3.5 w-3.5" />
                      {pkg.duration_minutes > 0 ? `${pkg.duration_minutes} menit` : 'Bebas waktu'}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={exhausted || qCount === 0}
                    onClick={() => startPackage(pkg.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:opacity-40"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>
                      {pkg.ongoing_session_id
                        ? 'Lanjutkan'
                        : exhausted
                          ? 'Batas Tercapai'
                          : 'Kerjakan'}
                    </span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Competency Analysis & Score Chart */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Competency Mastery */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="flex items-center gap-2 font-display text-lg font-bold text-slate-900 dark:text-white">
                <Target className="h-5 w-5 text-blue-600" />
                <span>Analisis Kompetensi Belajarmu</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pemetaan materi yang sudah dikuasai dan yang perlu dipelajari kembali.
              </p>
            </div>
          </div>

          {competency.materials.length === 0 ? (
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Kerjakan minimal 1 paket latihan untuk melihat pemetaan penguasaan materimu.
            </p>
          ) : (
            <div className="space-y-3">
              {competency.materials.map((m) => (
                <div key={m.materialId}>
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {m.materialName}{' '}
                      <span className="text-xs text-slate-500 dark:text-slate-400">({m.subjectName})</span>
                    </span>
                    <span
                      className={`font-mono-num text-xs font-bold ${
                        m.masteryPercent >= 75
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {m.masteryPercent}%
                    </span>
                  </div>
                  <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full ${
                        m.masteryPercent >= 75 ? 'bg-emerald-600' : 'bg-amber-500'
                      }`}
                      style={{ width: `${Math.min(100, m.masteryPercent)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Recommendations */}
          <div className="mt-5 rounded-xl border border-blue-200 bg-blue-50/70 p-4 dark:border-blue-900 dark:bg-blue-950/40">
            <p className="text-xs font-bold text-blue-900 dark:text-blue-200">Rekomendasi Belajar:</p>
            <ul className="mt-1.5 space-y-1 text-xs text-blue-900 dark:text-blue-200">
              {competency.recommendations.map((rec, i) => (
                <li key={i} className="flex items-start gap-1.5">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                  <span>{rec}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Score Trend & History */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-slate-900 dark:text-white">
            <TrendingUp className="h-5 w-5 text-emerald-600" />
            <span>Perkembangan Nilai</span>
          </h2>

          {chartPoints.length > 1 ? (
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
              <svg viewBox="0 0 320 120" className="h-32 w-full">
                <line x1="20" y1="20" x2="300" y2="20" stroke="currentColor" className="text-slate-200 dark:text-slate-800" strokeDasharray="3 3" />
                <line x1="20" y1="60" x2="300" y2="60" stroke="currentColor" className="text-slate-200 dark:text-slate-800" strokeDasharray="3 3" />
                <line x1="20" y1="100" x2="300" y2="100" stroke="currentColor" className="text-slate-200 dark:text-slate-800" />
                <polyline
                  fill="none"
                  stroke="#2563EB"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={chartPoints
                    .map((pt, i) => {
                      const x = 25 + (i * 270) / Math.max(1, chartPoints.length - 1);
                      const y = 100 - (pt.final_score / 100) * 80;
                      return `${x},${y}`;
                    })
                    .join(' ')}
                />
                {chartPoints.map((pt, i) => {
                  const x = 25 + (i * 270) / Math.max(1, chartPoints.length - 1);
                  const y = 100 - (pt.final_score / 100) * 80;
                  return (
                    <g key={pt.id}>
                      <circle cx={x} cy={y} r="4.5" fill="#2563EB" stroke="#fff" strokeWidth="1.5" />
                      <text x={x} y={y - 8} textAnchor="middle" className="fill-slate-700 text-[10px] font-bold dark:fill-slate-300">
                        {pt.final_score}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              Grafik perkembangan akan tampil setelah menyelesaikan minimal 2 sesi latihan.
            </p>
          )}

          <div className="mt-5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Riwayat Latihan Terakhir</h3>
            {history.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Belum ada riwayat pengerjaan.</p>
            ) : (
              <div className="mt-2.5 max-h-64 space-y-2 overflow-y-auto pr-1">
                {history.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => onViewResult(h.id)}
                    className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-left transition hover:border-blue-400 dark:border-slate-800 dark:bg-slate-950"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {h.package_title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {h.subject_name} · {new Date(h.created_at).toLocaleDateString('id-ID')}
                      </p>
                    </div>
                    <div className="ml-3 text-right shrink-0">
                      <span className="font-mono-num text-base font-bold text-blue-600 dark:text-blue-400">
                        {h.final_score}
                      </span>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Pembahasan →</p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Printable Student Participant Card Modal */}
      {showCardModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="no-print mb-4 flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Kartu Peserta Latihan TKA
              </h3>
              <button
                type="button"
                onClick={() => setShowCardModal(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-xl border-2 border-blue-600 bg-white p-5 text-slate-900">
              <div className="border-b border-slate-200 pb-3 text-center">
                <p className="font-display text-sm font-bold text-blue-700">TKA SMART CLASS 6</p>
                <p className="text-xs font-semibold text-slate-700">{student.school_name}</p>
                <p className="text-[11px] text-slate-500">KARTU PESERTA LATIHAN &amp; SIMULASI</p>
              </div>
              <div className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-500">Nama Peserta</span>
                  <span className="font-bold">{user.full_name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Kelas / No. Absen</span>
                  <span className="font-semibold">{student.class_name} ({student.student_number})</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">NISN</span>
                  <span className="font-mono-num font-semibold">{student.nisn}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Username Login</span>
                  <span className="font-mono-num font-semibold">{user.username}</span>
                </div>
              </div>
            </div>

            <div className="no-print mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
              >
                <Printer className="h-4 w-4" />
                <span>Cetak Kartu</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
