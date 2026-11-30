import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Printer,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { StimulusTable } from '../types.ts';

interface ResultViewProps {
  resultId: number;
  onBack: () => void;
  onRetryWrong?: () => void;
}

interface DiscussionItem {
  number: number;
  question_id: number;
  question_text: string;
  question_type: 'pg' | 'pgk_multi' | 'pgk_kategori' | 'menjodohkan';
  competency: string;
  material_name: string;
  student_answer: unknown;
  correct_answer: unknown;
  is_correct: number;
  explanation: string;
  stimulus_title?: string;
  stimulus_content?: string;
  stimulus_table?: StimulusTable | null;
  stimulus_image_url?: string | null;
  options: Array<{
    option_key: string;
    option_text: string;
    category_label: string;
    is_correct: number;
    correct_category: string | null;
  }>;
}

interface ResultResponse {
  result: {
    id: number;
    package_title: string;
    subject_name: string;
    mode: string;
    student_name: string;
    nisn: string;
    class_name: string;
    submitted_at: string;
    created_at: string;
    duration_seconds: number;
    raw_score: number;
    max_raw_score: number;
    correct_count: number;
    wrong_count: number;
    blank_count: number;
    percentage: number;
    final_score: number;
    min_score: number;
    passed: number;
    competency_breakdown: Array<{
      materialId: number;
      materialName: string;
      subjectName: string;
      masteryPercent: number;
      correctCount: number;
      totalQuestions: number;
    }>;
  };
  canShowDiscussion: boolean;
  discussions: DiscussionItem[];
}

function formatAnswerLabel(type: string, val: unknown): string {
  if (val === null || val === undefined || val === '') return 'Tidak dijawab';
  if (type === 'pg') return String(val);
  if (type === 'pgk_multi' && Array.isArray(val)) {
    return val.length > 0 ? val.join(', ') : 'Tidak dijawab';
  }
  if ((type === 'pgk_kategori' || type === 'menjodohkan') && typeof val === 'object' && !Array.isArray(val)) {
    const entries = Object.entries(val as Record<string, string>).filter(([, v]) => v && String(v).trim() !== '');
    return entries.length > 0
      ? entries.map(([k, v]) => `${k} → ${v}`).join(' · ')
      : 'Tidak dijawab';
  }
  return String(val);
}

export const ResultView: React.FC<ResultViewProps> = ({
  resultId,
  onBack,
  onRetryWrong,
}) => {
  const [data, setData] = useState<ResultResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    apiFetch<ResultResponse>(`/api/results/${resultId}`)
      .then((res) => setData(res))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Gagal memuat hasil.'))
      .finally(() => setLoading(false));
  }, [resultId]);

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
          Memuat hasil dan pembahasan...
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        <div className="rounded-2xl border border-red-200 bg-white p-8 text-center dark:border-red-900 dark:bg-slate-900">
          <p className="font-semibold text-red-700 dark:text-red-400">{error || 'Hasil tidak tersedia.'}</p>
          <button
            type="button"
            onClick={onBack}
            className="mt-4 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white"
          >
            Kembali
          </button>
        </div>
      </div>
    );
  }

  const { result, canShowDiscussion, discussions } = data;
  const totalQuestions = result.correct_count + result.wrong_count + result.blank_count;
  const mins = Math.floor((result.duration_seconds || 0) / 60);
  const secs = (result.duration_seconds || 0) % 60;

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="no-print mb-6 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Kembali</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {result.wrong_count > 0 && onRetryWrong && (
            <button
              type="button"
              onClick={onRetryWrong}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-400"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Latih Ulang Soal Salah</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Printer className="h-4 w-4" />
            <span>Cetak Hasil</span>
          </button>
        </div>
      </div>

      {/* Summary Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-6 border-b border-slate-200 pb-6 sm:flex-row sm:items-center dark:border-slate-800">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {result.subject_name} · Mode {result.mode.toUpperCase()} · {result.class_name}
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white">
              {result.package_title}
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              Siswa: <strong>{result.student_name}</strong> · Dikerjakan pada{' '}
              {new Date(result.created_at).toLocaleString('id-ID')}
            </p>
          </div>

          <div className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-slate-50 px-6 py-4 dark:border-slate-800 dark:bg-slate-950">
            <div className="text-center">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Nilai Latihan/Evaluasi</p>
              <p
                className={`font-mono-num text-4xl font-bold ${
                  result.passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-blue-600 dark:text-blue-400'
                }`}
              >
                {result.final_score}
              </p>
            </div>
            <div className="h-10 w-px bg-slate-200 dark:bg-slate-800" />
            <div className="text-xs text-slate-600 dark:text-slate-300">
              <p className="font-semibold">
                {result.passed ? 'Mencapai Target' : 'Perlu Latihan Lanjutan'}
              </p>
              <p className="mt-0.5 tabular-nums">Target: {result.min_score} · {result.percentage}%</p>
            </div>
          </div>
        </div>

        <p className="mt-4 rounded-xl bg-blue-50 px-4 py-2.5 text-xs text-blue-900 dark:bg-blue-950/50 dark:text-blue-200">
          Catatan: Nilai di atas adalah hasil evaluasi latihan/simulasi belajar di aplikasi sekolah, bukan nilai resmi TKA nasional.
        </p>

        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-5">
          <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">Jumlah Soal</p>
            <p className="mt-1 font-mono-num text-xl font-bold text-slate-900 dark:text-white">{totalQuestions}</p>
          </div>
          <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">Jawaban Benar</p>
            <p className="mt-1 font-mono-num text-xl font-bold text-emerald-600 dark:text-emerald-400">
              {result.correct_count}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">Jawaban Salah</p>
            <p className="mt-1 font-mono-num text-xl font-bold text-red-600 dark:text-red-400">
              {result.wrong_count}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">Kosong</p>
            <p className="mt-1 font-mono-num text-xl font-bold text-slate-700 dark:text-slate-300">
              {result.blank_count}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">Durasi</p>
            <p className="mt-1 font-mono-num text-xl font-bold text-slate-900 dark:text-white">
              {mins}m {secs}d
            </p>
          </div>
        </div>

        {/* Competency Breakdown */}
        {result.competency_breakdown && result.competency_breakdown.length > 0 && (
          <div className="mt-6 border-t border-slate-200 pt-5 dark:border-slate-800">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Capaian per Materi
            </h2>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {result.competency_breakdown.map((cb) => (
                <div
                  key={cb.materialId}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950"
                >
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-semibold text-slate-900 dark:text-white">{cb.materialName}</span>
                    <span className="font-mono-num font-bold text-blue-700 dark:text-blue-400">
                      {cb.masteryPercent}%
                    </span>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full ${
                        cb.masteryPercent >= 75 ? 'bg-emerald-600' : 'bg-amber-500'
                      }`}
                      style={{ width: `${Math.min(100, cb.masteryPercent)}%` }}
                    />
                  </div>
                  <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                    {cb.subjectName} · {cb.correctCount} dari {cb.totalQuestions} soal tepat
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Discussions */}
      <div className="mt-6 space-y-4">
        <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
          Pembahasan Soal
        </h2>

        {!canShowDiscussion ? (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-100">
            Pembahasan untuk paket ujian ini akan dibuka otomatis setelah jadwal ujian berakhir sesuai pengaturan guru.
          </div>
        ) : (
          discussions.map((d) => {
            const ok = d.is_correct === 1;
            return (
              <div
                key={d.question_id}
                className="print-break-inside-avoid rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
                  <div className="text-sm">
                    <span className="font-display font-bold text-slate-900 dark:text-white">
                      Soal Nomor {d.number}
                    </span>
                    <span className="mx-2 text-slate-300 dark:text-slate-700">·</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">{d.material_name}</span>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                      ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
                    }`}
                  >
                    {ok ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
                    <span>{ok ? 'Jawaban Benar' : 'Perlu Diperbaiki'}</span>
                  </span>
                </div>

                {d.stimulus_content && (
                  <div className="mb-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-700 whitespace-pre-line dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                    {d.stimulus_title && <p className="mb-1 font-semibold">{d.stimulus_title}</p>}
                    {d.stimulus_content}
                  </div>
                )}

                <p className="text-sm font-medium leading-relaxed text-slate-900 whitespace-pre-line sm:text-base dark:text-white">
                  {d.question_text}
                </p>

                <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-950">
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Jawaban Kamu</p>
                    <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                      {formatAnswerLabel(d.question_type, d.student_answer)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Kunci Jawaban</p>
                    <p className="mt-0.5 font-semibold text-emerald-700 dark:text-emerald-400">
                      {formatAnswerLabel(d.question_type, d.correct_answer)}
                    </p>
                  </div>
                </div>

                <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50/70 p-4 text-sm text-slate-800 dark:border-blue-900 dark:bg-blue-950/40 dark:text-slate-200">
                  <p className="font-semibold text-blue-900 dark:text-blue-300">Pembahasan:</p>
                  <p className="mt-1 leading-relaxed whitespace-pre-line">{d.explanation}</p>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
