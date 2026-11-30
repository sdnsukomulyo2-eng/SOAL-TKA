import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, TrendingUp } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';

interface ParentDashboardProps {
  onViewResult: (resultId: number) => void;
}

interface ParentPayload {
  child: {
    id: number;
    full_name: string;
    nisn: string;
    class_name: string;
    school_name: string;
    stars: number;
  };
  history: Array<{
    id: number;
    package_title: string;
    subject_name: string;
    final_score: number;
    created_at: string;
  }>;
  competency: {
    materials: Array<{
      materialId: number;
      materialName: string;
      subjectName: string;
      masteryPercent: number;
    }>;
    recommendations: string[];
  };
  badges: Array<{ id: number; title: string; description: string }>;
}

export const ParentDashboard: React.FC<ParentDashboardProps> = ({ onViewResult }) => {
  const [data, setData] = useState<ParentPayload | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch<ParentPayload>('/api/parent/dashboard')
      .then((res) => setData(res))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Gagal memuat data anak.'));
  }, []);

  if (error) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8">
        <div className="rounded-2xl border border-red-200 bg-white p-6 text-red-700">{error}</div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
          Memuat laporan perkembangan belajar anak...
        </div>
      </div>
    );
  }

  const avg =
    data.history.length > 0
      ? Math.round(data.history.reduce((s, h) => s + h.final_score, 0) / data.history.length)
      : 0;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <p className="text-xs text-slate-500">
          {data.child.school_name} · {data.child.class_name} · NISN {data.child.nisn}
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold">
          Laporan Perkembangan Belajar: {data.child.full_name}
        </h1>
        <div className="mt-4 grid grid-cols-3 gap-4 border-t border-slate-200 pt-4 dark:border-slate-800">
          <div>
            <p className="text-xs text-slate-500">Total Latihan Selesai</p>
            <p className="font-mono-num text-2xl font-bold">{data.history.length}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Rata-rata Nilai Latihan</p>
            <p className="font-mono-num text-2xl font-bold text-blue-600">{avg}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Bintang Latihan</p>
            <p className="font-mono-num text-2xl font-bold text-amber-600">{data.child.stars}</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold">
            <TrendingUp className="h-5 w-5 text-blue-600" />
            <span>Penguasaan Kompetensi</span>
          </h2>
          <div className="mt-4 space-y-3">
            {data.competency.materials.map((m) => (
              <div key={m.materialId}>
                <div className="flex justify-between text-xs">
                  <span className="font-medium">
                    {m.materialName} ({m.subjectName})
                  </span>
                  <span className="font-mono-num font-bold">{m.masteryPercent}%</span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full ${m.masteryPercent >= 75 ? 'bg-emerald-600' : 'bg-amber-500'}`}
                    style={{ width: `${m.masteryPercent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4 rounded-xl bg-blue-50 p-3.5 text-xs text-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
            <p className="font-bold">Saran Pendampingan Belajar:</p>
            <ul className="mt-1 space-y-1">
              {data.competency.recommendations.map((rec, i) => (
                <li key={i} className="flex items-start gap-1.5">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
                  <span>{rec}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold">
            <Award className="h-5 w-5 text-amber-500" />
            <span>Riwayat Evaluasi Terbaru</span>
          </h2>
          <div className="mt-4 space-y-2.5">
            {data.history.map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => onViewResult(h.id)}
                className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-left hover:border-blue-400 dark:border-slate-800 dark:bg-slate-950"
              >
                <div>
                  <p className="text-sm font-semibold">{h.package_title}</p>
                  <p className="text-xs text-slate-500">
                    {h.subject_name} · {new Date(h.created_at).toLocaleDateString('id-ID')}
                  </p>
                </div>
                <span className="font-mono-num text-base font-bold text-blue-600">{h.final_score}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
