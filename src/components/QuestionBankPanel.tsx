import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  ImagePlus,
  Plus,
  Printer,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch, downloadWithAuth } from '../lib/api.ts';
import type { MaterialItem, QuestionItem, SubjectItem, UserProfile } from '../types.ts';

interface QuestionBankPanelProps {
  user: UserProfile;
  subjects: SubjectItem[];
  materials: MaterialItem[];
}

export const QuestionBankPanel: React.FC<QuestionBankPanelProps> = ({
  user,
  subjects,
  materials,
}) => {
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  // Filters
  const [subjectId, setSubjectId] = useState('all');
  const [materialId, setMaterialId] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [difficultyFilter, setDifficultyFilter] = useState('all');
  const [cognitiveFilter, setCognitiveFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');

  // Modals
  const [previewQ, setPreviewQ] = useState<QuestionItem | null>(null);
  const [editQModal, setEditQModal] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [showAiModal, setShowAiModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [printMode, setPrintMode] = useState(false);

  // Question Form State
  const [fSubjectId, setFSubjectId] = useState<number>(subjects[0]?.id || 1);
  const [fMaterialId, setFMaterialId] = useState<number>(materials[0]?.id || 1);
  const [fSubmaterial, setFSubmaterial] = useState('');
  const [fCompetency, setFCompetency] = useState('');
  const [fType, setFType] = useState<'pg' | 'pgk_multi' | 'pgk_kategori' | 'menjodohkan'>('pg');
  const [fDifficulty, setFDifficulty] = useState<'mudah' | 'sedang' | 'sulit'>('sedang');
  const [fCognitive, setFCognitive] = useState<'L1_pemahaman' | 'L2_penerapan' | 'L3_penalaran'>('L2_penerapan');
  const [fStatus, setFStatus] = useState<'draft' | 'aktif' | 'arsip'>('aktif');
  const [fQuestionText, setFQuestionText] = useState('');
  const [fExplanation, setFExplanation] = useState('');
  const [fStimTitle, setFStimTitle] = useState('');
  const [fStimContent, setFStimContent] = useState('');
  const [fStimImageUrl, setFStimImageUrl] = useState('');
  const [fOptions, setFOptions] = useState<
    Array<{ option_key: string; option_text: string; is_correct: boolean; correct_category: string }>
  >([
    { option_key: 'A', option_text: '', is_correct: true, correct_category: 'Benar' },
    { option_key: 'B', option_text: '', is_correct: false, correct_category: 'Salah' },
    { option_key: 'C', option_text: '', is_correct: false, correct_category: 'Benar' },
    { option_key: 'D', option_text: '', is_correct: false, correct_category: 'Salah' },
  ]);

  // AI Form State
  const [aiSubjectId, setAiSubjectId] = useState<number>(subjects[0]?.id || 1);
  const [aiMaterialId, setAiMaterialId] = useState<number>(materials[0]?.id || 1);
  const [aiSubmaterial, setAiSubmaterial] = useState('');
  const [aiCompetency, setAiCompetency] = useState('');
  const [aiCount, setAiCount] = useState(2);
  const [aiType, setAiType] = useState<'pg' | 'pgk_multi' | 'pgk_kategori' | 'menjodohkan'>('pg');
  const [aiDiff, setAiDiff] = useState<'mudah' | 'sedang' | 'sulit'>('sedang');
  const [aiCog, setAiCog] = useState<'L1_pemahaman' | 'L2_penerapan' | 'L3_penalaran'>('L2_penerapan');
  const [aiContext, setAiContext] = useState('');
  const [aiLoading, setAiLoading] = useState(false);

  // Import Form State
  const [importPreview, setImportPreview] = useState<{
    totalRows: number;
    validCount: number;
    errorCount: number;
    validRows: unknown[];
    errors: Array<{ row: number; reason: string }>;
  } | null>(null);
  const [importBusy, setImportBusy] = useState(false);

  const fetchQuestions = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        subjectId,
        materialId,
        type: typeFilter,
        difficulty: difficultyFilter,
        cognitive: cognitiveFilter,
        status: statusFilter,
        search,
      });
      const res = await apiFetch<{ questions: QuestionItem[] }>(`/api/questions?${params.toString()}`);
      setQuestions(res.questions || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal memuat bank soal.');
    } finally {
      setLoading(false);
    }
  }, [subjectId, materialId, typeFilter, difficultyFilter, cognitiveFilter, statusFilter, search]);

  useEffect(() => {
    fetchQuestions();
  }, [fetchQuestions]);

  useEffect(() => {
    if (subjects.length > 0 && !subjects.some((s) => s.id === fSubjectId)) {
      setFSubjectId(subjects[0].id);
      setAiSubjectId(subjects[0].id);
    }
  }, [subjects, fSubjectId]);

  const openCreateModal = () => {
    const firstSubj = subjects[0]?.id || 1;
    const firstMat = materials.find((m) => m.subject_id === firstSubj) || materials[0];
    setEditingId(null);
    setFSubjectId(firstSubj);
    setFMaterialId(firstMat?.id || 1);
    setFSubmaterial(firstMat?.submaterial || '');
    setFCompetency(firstMat?.competency || '');
    setFType('pg');
    setFDifficulty('sedang');
    setFCognitive('L2_penerapan');
    setFStatus('aktif');
    setFQuestionText('');
    setFExplanation('');
    setFStimTitle('');
    setFStimContent('');
    setFStimImageUrl('');
    setFOptions([
      { option_key: 'A', option_text: '', is_correct: true, correct_category: 'Benar' },
      { option_key: 'B', option_text: '', is_correct: false, correct_category: 'Salah' },
      { option_key: 'C', option_text: '', is_correct: false, correct_category: 'Benar' },
      { option_key: 'D', option_text: '', is_correct: false, correct_category: 'Salah' },
    ]);
    setEditQModal(true);
  };

  const openEditModal = (q: QuestionItem) => {
    setEditingId(q.id);
    setFSubjectId(q.subject_id);
    setFMaterialId(q.material_id);
    setFSubmaterial(q.submaterial || '');
    setFCompetency(q.competency || '');
    setFType(q.question_type);
    setFDifficulty(q.difficulty);
    setFCognitive(q.cognitive_level);
    setFStatus(q.status);
    setFQuestionText(q.question_text);
    setFExplanation(q.explanation);
    setFStimTitle(q.stimulus_title || '');
    setFStimContent(q.stimulus_content || '');
    setFStimImageUrl(q.stimulus_image_url || '');
    setFOptions(
      q.options.map((o) => ({
        option_key: o.option_key,
        option_text: o.option_text,
        is_correct: o.is_correct === 1 || o.is_correct === true,
        correct_category: o.correct_category ?? (q.question_type === 'pgk_kategori' ? 'Benar' : ''),
      }))
    );
    setEditQModal(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('image', file);
    try {
      const res = await apiFetch<{ imageUrl: string }>('/api/upload/stimulus-image', {
        method: 'POST',
        body: fd,
      });
      setFStimImageUrl(res.imageUrl);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal mengunggah gambar.');
    }
  };

  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      if (fType === 'menjodohkan' && fOptions.some((o) => !o.correct_category.trim())) {
        setError('Lengkapi pasangan jawaban kolom kanan untuk setiap baris menjodohkan.');
        return;
      }
      const payload = {
        subject_id: fSubjectId,
        material_id: fMaterialId,
        submaterial: fSubmaterial,
        competency: fCompetency,
        question_type: fType,
        difficulty: fDifficulty,
        cognitive_level: fCognitive,
        status: fStatus,
        question_text: fQuestionText,
        explanation: fExplanation,
        new_stimulus:
          fStimContent.trim() || fStimImageUrl
            ? {
                title: fStimTitle.trim() || 'Stimulus Soal',
                stimulus_type: fStimImageUrl ? 'image' : 'text',
                content: fStimContent.trim(),
                image_url: fStimImageUrl || null,
              }
            : null,
        options: fOptions.map((o) => ({
          option_key: o.option_key,
          option_text: o.option_text,
          category_label: fType === 'menjodohkan' ? 'Menjodohkan' : 'Benar|Salah',
          is_correct:
            fType === 'pgk_kategori'
              ? o.correct_category === 'Benar'
              : fType === 'menjodohkan'
                ? true
                : o.is_correct,
          correct_category:
            fType === 'pgk_kategori' || fType === 'menjodohkan' ? o.correct_category.trim() : undefined,
        })),
      };

      if (editingId) {
        await apiFetch(`/api/questions/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setInfoMsg('Soal berhasil diperbarui.');
      } else {
        await apiFetch('/api/questions', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setInfoMsg('Soal baru berhasil ditambahkan ke Bank Soal.');
      }
      setEditQModal(false);
      fetchQuestions();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan soal.');
    }
  };

  const handleApproveDraft = async (qId: number) => {
    await apiFetch(`/api/questions/${qId}/approve`, { method: 'POST' });
    setInfoMsg('Draf soal telah disetujui dan diaktifkan untuk digunakan di paket ujian.');
    fetchQuestions();
  };

  const handleDuplicate = async (qId: number) => {
    await apiFetch(`/api/questions/${qId}/duplicate`, { method: 'POST' });
    setInfoMsg('Soal berhasil diduplikasi sebagai draf.');
    fetchQuestions();
  };

  const handleDelete = async (qId: number) => {
    const res = await apiFetch<{ archived?: boolean; message?: string }>(`/api/questions/${qId}`, {
      method: 'DELETE',
    });
    setInfoMsg(res.message || 'Soal berhasil dihapus.');
    fetchQuestions();
  };

  const handleAiGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setAiLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ count: number }>('/api/ai/generate-questions', {
        method: 'POST',
        body: JSON.stringify({
          subjectId: aiSubjectId,
          materialId: aiMaterialId,
          submaterial: aiSubmaterial,
          competency: aiCompetency,
          count: aiCount,
          questionType: aiType,
          difficulty: aiDiff,
          cognitiveLevel: aiCog,
          contextHint: aiContext,
        }),
      });
      setShowAiModal(false);
      setStatusFilter('draft');
      setInfoMsg(
        `${res.count} soal AI berhasil dibuat berstatus DRAFT. Silakan tinjau kesesuaian soal & kunci sebelum menekan tombol Setujui/Aktifkan.`
      );
      fetchQuestions();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal membuat soal dengan AI.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleImportPreview = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportBusy(true);
    setError('');
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await apiFetch<typeof importPreview>('/api/questions/import/preview', {
        method: 'POST',
        body: fd,
      });
      setImportPreview(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal membaca file impor.');
    } finally {
      setImportBusy(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!importPreview || importPreview.validRows.length === 0) return;
    setImportBusy(true);
    try {
      const res = await apiFetch<{ inserted: number }>('/api/questions/import/confirm', {
        method: 'POST',
        body: JSON.stringify({ rows: importPreview.validRows }),
      });
      setShowImportModal(false);
      setImportPreview(null);
      setInfoMsg(`Berhasil mengimpor ${res.inserted} soal ke Bank Soal.`);
      fetchQuestions();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan soal impor.');
    } finally {
      setImportBusy(false);
    }
  };

  if (printMode) {
    return (
      <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="no-print flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <h2 className="font-display text-lg font-bold">Pratinjau Cetak Soal Bank TKA 6</h2>
            <p className="text-xs text-slate-500">Menampilkan {questions.length} soal sesuai filter aktif.</p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white"
            >
              <Printer className="h-4 w-4" />
              Cetak Sekarang
            </button>
            <button
              type="button"
              onClick={() => setPrintMode(false)}
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold"
            >
              Tutup
            </button>
          </div>
        </div>

        <div className="space-y-6">
          {questions.map((q, idx) => (
            <div key={q.id} className="print-break-inside-avoid border-b border-slate-200 pb-4">
              <p className="text-xs font-semibold text-slate-500">
                No. {idx + 1} · {q.subject_name} · {q.material_name}
              </p>
              {q.stimulus_content && (
                <div className="my-2 rounded-lg bg-slate-50 p-3 text-xs whitespace-pre-line">{q.stimulus_content}</div>
              )}
              <p className="mt-1 font-medium whitespace-pre-line">{q.question_text}</p>
              <ul className="mt-2 space-y-1 text-sm">
                {q.options.map((o) => (
                  <li key={o.option_key}>
                    <strong>{o.option_key}.</strong> {o.option_text}
                    {q.question_type === 'menjodohkan' && o.correct_category && (
                      <span className="text-slate-500"> → {o.correct_category}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    );
  }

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

      {/* Toolbar Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Bank Soal Kelas 6 SD/MI
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Total {questions.length} soal ditampilkan · Mendukung PG, PGK Multiple Selection, PGK Kategori, Menjodohkan, &amp; Stimulus.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>Tambah Soal</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAiModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 whitespace-nowrap"
          >
            <Sparkles className="h-4 w-4" />
            <span>AI Pembuat Soal</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setImportPreview(null);
              setShowImportModal(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap"
          >
            <Upload className="h-4 w-4" />
            <span>Impor Excel/CSV</span>
          </button>
          <button
            type="button"
            onClick={() => downloadWithAuth('/api/questions/export', 'bank_soal_tka_smart_class_6.xlsx')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            <span>Ekspor Excel</span>
          </button>
          <button
            type="button"
            onClick={() => setPrintMode(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap"
          >
            <Printer className="h-4 w-4" />
            <span>Cetak Soal</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-7 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative lg:col-span-2">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari pertanyaan, kode, kompetensi..."
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />
        </div>

        <select
          value={subjectId}
          onChange={(e) => {
            setSubjectId(e.target.value);
            setMaterialId('all');
          }}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="all">Semua Mapel</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>

        <select
          value={materialId}
          onChange={(e) => setMaterialId(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="all">Semua Materi</option>
          {materials
            .filter((m) => subjectId === 'all' || m.subject_id === Number(subjectId))
            .map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
        </select>

        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="all">Semua Bentuk</option>
          <option value="pg">Pilihan Ganda</option>
          <option value="pgk_multi">PGK Multiple</option>
          <option value="pgk_kategori">PGK Kategori</option>
          <option value="menjodohkan">Menjodohkan</option>
        </select>

        <select
          value={difficultyFilter}
          onChange={(e) => setDifficultyFilter(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="all">Semua Kesulitan</option>
          <option value="mudah">Mudah</option>
          <option value="sedang">Sedang</option>
          <option value="sulit">Sulit</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="all">Semua Status</option>
          <option value="aktif">Aktif</option>
          <option value="draft">Draft (Menunggu Review)</option>
          <option value="arsip">Arsip</option>
        </select>
      </div>

      {/* Questions List */}
      <div className="space-y-3">
        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm dark:border-slate-800 dark:bg-slate-900">
            Memuat daftar soal...
          </div>
        ) : questions.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
            Tidak ada soal yang sesuai filter saat ini.
          </div>
        ) : (
          questions.map((q) => (
            <div
              key={q.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono-num font-bold text-blue-700 dark:text-blue-400">{q.code}</span>
                    <span>·</span>
                    <span>{q.subject_name}</span>
                    <span>·</span>
                    <span>{q.material_name}</span>
                    <span>·</span>
                    <span>
                      {q.question_type === 'pg'
                        ? 'PG'
                        : q.question_type === 'pgk_multi'
                          ? 'PGK Multiple'
                          : q.question_type === 'pgk_kategori'
                            ? 'PGK Kategori'
                            : 'Menjodohkan'}
                    </span>
                    <span>·</span>
                    <span className="capitalize">{q.difficulty}</span>
                    <span>·</span>
                    <span
                      className={`font-semibold ${
                        q.status === 'aktif'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : q.status === 'draft'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-500'
                      }`}
                    >
                      Status: {q.status.toUpperCase()}
                    </span>
                    {q.is_ai_generated === 1 && (
                      <>
                        <span>·</span>
                        <span className="font-semibold text-amber-700 dark:text-amber-300">Dibuat AI</span>
                      </>
                    )}
                  </div>

                  <p className="mt-2 line-clamp-2 text-sm font-medium text-slate-900 dark:text-white">
                    {q.question_text}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Pembuat: {q.creator_name || 'Tim Guru'} · Kompetensi: {q.competency}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {q.status === 'draft' && (
                    <button
                      type="button"
                      onClick={() => handleApproveDraft(q.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                      title="Setujui & Aktifkan Soal"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Aktifkan</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setPreviewQ(q)}
                    className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    title="Pratinjau Soal"
                  >
                    <Eye className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(q)}
                    className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    title="Edit Soal"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDuplicate(q.id)}
                    className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    title="Duplikasi Soal"
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                  {user.role === 'admin' || q.creator_name === user.full_name ? (
                    <button
                      type="button"
                      onClick={() => handleDelete(q.id)}
                      className="rounded-lg border border-red-200 p-2 text-red-600 hover:bg-red-50 dark:border-red-900 dark:text-red-400"
                      title="Hapus/Arsipkan"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Preview Modal */}
      {previewQ && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Pratinjau Soal ({previewQ.code})
              </h3>
              <button
                type="button"
                onClick={() => setPreviewQ(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {previewQ.stimulus_image_url && (
              <img
                src={previewQ.stimulus_image_url}
                alt="Stimulus soal"
                referrerPolicy="no-referrer"
                className="mb-3 max-h-56 w-full rounded-xl border border-slate-200 object-contain"
              />
            )}
            {previewQ.stimulus_content && (
              <div className="mb-4 rounded-xl bg-slate-50 p-4 text-sm whitespace-pre-line dark:bg-slate-950">
                {previewQ.stimulus_content}
              </div>
            )}
            <p className="font-medium whitespace-pre-line text-slate-900 dark:text-white">
              {previewQ.question_text}
            </p>
            <div className="mt-4 space-y-2">
              {previewQ.options.map((o) => (
                <div
                  key={o.option_key}
                  className={`rounded-xl border px-3.5 py-2.5 text-sm ${
                    o.is_correct
                      ? 'border-emerald-300 bg-emerald-50 font-semibold text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <strong>{o.option_key}.</strong> {o.option_text}
                  {previewQ.question_type === 'pgk_kategori' && (
                    <span className="ml-2 text-xs font-bold text-blue-600 dark:text-blue-400">
                      [{o.correct_category}]
                    </span>
                  )}
                  {previewQ.question_type === 'menjodohkan' && (
                    <span className="ml-2 text-xs font-bold text-blue-700 dark:text-blue-300">
                      → {o.correct_category}
                    </span>
                  )}
                </div>
              ))}
            </div>
            <div className="mt-4 rounded-xl bg-blue-50 p-4 text-sm text-blue-950 dark:bg-blue-950/50 dark:text-blue-100">
              <strong>Pembahasan:</strong>
              <p className="mt-1 whitespace-pre-line">{previewQ.explanation}</p>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Question Modal */}
      {editQModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <form
            onSubmit={handleSaveQuestion}
            className="max-h-[92vh] w-full max-w-3xl space-y-4 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h3 className="font-display text-lg font-bold">
                {editingId ? 'Edit Soal' : 'Tambah Soal Baru'}
              </h3>
              <button type="button" onClick={() => setEditQModal(false)}>
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold">Mata Pelajaran</label>
                <select
                  value={fSubjectId}
                  onChange={(e) => {
                    const sId = Number(e.target.value);
                    setFSubjectId(sId);
                    const m = materials.find((x) => x.subject_id === sId);
                    if (m) {
                      setFMaterialId(m.id);
                      setFCompetency(m.competency);
                    }
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Materi</label>
                <select
                  value={fMaterialId}
                  onChange={(e) => setFMaterialId(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  {materials
                    .filter((m) => m.subject_id === fSubjectId)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Bentuk Soal</label>
                <select
                  value={fType}
                  onChange={(e) => {
                    const nextType = e.target.value as 'pg' | 'pgk_multi' | 'pgk_kategori' | 'menjodohkan';
                    setFType(nextType);
                    if (nextType === 'menjodohkan') {
                      setFOptions((prev) =>
                        prev.map((o) => ({
                          ...o,
                          correct_category:
                            o.correct_category === 'Benar' || o.correct_category === 'Salah' ? '' : o.correct_category,
                        }))
                      );
                    } else if (nextType === 'pgk_kategori') {
                      setFOptions((prev) =>
                        prev.map((o) => ({
                          ...o,
                          correct_category: o.correct_category === 'Salah' ? 'Salah' : 'Benar',
                        }))
                      );
                    }
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="pg">Pilihan Ganda (PG)</option>
                  <option value="pgk_multi">PGK Multiple Selection</option>
                  <option value="pgk_kategori">PGK Kategori (Benar/Salah)</option>
                  <option value="menjodohkan">Menjodohkan</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold">Tingkat Kesulitan</label>
                <select
                  value={fDifficulty}
                  onChange={(e) => setFDifficulty(e.target.value as 'mudah' | 'sedang' | 'sulit')}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="mudah">Mudah</option>
                  <option value="sedang">Sedang</option>
                  <option value="sulit">Sulit</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Level Kognitif</label>
                <select
                  value={fCognitive}
                  onChange={(e) =>
                    setFCognitive(e.target.value as 'L1_pemahaman' | 'L2_penerapan' | 'L3_penalaran')
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="L1_pemahaman">L1 - Pemahaman</option>
                  <option value="L2_penerapan">L2 - Penerapan</option>
                  <option value="L3_penalaran">L3 - Penalaran</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Status Soal</label>
                <select
                  value={fStatus}
                  onChange={(e) => setFStatus(e.target.value as 'draft' | 'aktif' | 'arsip')}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="aktif">Aktif</option>
                  <option value="draft">Draft</option>
                  <option value="arsip">Arsip</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Kompetensi yang Diukur</label>
              <input
                type="text"
                value={fCompetency}
                onChange={(e) => setFCompetency(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-bold">Stimulus Bacaan / Gambar (Opsional)</span>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800">
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>Unggah Gambar Stimulus</span>
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleImageUpload} className="hidden" />
                </label>
              </div>
              {fStimImageUrl && (
                <div className="mb-2 flex items-center gap-3">
                  <img src={fStimImageUrl} alt="Preview" className="h-16 w-24 rounded border object-cover" />
                  <button type="button" onClick={() => setFStimImageUrl('')} className="text-xs text-red-600 underline">
                    Hapus Gambar
                  </button>
                </div>
              )}
              <input
                type="text"
                value={fStimTitle}
                onChange={(e) => setFStimTitle(e.target.value)}
                placeholder="Judul bacaan/stimulus (opsional)"
                className="mb-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              />
              <textarea
                rows={3}
                value={fStimContent}
                onChange={(e) => setFStimContent(e.target.value)}
                placeholder="Teks bacaan atau deskripsi situasi..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Pertanyaan Utama</label>
              <textarea
                rows={3}
                required
                value={fQuestionText}
                onChange={(e) => setFQuestionText(e.target.value)}
                placeholder="Tulis pertanyaan jelas untuk siswa kelas 6 SD/MI..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold">
                {fType === 'menjodohkan'
                  ? 'Pasangan Menjodohkan (Kolom Kiri ↔ Pasangan Kanan)'
                  : 'Pilihan Jawaban & Kunci'}
              </label>
              {fOptions.map((opt, idx) => (
                <div key={opt.option_key} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                  <span className="w-7 text-center font-bold">{opt.option_key}</span>
                  <input
                    type="text"
                    required
                    value={opt.option_text}
                    onChange={(e) => {
                      const copy = [...fOptions];
                      copy[idx].option_text = e.target.value;
                      setFOptions(copy);
                    }}
                    placeholder={
                      fType === 'menjodohkan'
                        ? `Pernyataan Kolom Kiri ${opt.option_key}`
                        : `Teks pilihan/pernyataan ${opt.option_key}`
                    }
                    className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                  {fType === 'menjodohkan' ? (
                    <>
                      <span className="text-xs font-bold text-slate-400">→</span>
                      <input
                        type="text"
                        required
                        value={opt.correct_category}
                        onChange={(e) => {
                          const copy = [...fOptions];
                          copy[idx].correct_category = e.target.value;
                          setFOptions(copy);
                        }}
                        placeholder={`Pasangan Kanan ${opt.option_key}`}
                        className="min-w-0 flex-1 rounded-xl border border-blue-300 bg-blue-50/40 px-3 py-2 text-sm dark:border-blue-800 dark:bg-slate-950"
                      />
                    </>
                  ) : fType === 'pgk_kategori' ? (
                    <select
                      value={opt.correct_category}
                      onChange={(e) => {
                        const copy = [...fOptions];
                        copy[idx].correct_category = e.target.value;
                        setFOptions(copy);
                      }}
                      className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="Benar">Benar</option>
                      <option value="Salah">Salah</option>
                    </select>
                  ) : (
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold">
                      <input
                        type={fType === 'pg' ? 'radio' : 'checkbox'}
                        name="pg_correct"
                        checked={opt.is_correct}
                        onChange={() => {
                          const copy = fOptions.map((o, i) =>
                            fType === 'pg' ? { ...o, is_correct: i === idx } : i === idx ? { ...o, is_correct: !o.is_correct } : o
                          );
                          setFOptions(copy);
                        }}
                      />
                      <span>Benar</span>
                    </label>
                  )}
                </div>
              ))}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Pembahasan Soal</label>
              <textarea
                rows={3}
                required
                value={fExplanation}
                onChange={(e) => setFExplanation(e.target.value)}
                placeholder="Jelaskan langkah penyelesaian matematika atau alasan teks bacaan..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditQModal(false)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold"
              >
                Batal
              </button>
              <button type="submit" className="rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white">
                Simpan Soal
              </button>
            </div>
          </form>
        </div>
      )}

      {/* AI Pembuat Soal Modal */}
      {showAiModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <form
            onSubmit={handleAiGenerate}
            className="max-h-[90vh] w-full max-w-xl space-y-4 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div>
                <h3 className="flex items-center gap-2 font-display text-lg font-bold">
                  <Sparkles className="h-5 w-5 text-amber-500" />
                  <span>AI Pembuat Soal TKA Kelas 6</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Soal hasil AI otomatis disimpan sebagai DRAFT dan wajib ditinjau guru sebelum digunakan.
                </p>
              </div>
              <button type="button" onClick={() => setShowAiModal(false)}>
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold">Mata Pelajaran</label>
                <select
                  value={aiSubjectId}
                  onChange={(e) => {
                    const sId = Number(e.target.value);
                    setAiSubjectId(sId);
                    const m = materials.find((x) => x.subject_id === sId);
                    if (m) setAiMaterialId(m.id);
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Materi</label>
                <select
                  value={aiMaterialId}
                  onChange={(e) => setAiMaterialId(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  {materials
                    .filter((m) => m.subject_id === aiSubjectId)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-semibold">Jumlah Soal</label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={aiCount}
                  onChange={(e) => setAiCount(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Bentuk Soal</label>
                <select
                  value={aiType}
                  onChange={(e) =>
                    setAiType(e.target.value as 'pg' | 'pgk_multi' | 'pgk_kategori' | 'menjodohkan')
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="pg">PG</option>
                  <option value="pgk_multi">PGK Multi</option>
                  <option value="pgk_kategori">PGK Kategori</option>
                  <option value="menjodohkan">Menjodohkan</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Kesulitan</label>
                <select
                  value={aiDiff}
                  onChange={(e) => setAiDiff(e.target.value as 'mudah' | 'sedang' | 'sulit')}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="mudah">Mudah</option>
                  <option value="sedang">Sedang</option>
                  <option value="sulit">Sulit</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Kognitif</label>
                <select
                  value={aiCog}
                  onChange={(e) =>
                    setAiCog(e.target.value as 'L1_pemahaman' | 'L2_penerapan' | 'L3_penalaran')
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="L1_pemahaman">L1</option>
                  <option value="L2_penerapan">L2</option>
                  <option value="L3_penalaran">L3</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Submateri &amp; Kompetensi Khusus (Opsional)</label>
              <input
                type="text"
                value={aiSubmaterial}
                onChange={(e) => setAiSubmaterial(e.target.value)}
                placeholder="Contoh: Operasi campuran pecahan dalam belanja harian"
                className="mb-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="text"
                value={aiCompetency}
                onChange={(e) => setAiCompetency(e.target.value)}
                placeholder="Kompetensi yang diukur (opsional)"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Konteks / Tema Stimulus (Opsional)</label>
              <textarea
                rows={2}
                value={aiContext}
                onChange={(e) => setAiContext(e.target.value)}
                placeholder="Contoh: Tema kebersihan lingkungan sekolah atau kegiatan Pramuka..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={aiLoading}
                onClick={() => setShowAiModal(false)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={aiLoading}
                className="rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                {aiLoading ? 'Menyusun Draf Soal...' : 'Buat Draf Soal AI'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Import Excel/CSV Modal */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h3 className="flex items-center gap-2 font-display text-lg font-bold">
                <FileSpreadsheet className="h-5 w-5 text-emerald-600" />
                <span>Impor Soal dari Excel atau CSV</span>
              </h3>
              <button type="button" onClick={() => setShowImportModal(false)}>
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs dark:border-slate-800 dark:bg-slate-950">
              <span className="font-semibold">1. Unduh template resmi terlebih dahulu:</span>
              <button
                type="button"
                onClick={() => downloadWithAuth('/api/questions/template?format=xlsx', 'template_impor_soal_tka6.xlsx')}
                className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white"
              >
                Template Excel (.xlsx)
              </button>
              <button
                type="button"
                onClick={() => downloadWithAuth('/api/questions/template?format=csv', 'template_impor_soal_tka6.csv')}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-800"
              >
                Template CSV (.csv)
              </button>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold">
                2. Pilih file Excel (.xlsx) atau CSV (.csv) untuk divalidasi:
              </label>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleImportPreview}
                className="block w-full rounded-xl border border-slate-300 p-2 text-sm dark:border-slate-700"
              />
            </div>

            {importPreview && (
              <div className="space-y-3 rounded-xl border border-slate-200 p-4 text-sm dark:border-slate-800">
                <div className="flex flex-wrap gap-4 font-semibold">
                  <span>Total Baris: {importPreview.totalRows}</span>
                  <span className="text-emerald-600">Valid Siap Impor: {importPreview.validCount}</span>
                  <span className="text-red-600">Ditolak/Gagal: {importPreview.errorCount}</span>
                </div>

                {importPreview.errors.length > 0 && (
                  <div className="max-h-36 overflow-y-auto rounded-lg bg-red-50 p-3 text-xs text-red-800 dark:bg-red-950/50 dark:text-red-200">
                    {importPreview.errors.map((err, i) => (
                      <p key={i}>
                        Baris {err.row}: {err.reason}
                      </p>
                    ))}
                  </div>
                )}

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={importBusy || importPreview.validCount === 0}
                    onClick={handleConfirmImport}
                    className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    {importBusy ? 'Mengimpor...' : `Konfirmasi Impor ${importPreview.validCount} Soal`}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
