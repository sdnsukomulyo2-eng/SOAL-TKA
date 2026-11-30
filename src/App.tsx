import { useEffect, useState } from 'react';
import { LogOut, Moon, Sun, Wifi } from 'lucide-react';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { ExamRunner } from './components/ExamRunner.tsx';
import { LoginView } from './components/LoginView.tsx';
import { ParentDashboard } from './components/ParentDashboard.tsx';
import { ResultView } from './components/ResultView.tsx';
import { StudentDashboard } from './components/StudentDashboard.tsx';
import { TeacherDashboard } from './components/TeacherDashboard.tsx';
import { apiFetch, setAuthToken } from './lib/api.ts';
import type { UserProfile } from './types.ts';

type ActiveView =
  | { kind: 'dashboard' }
  | { kind: 'exam'; sessionId: number }
  | { kind: 'result'; resultId: number };

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [view, setView] = useState<ActiveView>({ kind: 'dashboard' });
  const [darkMode, setDarkMode] = useState(false);
  const [dataSaver, setDataSaver] = useState(false);
  const [initialCode, setInitialCode] = useState<string | undefined>(undefined);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const kode = params.get('kode');
    if (kode) {
      setInitialCode(kode.toUpperCase());
    }
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  const handleLogout = () => {
    setAuthToken(null);
    setUser(null);
    setView({ kind: 'dashboard' });
  };

  const handleRetryWrong = async () => {
    try {
      const res = await apiFetch<{ sessionId: number }>('/api/student/retry-wrong', {
        method: 'POST',
      });
      setView({ kind: 'exam', sessionId: res.sessionId });
    } catch {
      setView({ kind: 'dashboard' });
    }
  };

  // Distraction-free exam screen hides the global header
  if (user && view.kind === 'exam') {
    return (
      <ExamRunner
        sessionId={view.sessionId}
        user={user}
        onFinished={(resultId) => setView({ kind: 'result', resultId })}
        onExit={() => setView({ kind: 'dashboard' })}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
      {/* Clean 3-Zone Top Navigation Bar */}
      <header className="no-print sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
          <button
            type="button"
            onClick={() => setView({ kind: 'dashboard' })}
            className="font-display text-lg font-bold tracking-tight text-blue-700 whitespace-nowrap shrink-0 dark:text-blue-400"
          >
            TKA SMART CLASS 6
          </button>

          <nav className="hidden items-center gap-6 text-sm font-medium text-slate-600 md:flex dark:text-slate-300">
            {user ? (
              <>
                <span className="whitespace-nowrap shrink-0 text-slate-900 dark:text-white">
                  {user.full_name}
                </span>
                <span className="whitespace-nowrap shrink-0 capitalize text-slate-500 dark:text-slate-400">
                  {user.role === 'orang_tua' ? 'Orang Tua' : user.role}
                </span>
              </>
            ) : (
              <span className="whitespace-nowrap shrink-0 text-slate-500 dark:text-slate-400">
                Latihan &amp; Simulasi TKA Kelas 6 SD/MI
              </span>
            )}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setDataSaver((d) => !d)}
              title="Mode Hemat Kuota"
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                dataSaver
                  ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              <Wifi className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{dataSaver ? 'Hemat Kuota: Aktif' : 'Hemat Kuota'}</span>
            </button>

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              title={darkMode ? 'Mode Terang' : 'Mode Gelap'}
              className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white p-2 text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {darkMode ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
            </button>

            {user && (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 whitespace-nowrap shrink-0 dark:bg-blue-600 dark:hover:bg-blue-700"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Keluar</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Route Content */}
      {!user ? (
        <LoginView
          onLoginSuccess={(u) => {
            setUser(u);
            setView({ kind: 'dashboard' });
          }}
          dataSaver={dataSaver}
          initialAccessCode={initialCode}
        />
      ) : view.kind === 'result' ? (
        <ResultView
          resultId={view.resultId}
          onBack={() => setView({ kind: 'dashboard' })}
          onRetryWrong={user.role === 'siswa' ? handleRetryWrong : undefined}
        />
      ) : user.role === 'siswa' ? (
        <StudentDashboard
          user={user}
          dataSaver={dataSaver}
          initialAccessCode={initialCode}
          onStartSession={(sessionId) => setView({ kind: 'exam', sessionId })}
          onViewResult={(resultId) => setView({ kind: 'result', resultId })}
        />
      ) : user.role === 'guru' ? (
        <TeacherDashboard user={user} />
      ) : user.role === 'admin' ? (
        <AdminDashboard user={user} />
      ) : (
        <ParentDashboard onViewResult={(resultId) => setView({ kind: 'result', resultId })} />
      )}
    </div>
  );
}
