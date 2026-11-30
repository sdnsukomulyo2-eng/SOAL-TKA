import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  BarChart3,
  BookOpen,
  Download,
  FolderKanban,
  Printer,
  Search,
} from 'lucide-react';
import { apiFetch, downloadWithAuth } from '../lib/api.ts';
import type {
  ClassItem,
  ExamPackage,
  MaterialItem,
  SubjectItem,
  UserProfile,
} from '../types.ts';
import { PackageManagerPanel } from './PackageManagerPanel.tsx';
import { QuestionBankPanel } from './QuestionBankPanel.tsx';

interface TeacherDashboardProps {
  user: UserProfile;
  initialTab?: 'overview' | 'bank' | 'packages';
}

interface TeacherStatsPayload {
  kpis: {
    totalStudents: number;
    totalPackages: number;
    activeExams: number;
    classAverage: number;
    highestScore: number;
    lowestScore: number;
    passRate: number;
  };
  gradebook: Array<{
    no: number;
    student_id: number;
    nisn: string;
    student_number: string;
    full_name: string;
    class_name: string;
    bahasa_indonesia: number | null;
    matematika: number | null;
    average: number | null;
    attempts: number;
  }>;
  materialAnalysis: Array<{
    materialId: number;
    materialName: string;
    subjectName: string;
    masteryPercent: number;
  }>;
  classTrend: Array<{
    date: string;
    average: number;
    count: number;
  }>;
}

export const TeacherDashboard: React.FC<TeacherDashboardProps> = ({
  user,
  initialTab = 'overview',
}) => {
  const [tab, setTab] = useState<'overview' | 'bank' | 'packages'>(initialTab);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [packages, setPackages] = useState<ExamPackage[]>([]);
  const [stats, setStats] = useState<TeacherStatsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  // Filters
  const [classId, setClassId] = useState('all');
  const [packageId, setPackageId] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');
  const [sortAsc, setSortAsc] = useState(false);

  const loadMeta = useCallback(async () => {
    const [metaRes, clsRes, pkgRes] = await Promise.all([
      apiFetch<{ subjects: SubjectItem[]; materials: MaterialItem[] }>('/api/meta/subjects'),
      apiFetch<{ classes: ClassItem[] }>('/api/meta/classes'),
      apiFetch<{ packages: ExamPackage[] }>('/api/packages'),
    ]);
    setSubjects(metaRes.subjects || []);
    setMaterials(metaRes.materials || []);
    setClasses(clsRes.classes || []);
    setPackages(pkgRes.packages || []);
  }, []);

  const loadStats = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ classId, packageId, dateFrom, dateTo });
      const res = await apiFetch<TeacherStatsPayload>(`/api/teacher/dashboard?${params.toString()}`);
      setStats(res);
    } finally {
      setLoading(false);
    }
  }, [classId, packageId, dateFrom, dateTo]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const filteredGradebook = useMemo(() => {
    if (!stats) return [];
    const list = stats.gradebook.filter((row) =>
      row.full_name.toLowerCase().includes(search.toLowerCase()) ||
      row.nisn.includes(search)
    );
    return [...list].sort((a, b) => {
      const va = a.average ?? -1;
      const vb = b.average ?? -1;
      return sortAsc ? va - vb : vb - va;
    });
  }, [stats, search, sortAsc]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Sidebar Navigation */}
        <aside className="no-print lg:col-span-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 border-b border-slate-200 pb-3 dark:border-slate-800">
              <p className="text-xs text-slate-500 dark:text-slate-400">Ruang Kerja Guru</p>
              <p className="font-display text-base font-bold text-slate-900 dark:text-white">
                {user.full_name}
              </p>
            </div>

            <nav className="space-y-1">
              <button
                type="button"
                onClick={() => setTab('overview')}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
                  tab === 'overview'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <BarChart3 className="h-4 w-4" />
                <span>Ringkasan &amp; Rekap Nilai</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('bank')}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
                  tab === 'bank'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <BookOpen className="h-4 w-4" />
                <span>Bank Soal &amp; AI</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('packages')}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
                  tab === 'packages'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <FolderKanban className="h-4 w-4" />
                <span>Paket Ujian &amp; QR</span>
              </button>
            </nav>
          </div>
        </aside>

        {/* Main Content Viewport */}
        <main className="lg:col-span-9">
          {tab === 'bank' && (
            <QuestionBankPanel user={user} subjects={subjects} materials={materials} />
          )}

          {tab === 'packages' && (
            <PackageManagerPanel
              user={user}
              subjects={subjects}
              materials={materials}
              classes={classes}
            />
          )}

          {tab === 'overview' && (
            <div className="space-y-6">
              {/* KPI Strip */}
              {stats && (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                    <p className="text-xs text-slate-500">Jumlah Siswa</p>
                    <p className="mt-1 font-mono-num text-2xl font-bold">{stats.kpis.totalStudents}</p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                    <p className="text-xs text-slate-500">Paket Ujian</p>
                    <p className="mt-1 font-mono-num text-2xl font-bold">{stats.kpis.totalPackages}</p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                    <p className="text-xs text-slate-500">Ujian Aktif</p>
                    <p className="mt-1 font-mono-num text-2xl font-bold text-blue-600 dark:text-blue-400">
                      {stats.kpis.activeExams}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                    <p className="text-xs text-slate-500">Rata-rata Kelas</p>
                    <p className="mt-1 font-mono-num text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                      {stats.kpis.classAverage}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                    <p className="text-xs text-slate-500">Tertinggi / Terendah</p>
                    <p className="mt-1 font-mono-num text-xl font-bold">
                      {stats.kpis.highestScore} / {stats.kpis.lowestScore}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                    <p className="text-xs text-slate-500">Ketuntasan</p>
                    <p className="mt-1 font-mono-num text-2xl font-bold text-blue-700 dark:text-blue-400">
                      {stats.kpis.passRate}%
                    </p>
                  </div>
                </div>
              )}

              {/* Competency Analysis & Class Trend */}
              {stats && (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
                    <h3 className="font-display text-base font-bold">Analisis Penguasaan Materi Kelas</h3>
                    <p className="mb-4 text-xs text-slate-500">
                      Materi teratas hingga materi yang perlu penguatan bersama siswa.
                    </p>
                    {stats.materialAnalysis.length === 0 ? (
                      <p className="text-sm text-slate-500">Belum ada data pengerjaan siswa.</p>
                    ) : (
                      <div className="space-y-3">
                        {stats.materialAnalysis.map((m) => (
                          <div key={m.materialId}>
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium text-slate-800 dark:text-slate-200">
                                {m.materialName} ({m.subjectName})
                              </span>
                              <span className="font-mono-num font-bold">{m.masteryPercent}%</span>
                            </div>
                            <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                              <div
                                className={`h-full rounded-full ${
                                  m.masteryPercent >= 75 ? 'bg-emerald-600' : 'bg-amber-500'
                                }`}
                                style={{ width: `${m.masteryPercent}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
                    <h3 className="font-display text-base font-bold">Perkembangan Rata-rata Kelas</h3>
                    <p className="mb-3 text-xs text-slate-500">Berdasarkan tanggal pengerjaan ujian.</p>
                    {stats.classTrend.length > 0 ? (
                      <div className="space-y-2.5">
                        {stats.classTrend.map((t) => (
                          <div
                            key={t.date}
                            className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950"
                          >
                            <span className="font-mono-num">{t.date}</span>
                            <span className="text-slate-500">{t.count} sesi</span>
                            <span className="font-mono-num font-bold text-blue-600 dark:text-blue-400">
                              Rata-rata {t.average}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-slate-500">Belum ada tren nilai.</p>
                    )}
                  </div>
                </div>
              )}

              {/* Gradebook Table */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-lg font-bold">Rekap Nilai Siswa</h3>
                    <p className="text-xs text-slate-500">
                      Filter berdasarkan kelas, paket ujian, tanggal, atau unduh laporan Excel &amp; PDF.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => downloadWithAuth('/api/teacher/gradebook/export', 'rekap_nilai_tka_smart_class_6.xlsx')}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <Download className="h-4 w-4" />
                      <span>Unduh Excel</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <Printer className="h-4 w-4" />
                      <span>Unduh PDF / Cetak</span>
                    </button>
                  </div>
                </div>

                {/* Filters Row */}
                <div className="no-print mb-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                  <div className="relative">
                    <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Cari nama siswa..."
                      className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                  <select
                    value={classId}
                    onChange={(e) => setClassId(e.target.value)}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="all">Semua Kelas</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={packageId}
                    onChange={(e) => setPackageId(e.target.value)}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="all">Semua Paket Ujian</option>
                    {packages.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                      <tr>
                        <th className="px-3 py-3">No</th>
                        <th className="px-3 py-3">Nama Siswa</th>
                        <th className="px-3 py-3 text-right">Bahasa Indonesia</th>
                        <th className="px-3 py-3 text-right">Matematika</th>
                        <th className="px-3 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => setSortAsc((s) => !s)}
                            className="inline-flex items-center gap-1 font-semibold hover:text-blue-600"
                          >
                            <span>Rata-rata</span>
                            <ArrowUpDown className="h-3.5 w-3.5" />
                          </button>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {loading ? (
                        <tr>
                          <td colSpan={5} className="px-3 py-6 text-center text-slate-500">
                            Memuat data nilai...
                          </td>
                        </tr>
                      ) : filteredGradebook.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-3 py-6 text-center text-slate-500">
                            Tidak ada data siswa yang cocok.
                          </td>
                        </tr>
                      ) : (
                        filteredGradebook.map((row, idx) => (
                          <tr key={row.student_id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                            <td className="px-3 py-3 font-mono-num text-slate-500">{idx + 1}</td>
                            <td className="px-3 py-3">
                              <p className="font-semibold text-slate-900 dark:text-white">{row.full_name}</p>
                              <p className="text-xs text-slate-500">
                                {row.class_name} · NISN {row.nisn}
                              </p>
                            </td>
                            <td className="px-3 py-3 text-right font-mono-num font-medium">
                              {row.bahasa_indonesia !== null ? row.bahasa_indonesia : '-'}
                            </td>
                            <td className="px-3 py-3 text-right font-mono-num font-medium">
                              {row.matematika !== null ? row.matematika : '-'}
                            </td>
                            <td className="px-3 py-3 text-right font-mono-num font-bold text-blue-700 dark:text-blue-400">
                              {row.average !== null ? row.average : '-'}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
