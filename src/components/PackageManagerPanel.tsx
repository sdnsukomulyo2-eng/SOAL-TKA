import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Plus,
  Printer,
  QrCode,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type {
  ClassItem,
  ExamPackage,
  MaterialItem,
  QuestionItem,
  SubjectItem,
  UserProfile,
} from '../types.ts';

interface PackageManagerPanelProps {
  user: UserProfile;
  subjects: SubjectItem[];
  materials: MaterialItem[];
  classes: ClassItem[];
}

export const PackageManagerPanel: React.FC<PackageManagerPanelProps> = ({
  user,
  subjects,
  materials,
  classes,
}) => {
  const [packages, setPackages] = useState<ExamPackage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  // Create Wizard Modal
  const [showCreate, setShowCreate] = useState(false);
  const [creationMode, setCreationMode] = useState<'manual' | 'bank' | 'random' | 'kisi_kisi' | 'remedial'>('random');
  const [title, setTitle] = useState('');
  const [subjectId, setSubjectId] = useState<string>(String(subjects[0]?.id || ''));
  const [classId, setClassId] = useState<string>(String(classes[0]?.id || ''));
  const [mode, setMode] = useState<'latihan' | 'simulasi' | 'ulangan'>('latihan');
  const [description, setDescription] = useState('');
  const [questionCount, setQuestionCount] = useState(10);
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [maxAttempts, setMaxAttempts] = useState(3);
  const [minScore, setMinScore] = useState(75);
  const [accessCode, setAccessCode] = useState('');
  const [shuffleQuestions, setShuffleQuestions] = useState(false);
  const [shuffleOptions, setShuffleOptions] = useState(false);
  const [showDiscussion, setShowDiscussion] = useState<'immediate' | 'after_exam' | 'after_end'>('after_exam');
  const [startAt, setStartAt] = useState('');
  const [endAt, setEndAt] = useState('');

  // Bank selection & Kisi-kisi
  const [bankQuestions, setBankQuestions] = useState<QuestionItem[]>([]);
  const [selectedQIds, setSelectedQIds] = useState<number[]>([]);
  const [blueprint, setBlueprint] = useState<Record<number, number>>({});

  // QR & Monitor Modals
  const [qrModal, setQrModal] = useState<{
    title: string;
    accessCode: string;
    qrDataUrl: string;
    joinUrl: string;
  } | null>(null);
  const [monitorModal, setMonitorModal] = useState<{
    pkg: ExamPackage;
    sessions: Array<{
      id: number;
      status: string;
      student_name: string;
      student_number: string;
      answered_count: number;
      final_score: number | null;
      started_at: string;
      submitted_at: string | null;
    }>;
  } | null>(null);

  const loadPackages = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ packages: ExamPackage[] }>('/api/packages');
      setPackages(res.packages || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal memuat paket ujian.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPackages();
  }, [loadPackages]);

  const openCreateWizard = async () => {
    setError('');
    setTitle('');
    setDescription('');
    setAccessCode('');
    setSelectedQIds([]);
    setBlueprint({});
    setShowCreate(true);
    try {
      const res = await apiFetch<{ questions: QuestionItem[] }>('/api/questions?status=aktif');
      setBankQuestions(res.questions || []);
    } catch {
      // ignore
    }
  };

  const handleCreatePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const bpArray = Object.entries(blueprint)
        .filter(([, cnt]) => cnt > 0)
        .map(([matId, count]) => ({ materialId: Number(matId), count }));

      const res = await apiFetch<{ id: number; accessCode: string; questionCount: number }>('/api/packages', {
        method: 'POST',
        body: JSON.stringify({
          title,
          subject_id: subjectId === 'all' || !subjectId ? null : Number(subjectId),
          class_id: classId === 'all' || !classId ? null : Number(classId),
          description,
          mode,
          creationMode,
          question_count: questionCount,
          duration_minutes: mode === 'latihan' ? 0 : durationMinutes,
          max_attempts: maxAttempts,
          min_score: minScore,
          access_code: accessCode,
          shuffle_questions: shuffleQuestions,
          shuffle_options: shuffleOptions,
          show_discussion: showDiscussion,
          start_at: startAt || null,
          end_at: endAt || null,
          questionIds: selectedQIds,
          blueprint: bpArray,
          status: 'aktif',
        }),
      });
      setShowCreate(false);
      setInfoMsg(`Paket ujian berhasil dibuat dengan kode akses ${res.accessCode} (${res.questionCount} soal).`);
      loadPackages();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal membuat paket ujian.');
    }
  };

  const handleShowQr = async (pkgId: number) => {
    try {
      const res = await apiFetch<{
        title: string;
        accessCode: string;
        qrDataUrl: string;
        joinUrl: string;
      }>(`/api/packages/${pkgId}/qr`);
      setQrModal(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal membuat QR Code.');
    }
  };

  const handleShowMonitor = async (pkg: ExamPackage) => {
    try {
      const res = await apiFetch<{
        sessions: Array<{
          id: number;
          status: string;
          student_name: string;
          student_number: string;
          answered_count: number;
          final_score: number | null;
          started_at: string;
          submitted_at: string | null;
        }>;
      }>(`/api/packages/${pkg.id}/monitor`);
      setMonitorModal({ pkg, sessions: res.sessions || [] });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal memuat status pengerjaan.');
    }
  };

  const handleDeletePackage = async (pkgId: number) => {
    setError('');
    try {
      await apiFetch(`/api/packages/${pkgId}`, { method: 'DELETE' });
      setInfoMsg('Paket ujian dihapus.');
      loadPackages();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus paket.');
    }
  };

  const toggleStatus = async (pkg: ExamPackage) => {
    const nextStatus = pkg.status === 'aktif' ? 'selesai' : 'aktif';
    try {
      await apiFetch(`/api/packages/${pkg.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: nextStatus, start_at: pkg.start_at, end_at: pkg.end_at }),
      });
      loadPackages();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah status paket.');
    }
  };

  return (
    <div className="space-y-5">
      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/60 dark:text-red-200">
          {error}
        </div>
      )}
      {infoMsg && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200">
          <span>{infoMsg}</span>
          <button type="button" onClick={() => setInfoMsg('')} className="text-xs font-bold underline">
            Tutup
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Manajemen Paket Ujian &amp; Latihan
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Buat paket manual, pilih dari bank soal, acak otomatis, berdasarkan kisi-kisi, atau remedial materi lemah.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateWizard}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" />
          <span>Buat Paket Ujian</span>
        </button>
      </div>

      {/* Packages Table / Grid */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm dark:border-slate-800 dark:bg-slate-900">
          Memuat daftar paket ujian...
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {packages.map((pkg) => {
            const lockedByAdmin = user.role === 'guru' && pkg.created_by_role === 'admin';
            return (
              <div
                key={pkg.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>
                      {pkg.subject_name} · {pkg.mode.toUpperCase()} · Kode:{' '}
                      <strong className="font-mono-num text-blue-700 dark:text-blue-400">{pkg.access_code}</strong>
                    </span>
                    <span
                      className={`font-semibold ${
                        pkg.status === 'aktif' ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500'
                      }`}
                    >
                      {pkg.status.toUpperCase()}
                    </span>
                  </div>
                  <h3 className="mt-1.5 font-display text-base font-bold text-slate-900 dark:text-white">
                    {pkg.title}
                  </h3>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{pkg.description}</p>
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    {pkg.actual_question_count ?? pkg.question_count} soal ·{' '}
                    {pkg.duration_minutes > 0 ? `${pkg.duration_minutes} menit` : 'Tanpa batas waktu'} ·{' '}
                    {pkg.completed_count ?? 0} pengerjaan selesai · Pembuat: {pkg.creator_name || pkg.created_by_role}
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleShowQr(pkg.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      <span>Kode &amp; QR</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleShowMonitor(pkg)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <Activity className="h-3.5 w-3.5" />
                      <span>Pantau</span>
                    </button>
                  </div>

                  {!lockedByAdmin ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleStatus(pkg)}
                        className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300"
                      >
                        {pkg.status === 'aktif' ? 'Tutup Ujian' : 'Aktifkan'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePackage(pkg.id)}
                        className="rounded-lg border border-red-200 p-1.5 text-red-600 hover:bg-red-50 dark:border-red-900 dark:text-red-400"
                        title="Hapus Paket"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <span className="text-[11px] text-slate-400">Dikelola Admin Sekolah</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Package Wizard Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <form
            onSubmit={handleCreatePackage}
            className="max-h-[92vh] w-full max-w-3xl space-y-4 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h3 className="font-display text-lg font-bold">Buat Paket Ujian Baru</h3>
              <button type="button" onClick={() => setShowCreate(false)}>
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* 5 Package Creation Modes */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold">Metode Penyusunan Soal (5 Pilihan)</label>
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 sm:grid-cols-5 dark:bg-slate-800">
                {[
                  { id: 'manual', label: 'Manual' },
                  { id: 'bank', label: 'Pilih Bank Soal' },
                  { id: 'random', label: 'Acak Otomatis' },
                  { id: 'kisi_kisi', label: 'Kisi-Kisi' },
                  { id: 'remedial', label: 'Remedial Siswa' },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setCreationMode(m.id as typeof creationMode)}
                    className={`rounded-lg px-2 py-2 text-xs font-semibold transition ${
                      creationMode === m.id
                        ? 'bg-white text-blue-700 shadow-sm dark:bg-slate-900 dark:text-blue-400'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold">Nama Paket Ujian</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Latihan Pecahan Kelas 6A"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Mode Ujian</label>
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as 'latihan' | 'simulasi' | 'ulangan')}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="latihan">Mode Latihan (Pembahasan langsung)</option>
                  <option value="simulasi">Mode Simulasi TKA (Berbatas waktu)</option>
                  <option value="ulangan">Mode Ulangan Guru (Terjadwal)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold">Mata Pelajaran</label>
                <select
                  value={subjectId}
                  onChange={(e) => setSubjectId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="all">Terpadu (BIN &amp; MAT)</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Kelas Peserta</label>
                <select
                  value={classId}
                  onChange={(e) => setClassId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="all">Semua Kelas 6</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Kode Akses (Opsional)</label>
                <input
                  type="text"
                  value={accessCode}
                  onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
                  placeholder="Otomatis jika kosong"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono-num text-sm uppercase dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-semibold">Durasi (Menit, 0=Bebas)</label>
                <input
                  type="number"
                  min={0}
                  value={mode === 'latihan' ? 0 : durationMinutes}
                  disabled={mode === 'latihan'}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Batas Percobaan</label>
                <input
                  type="number"
                  min={1}
                  value={maxAttempts}
                  onChange={(e) => setMaxAttempts(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Target Nilai Minimum</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={minScore}
                  onChange={(e) => setMinScore(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Tampil Pembahasan</label>
                <select
                  value={showDiscussion}
                  onChange={(e) => setShowDiscussion(e.target.value as 'immediate' | 'after_exam' | 'after_end')}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="immediate">Langsung saat latihan</option>
                  <option value="after_exam">Setelah selesai ujian</option>
                  <option value="after_end">Setelah jadwal berakhir</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold">Jadwal Mulai (Opsional)</label>
                <input
                  type="datetime-local"
                  value={startAt}
                  onChange={(e) => setStartAt(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Jadwal Berakhir (Opsional)</label>
                <input
                  type="datetime-local"
                  value={endAt}
                  onChange={(e) => setEndAt(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-5 text-xs font-medium">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={shuffleQuestions}
                  onChange={(e) => setShuffleQuestions(e.target.checked)}
                />
                <span>Acak urutan soal</span>
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={shuffleOptions}
                  onChange={(e) => setShuffleOptions(e.target.checked)}
                />
                <span>Acak pilihan jawaban</span>
              </label>
            </div>

            {/* Dynamic Step based on creationMode */}
            {(creationMode === 'random' || creationMode === 'remedial') && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                <label className="mb-1 block text-xs font-semibold">
                  Jumlah Soal ({creationMode === 'remedial' ? 'Dipilih otomatis dari materi terlemah siswa' : 'Acak dari Bank Soal aktif'})
                </label>
                <input
                  type="number"
                  min={1}
                  max={40}
                  value={questionCount}
                  onChange={(e) => setQuestionCount(Number(e.target.value))}
                  className="w-32 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
            )}

            {(creationMode === 'manual' || creationMode === 'bank') && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                <p className="mb-2 text-xs font-bold">
                  Pilih Soal dari Bank Soal ({selectedQIds.length} soal dipilih):
                </p>
                <div className="max-h-48 space-y-1.5 overflow-y-auto">
                  {bankQuestions
                    .filter((q) => subjectId === 'all' || !subjectId || q.subject_id === Number(subjectId))
                    .map((q) => {
                      const checked = selectedQIds.includes(q.id);
                      return (
                        <label
                          key={q.id}
                          className="flex cursor-pointer items-start gap-2 rounded-lg border border-slate-200 bg-white p-2 text-xs dark:border-slate-800 dark:bg-slate-900"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedQIds((prev) =>
                                checked ? prev.filter((id) => id !== q.id) : [...prev, q.id]
                              )
                            }
                          />
                          <span>
                            <strong>{q.code}</strong> ({q.material_name}) — {q.question_text.slice(0, 90)}...
                          </span>
                        </label>
                      );
                    })}
                </div>
              </div>
            )}

            {creationMode === 'kisi_kisi' && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                <p className="mb-2 text-xs font-bold">Atur Distribusi Jumlah Soal per Materi (Kisi-Kisi):</p>
                <div className="max-h-48 space-y-2 overflow-y-auto">
                  {materials
                    .filter((m) => subjectId === 'all' || !subjectId || m.subject_id === Number(subjectId))
                    .map((m) => (
                      <div key={m.id} className="flex items-center justify-between gap-3 text-xs">
                        <span>
                          {m.name} ({m.subject_name})
                        </span>
                        <input
                          type="number"
                          min={0}
                          max={20}
                          value={blueprint[m.id] || 0}
                          onChange={(e) =>
                            setBlueprint((prev) => ({ ...prev, [m.id]: Number(e.target.value) }))
                          }
                          className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center dark:border-slate-700 dark:bg-slate-900"
                        />
                      </div>
                    ))}
                </div>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold">Deskripsi Paket</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Keterangan singkat untuk siswa..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold"
              >
                Batal
              </button>
              <button type="submit" className="rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white">
                Simpan &amp; Terbitkan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* QR Code Modal */}
      {qrModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-center dark:border-slate-800 dark:bg-slate-900">
            <div className="no-print mb-2 flex items-center justify-between">
              <h3 className="font-display text-base font-bold">Akses QR Latihan TKA</h3>
              <button type="button" onClick={() => setQrModal(null)}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">{qrModal.title}</p>
            <div className="my-4 flex justify-center">
              <img
                src={qrModal.qrDataUrl}
                alt={`QR Code ${qrModal.accessCode}`}
                className="rounded-xl border border-slate-200 bg-white p-2"
              />
            </div>
            <p className="font-mono-num text-2xl font-bold tracking-wider text-blue-700 dark:text-blue-400">
              {qrModal.accessCode}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Pindai QR atau masukkan kode di dashboard siswa. Tidak memuat data pribadi siswa.
            </p>
            <button
              type="button"
              onClick={() => window.print()}
              className="no-print mt-4 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white"
            >
              <Printer className="h-4 w-4" />
              Cetak Kode QR
            </button>
          </div>
        </div>
      )}

      {/* Live Monitor Modal */}
      {monitorModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div>
                <h3 className="font-display text-lg font-bold">Pantau Pengerjaan Siswa</h3>
                <p className="text-xs text-slate-500">{monitorModal.pkg.title}</p>
              </div>
              <button type="button" onClick={() => setMonitorModal(null)}>
                <X className="h-5 w-5" />
              </button>
            </div>

            {monitorModal.sessions.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">Belum ada siswa yang memulai paket ini.</p>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800">
                  <tr>
                    <th className="py-2">Siswa</th>
                    <th className="py-2">Status</th>
                    <th className="py-2 text-right">Terjawab</th>
                    <th className="py-2 text-right">Nilai</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {monitorModal.sessions.map((s) => (
                    <tr key={s.id}>
                      <td className="py-2.5 font-medium">{s.student_name}</td>
                      <td className="py-2.5 text-xs">
                        {s.status === 'ongoing' ? 'Sedang Mengerjakan' : 'Selesai'}
                      </td>
                      <td className="py-2.5 text-right font-mono-num">{s.answered_count}</td>
                      <td className="py-2.5 text-right font-mono-num font-bold">
                        {s.final_score !== null ? s.final_score : '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
