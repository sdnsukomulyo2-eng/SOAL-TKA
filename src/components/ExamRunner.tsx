import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Grid,
  HelpCircle,
  Send,
  WifiOff,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { ExamQuestionClient, UserProfile } from '../types.ts';

interface ExamRunnerProps {
  sessionId: number;
  user: UserProfile;
  onFinished: (resultId: number) => void;
  onExit: () => void;
}

interface SessionPayload {
  sessionEnded?: boolean;
  resultId?: number;
  session?: {
    id: number;
    package_id: number;
    package_title: string;
    subject_name: string;
    mode: 'latihan' | 'simulasi' | 'ulangan';
    duration_minutes: number;
    show_discussion: string;
    expires_at: string | null;
    server_now: string;
    last_saved_at: string;
  };
  questions?: ExamQuestionClient[];
  answers?: Record<number, { answer: unknown; isFlagged: boolean }>;
}

export const ExamRunner: React.FC<ExamRunnerProps> = ({
  sessionId,
  user,
  onFinished,
  onExit,
}) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sessionMeta, setSessionMeta] = useState<SessionPayload['session'] | null>(null);
  const [questions, setQuestions] = useState<ExamQuestionClient[]>([]);
  const [answers, setAnswers] = useState<Record<number, { answer: unknown; isFlagged: boolean }>>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved');
  const [showNavGrid, setShowNavGrid] = useState(false);
  const [showConfirmFinish, setShowConfirmFinish] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [immediateFeedback, setImmediateFeedback] = useState<
    Record<number, { isCorrect: boolean; correctAnswer: unknown; explanation: string }>
  >({});

  const pendingQueueRef = useRef<Map<number, { answer: unknown; isFlagged: boolean }>>(new Map());
  const autoSubmitTriggeredRef = useRef(false);

  const loadSession = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<SessionPayload>(`/api/sessions/${sessionId}`);
      if (data.sessionEnded && data.resultId) {
        onFinished(data.resultId);
        return;
      }
      if (data.session && data.questions) {
        setSessionMeta(data.session);
        setQuestions(data.questions);
        setAnswers(data.answers || {});
        if (data.session.expires_at) {
          const expMs = new Date(data.session.expires_at).getTime();
          const srvMs = new Date(data.session.server_now).getTime();
          setRemainingSeconds(Math.max(0, Math.floor((expMs - srvMs) / 1000)));
        } else {
          setRemainingSeconds(null);
        }
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal memuat sesi ujian.');
    } finally {
      setLoading(false);
    }
  }, [sessionId, onFinished]);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  const persistAnswer = useCallback(
    async (questionId: number, answer: unknown, isFlagged: boolean) => {
      setSaveState('saving');
      try {
        const res = await apiFetch<{ ok?: boolean; autoSubmitted?: boolean; resultId?: number }>(
          `/api/sessions/${sessionId}/answer`,
          {
            method: 'PUT',
            body: JSON.stringify({ questionId, answer, isFlagged }),
          }
        );
        if (res.autoSubmitted && res.resultId) {
          onFinished(res.resultId);
          return;
        }
        pendingQueueRef.current.delete(questionId);
        setSaveState('saved');
      } catch {
        pendingQueueRef.current.set(questionId, { answer, isFlagged });
        setSaveState('error');
      }
    },
    [sessionId, onFinished]
  );

  // Network disconnect & recovery listener
  useEffect(() => {
    const handleOnline = async () => {
      setIsOffline(false);
      // Flush any unsaved answers after connection returns
      const entries = Array.from(pendingQueueRef.current.entries());
      for (const [qId, payload] of entries) {
        await persistAnswer(qId, payload.answer, payload.isFlagged);
      }
    };
    const handleOffline = () => {
      setIsOffline(true);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [persistAnswer]);

  const handleSubmitExam = useCallback(async () => {
    setSubmitting(true);
    try {
      // Flush pending answers first
      const entries = Array.from(pendingQueueRef.current.entries());
      for (const [qId, payload] of entries) {
        await persistAnswer(qId, payload.answer, payload.isFlagged);
      }
      const res = await apiFetch<{ resultId: number }>(`/api/sessions/${sessionId}/submit`, {
        method: 'POST',
      });
      onFinished(res.resultId);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim jawaban ujian.');
      setSubmitting(false);
    }
  }, [sessionId, persistAnswer, onFinished]);

  // Countdown timer
  useEffect(() => {
    if (remainingSeconds === null) return;
    if (remainingSeconds <= 0) {
      if (!autoSubmitTriggeredRef.current) {
        autoSubmitTriggeredRef.current = true;
        handleSubmitExam();
      }
      return;
    }
    const timer = setInterval(() => {
      setRemainingSeconds((prev) => (prev !== null && prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [remainingSeconds, handleSubmitExam]);

  const currentQ = questions[currentIndex];

  const isQuestionAnswered = (qId: number): boolean => {
    const entry = answers[qId];
    if (!entry || entry.answer === null || entry.answer === undefined) return false;
    if (typeof entry.answer === 'string') return entry.answer.trim() !== '';
    if (Array.isArray(entry.answer)) return entry.answer.length > 0;
    if (typeof entry.answer === 'object') {
      return Object.values(entry.answer as Record<string, string>).some((v) => v && v.trim() !== '');
    }
    return false;
  };

  const summaryCounts = useMemo(() => {
    let answered = 0;
    let flagged = 0;
    for (const q of questions) {
      if (isQuestionAnswered(q.id)) answered += 1;
      if (answers[q.id]?.isFlagged) flagged += 1;
    }
    return {
      total: questions.length,
      answered,
      unanswered: questions.length - answered,
      flagged,
    };
  }, [questions, answers]);

  const updateAnswer = (qId: number, newAnswer: unknown) => {
    const curFlag = answers[qId]?.isFlagged ?? false;
    setAnswers((prev) => ({
      ...prev,
      [qId]: { answer: newAnswer, isFlagged: curFlag },
    }));
    // Clear previous immediate feedback if student edits answer
    setImmediateFeedback((prev) => {
      if (!prev[qId]) return prev;
      const copy = { ...prev };
      delete copy[qId];
      return copy;
    });
    persistAnswer(qId, newAnswer, curFlag);
  };

  const toggleFlag = (qId: number) => {
    const curAns = answers[qId]?.answer ?? null;
    const nextFlag = !(answers[qId]?.isFlagged ?? false);
    setAnswers((prev) => ({
      ...prev,
      [qId]: { answer: curAns, isFlagged: nextFlag },
    }));
    persistAnswer(qId, curAns, nextFlag);
  };

  const handleCheckImmediate = async (qId: number) => {
    try {
      const res = await apiFetch<{ isCorrect: boolean; correctAnswer: unknown; explanation: string }>(
        `/api/sessions/${sessionId}/check-question`,
        {
          method: 'POST',
          body: JSON.stringify({ questionId: qId }),
        }
      );
      setImmediateFeedback((prev) => ({ ...prev, [qId]: res }));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Pilih jawaban terlebih dahulu.');
    }
  };

  const formatTimer = (sec: number): string => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-base font-medium text-slate-700 dark:text-slate-200">
            Menyiapkan lembar ujian TKA SMART CLASS 6...
          </p>
        </div>
      </div>
    );
  }

  if (error && !currentQ) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <div className="rounded-2xl border border-red-200 bg-white p-8 text-center dark:border-red-900 dark:bg-slate-900">
          <p className="text-base font-semibold text-red-700 dark:text-red-400">{error}</p>
          <button
            type="button"
            onClick={onExit}
            className="mt-4 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Kembali ke Dashboard
          </button>
        </div>
      </div>
    );
  }

  if (!currentQ || !sessionMeta) return null;

  const curAnsEntry = answers[currentQ.id];
  const curAnsVal = curAnsEntry?.answer;
  const curFlagged = curAnsEntry?.isFlagged ?? false;
  const curFeedback = immediateFeedback[currentQ.id];

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 dark:bg-slate-950">
      {/* Top Exam Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-display text-base font-bold text-blue-700 dark:text-blue-400 whitespace-nowrap">
                TKA SMART CLASS 6
              </span>
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
              <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                {sessionMeta.package_title}
              </span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>{user.full_name}</span>
              <span aria-hidden="true">·</span>
              <span>{currentQ.subject_name}</span>
              <span aria-hidden="true">·</span>
              <span>
                {saveState === 'saving'
                  ? 'Menyimpan jawaban...'
                  : saveState === 'error'
                    ? 'Menunggu sinkronisasi koneksi'
                    : 'Jawaban tersimpan otomatis'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {remainingSeconds !== null ? (
              <div
                className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 font-mono-num text-sm font-semibold ${
                  remainingSeconds <= 120
                    ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300'
                    : 'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-200'
                }`}
              >
                <Clock className="h-4 w-4" />
                <span>{formatTimer(remainingSeconds)}</span>
              </div>
            ) : (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
                Mode Latihan (Tanpa Batas Waktu)
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Connection / Error Alert */}
      {(isOffline || saveState === 'error' || error) && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/70 dark:text-amber-200">
          <div className="mx-auto flex max-w-5xl items-center gap-2">
            {isOffline ? <WifiOff className="h-4 w-4 shrink-0" /> : <AlertTriangle className="h-4 w-4 shrink-0" />}
            <span>
              {isOffline
                ? 'Koneksi terputus. Jawabanmu disimpan sementara di peramban dan akan dikirim otomatis saat koneksi kembali.'
                : error || 'Sebagian jawaban menunggu sinkronisasi ke server.'}
            </span>
          </div>
        </div>
      )}

      {/* Main Question Area */}
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 sm:py-8">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
          {/* Question Header */}
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
            <div>
              <span className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Soal Nomor {currentQ.number} dari {questions.length}
              </span>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {currentQ.material_name}
                <span aria-hidden="true"> · </span>
                {currentQ.question_type === 'pg'
                  ? 'Pilihan Ganda'
                  : currentQ.question_type === 'pgk_multi'
                    ? 'Pilihan Ganda Kompleks (Pilih lebih dari satu)'
                    : currentQ.question_type === 'menjodohkan'
                      ? 'Menjodohkan (Pasangkan Kolom Kiri dan Kanan)'
                      : 'Pilihan Ganda Kompleks (Kategori Pernyataan)'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => toggleFlag(currentQ.id)}
              className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition whitespace-nowrap ${
                curFlagged
                  ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              <Bookmark className={`h-4 w-4 ${curFlagged ? 'fill-current' : ''}`} />
              <span>{curFlagged ? 'Ditandai untuk Ditinjau' : 'Tandai Soal'}</span>
            </button>
          </div>

          {/* Stimulus Panel */}
          {(currentQ.stimulus_content || currentQ.stimulus_table || currentQ.stimulus_image_url) && (
            <div className="mb-6 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-950">
              {currentQ.stimulus_title && (
                <h3 className="mb-2 font-display text-base font-bold text-slate-900 dark:text-white">
                  {currentQ.stimulus_title}
                </h3>
              )}
              {currentQ.stimulus_image_url && (
                <div className="mb-3 overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800">
                  <img
                    src={currentQ.stimulus_image_url}
                    alt={currentQ.stimulus_title || 'Gambar stimulus soal'}
                    referrerPolicy="no-referrer"
                    className="max-h-72 w-full object-contain"
                  />
                </div>
              )}
              {currentQ.stimulus_content && (
                <div className="space-y-3 text-sm leading-relaxed text-slate-800 whitespace-pre-line dark:text-slate-200 sm:text-base">
                  {currentQ.stimulus_content}
                </div>
              )}
              {currentQ.stimulus_table && (
                <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-200">
                      <tr>
                        {currentQ.stimulus_table.headers.map((h, i) => (
                          <th key={i} className="px-3 py-2 font-semibold">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {currentQ.stimulus_table.rows.map((row, rIdx) => (
                        <tr key={rIdx}>
                          {row.map((cell, cIdx) => (
                            <td key={cIdx} className="px-3 py-2 text-slate-700 tabular-nums dark:text-slate-300">
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Question Text */}
          <div className="mb-6 text-base font-medium leading-relaxed text-slate-900 whitespace-pre-line sm:text-lg dark:text-white">
            {currentQ.question_text}
          </div>

          {/* Options by Question Type */}
          {currentQ.question_type === 'pg' && (
            <div className="space-y-3">
              {currentQ.options.map((opt) => {
                const selected = curAnsVal === opt.option_key;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateAnswer(currentQ.id, opt.option_key)}
                    className={`flex w-full items-start gap-3.5 rounded-xl border p-4 text-left transition ${
                      selected
                        ? 'border-blue-600 bg-blue-50 text-slate-900 ring-2 ring-blue-600/20 dark:border-blue-500 dark:bg-blue-950/50 dark:text-white'
                        : 'border-slate-200 bg-white text-slate-800 hover:border-blue-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-sm font-bold ${
                        selected
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {opt.option_key}
                    </span>
                    <span className="pt-0.5 text-sm leading-relaxed sm:text-base">{opt.option_text}</span>
                  </button>
                );
              })}
            </div>
          )}

          {currentQ.question_type === 'pgk_multi' && (
            <div className="space-y-3">
              <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
                Petunjuk: Kamu dapat memilih lebih dari satu jawaban yang benar.
              </p>
              {currentQ.options.map((opt) => {
                const arr = Array.isArray(curAnsVal) ? (curAnsVal as string[]) : [];
                const checked = arr.includes(opt.option_key);
                const toggleMulti = () => {
                  const next = checked
                    ? arr.filter((k) => k !== opt.option_key)
                    : [...arr, opt.option_key];
                  updateAnswer(currentQ.id, next);
                };
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={toggleMulti}
                    className={`flex w-full items-start gap-3.5 rounded-xl border p-4 text-left transition ${
                      checked
                        ? 'border-blue-600 bg-blue-50 text-slate-900 ring-2 ring-blue-600/20 dark:border-blue-500 dark:bg-blue-950/50 dark:text-white'
                        : 'border-slate-200 bg-white text-slate-800 hover:border-blue-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-xs font-bold ${
                        checked
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-300 bg-white text-transparent dark:border-slate-600 dark:bg-slate-800'
                      }`}
                    >
                      ✓
                    </span>
                    <span className="text-sm leading-relaxed sm:text-base">
                      <strong className="mr-1.5">{opt.option_key}.</strong>
                      {opt.option_text}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {currentQ.question_type === 'pgk_kategori' && (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-100 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Pernyataan</th>
                    {(currentQ.options[0]?.category_label || 'Benar|Salah').split('|').map((cat) => (
                      <th key={cat} className="w-28 px-3 py-3 text-center font-semibold">
                        {cat}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                  {currentQ.options.map((opt) => {
                    const cats = (opt.category_label || 'Benar|Salah').split('|');
                    const mapVal =
                      curAnsVal && typeof curAnsVal === 'object' && !Array.isArray(curAnsVal)
                        ? (curAnsVal as Record<string, string>)
                        : {};
                    const chosenCat = mapVal[opt.option_key] || '';

                    return (
                      <tr key={opt.id} className="bg-white dark:bg-slate-900">
                        <td className="px-4 py-3.5 text-slate-800 dark:text-slate-200">
                          <span className="mr-1.5 font-semibold">{opt.option_key}.</span>
                          {opt.option_text}
                        </td>
                        {cats.map((cat) => {
                          const active = chosenCat === cat;
                          return (
                            <td key={cat} className="px-3 py-3 text-center">
                              <button
                                type="button"
                                onClick={() =>
                                  updateAnswer(currentQ.id, { ...mapVal, [opt.option_key]: cat })
                                }
                                className={`min-h-[40px] min-w-[84px] rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                                  active
                                    ? 'border-blue-600 bg-blue-600 text-white'
                                    : 'border-slate-300 bg-slate-50 text-slate-700 hover:border-blue-400 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200'
                                }`}
                              >
                                {cat}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {currentQ.question_type === 'menjodohkan' && (
            <div className="space-y-3">
              <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
                Petunjuk: Pilih pasangan jawaban pada kolom kanan yang paling sesuai dengan setiap pernyataan di kolom kiri.
              </p>
              <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-slate-700 dark:border-slate-700 dark:bg-slate-900">
                <div className="hidden grid-cols-12 gap-4 bg-slate-100 px-4 py-3 text-xs font-semibold text-slate-700 sm:grid dark:bg-slate-800 dark:text-slate-200">
                  <div className="col-span-6">Kolom Kiri (Pernyataan)</div>
                  <div className="col-span-6">Pasangan Kolom Kanan</div>
                </div>
                {currentQ.options.map((opt) => {
                  const mapVal =
                    curAnsVal && typeof curAnsVal === 'object' && !Array.isArray(curAnsVal)
                      ? (curAnsVal as Record<string, string>)
                      : {};
                  const chosenMatch = mapVal[opt.option_key] || '';
                  const choices = currentQ.match_choices || [];

                  return (
                    <div
                      key={opt.id}
                      className="grid grid-cols-1 items-center gap-3 px-4 py-3.5 sm:grid-cols-12 sm:gap-4"
                    >
                      <div className="sm:col-span-6 text-sm leading-relaxed text-slate-800 sm:text-base dark:text-slate-100">
                        <span className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-md bg-slate-100 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                          {opt.option_key}
                        </span>
                        <span>{opt.option_text}</span>
                      </div>
                      <div className="sm:col-span-6">
                        <select
                          aria-label={`Pasangan untuk ${opt.option_key}`}
                          value={chosenMatch}
                          onChange={(e) =>
                            updateAnswer(currentQ.id, { ...mapVal, [opt.option_key]: e.target.value })
                          }
                          className={`min-h-[44px] w-full rounded-xl border px-3 py-2 text-sm font-medium outline-none transition ${
                            chosenMatch
                              ? 'border-blue-600 bg-blue-50 text-slate-900 dark:border-blue-500 dark:bg-blue-950/50 dark:text-white'
                              : 'border-slate-300 bg-slate-50 text-slate-700 hover:border-blue-400 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200'
                          }`}
                        >
                          <option value="">-- Pilih pasangan --</option>
                          {choices.map((choice) => (
                            <option key={choice} value={choice}>
                              {choice}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Immediate Discussion Check in Practice Mode */}
          {sessionMeta.mode === 'latihan' && sessionMeta.show_discussion === 'immediate' && (
            <div className="mt-6 border-t border-slate-200 pt-5 dark:border-slate-800">
              <button
                type="button"
                disabled={!isQuestionAnswered(currentQ.id)}
                onClick={() => handleCheckImmediate(currentQ.id)}
                className="inline-flex items-center gap-2 rounded-xl border border-emerald-600 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200"
              >
                <HelpCircle className="h-4 w-4" />
                <span>Periksa Jawaban &amp; Lihat Pembahasan</span>
              </button>

              {curFeedback && (
                <div
                  className={`mt-4 rounded-xl border p-4 text-sm ${
                    curFeedback.isCorrect
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-100'
                      : 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100'
                  }`}
                >
                  <p className="flex items-center gap-2 font-semibold">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>
                      {curFeedback.isCorrect
                        ? 'Benar! Jawabanmu sudah tepat.'
                        : 'Kurang tepat. Mari pelajari pembahasannya:'}
                    </span>
                  </p>
                  <p className="mt-2 leading-relaxed whitespace-pre-line">{curFeedback.explanation}</p>
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {/* Bottom Exam Navigation Bar */}
      <footer className="sticky bottom-0 z-30 border-t border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentIndex === 0}
              onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Sebelumnya</span>
            </button>

            <button
              type="button"
              disabled={currentIndex >= questions.length - 1}
              onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-40"
            >
              <span>Berikutnya</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowNavGrid(true)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <Grid className="h-4 w-4" />
              <span>Daftar Soal ({summaryCounts.answered}/{summaryCounts.total})</span>
            </button>

            <button
              type="button"
              onClick={() => setShowConfirmFinish(true)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700"
            >
              <Send className="h-4 w-4" />
              <span>Selesaikan Ujian</span>
            </button>
          </div>
        </div>
      </footer>

      {/* Question Grid Modal */}
      {showNavGrid && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Navigasi Daftar Soal
              </h3>
              <button
                type="button"
                onClick={() => setShowNavGrid(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mb-4 flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
              <span className="flex items-center gap-1.5">
                <span className="h-3.5 w-3.5 rounded bg-emerald-600" /> Sudah dijawab ({summaryCounts.answered})
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-3.5 w-3.5 rounded border border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-800" /> Belum dijawab ({summaryCounts.unanswered})
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-3.5 w-3.5 rounded bg-amber-400" /> Ditandai ({summaryCounts.flagged})
              </span>
            </div>

            <div className="grid grid-cols-5 gap-2.5 sm:grid-cols-6">
              {questions.map((q, idx) => {
                const answered = isQuestionAnswered(q.id);
                const flagged = answers[q.id]?.isFlagged;
                const active = idx === currentIndex;

                let btnClass =
                  'border-slate-300 bg-white text-slate-800 hover:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';
                if (flagged) {
                  btnClass = 'border-amber-500 bg-amber-400 text-slate-950 font-bold';
                } else if (answered) {
                  btnClass = 'border-emerald-600 bg-emerald-600 text-white font-bold';
                }

                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => {
                      setCurrentIndex(idx);
                      setShowNavGrid(false);
                    }}
                    className={`flex h-11 items-center justify-center rounded-xl border font-mono-num text-sm transition ${btnClass} ${
                      active ? 'ring-2 ring-blue-600 ring-offset-2 dark:ring-offset-slate-900' : ''
                    }`}
                  >
                    {q.number}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Finish Modal */}
      {showConfirmFinish && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Apakah kamu yakin ingin menyelesaikan ujian?
            </h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              Periksa kembali ringkasan pengerjaanmu sebelum jawaban dikirim dan dinilai otomatis:
            </p>

            <div className="my-4 grid grid-cols-3 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-center dark:border-slate-800 dark:bg-slate-950">
              <div>
                <p className="font-mono-num text-xl font-bold text-emerald-600 dark:text-emerald-400">
                  {summaryCounts.answered}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400">Sudah Dijawab</p>
              </div>
              <div>
                <p className="font-mono-num text-xl font-bold text-red-600 dark:text-red-400">
                  {summaryCounts.unanswered}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400">Belum Dijawab</p>
              </div>
              <div>
                <p className="font-mono-num text-xl font-bold text-amber-600 dark:text-amber-400">
                  {summaryCounts.flagged}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400">Ditandai</p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowConfirmFinish(false)}
                className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
              >
                Periksa Lagi
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleSubmitExam}
                className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {submitting ? 'Mengirim...' : 'Ya, Selesaikan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
