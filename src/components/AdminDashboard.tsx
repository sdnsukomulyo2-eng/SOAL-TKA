import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Building2,
  Plus,
  Users,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { ClassItem, MaterialItem, SubjectItem, UserProfile, UserRole } from '../types.ts';
import { TeacherDashboard } from './TeacherDashboard.tsx';

interface AdminDashboardProps {
  user: UserProfile;
}

interface AdminOverview {
  school: {
    id: number;
    name: string;
    npsn: string;
    address: string;
    district: string;
    province: string;
    principal_name: string;
    academic_year: string;
    default_min_score: number;
    allow_parent_access: number;
    scoring_formula: string;
  };
  users: Array<{
    id: number;
    username: string;
    email: string;
    full_name: string;
    role: UserRole;
    is_active: number;
    is_demo: number;
    nisn?: string;
    class_name?: string;
    specialty?: string;
  }>;
  logs: Array<{
    id: number;
    actor_name: string | null;
    role: string;
    action: string;
    details: string;
    created_at: string;
  }>;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ user }) => {
  const [adminTab, setAdminTab] = useState<'academic' | 'users' | 'school' | 'logs'>('academic');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // New User Form
  const [uUsername, setUUsername] = useState('');
  const [uEmail, setUEmail] = useState('');
  const [uPassword, setUPassword] = useState('');
  const [uFullName, setUFullName] = useState('');
  const [uRole, setURole] = useState<UserRole>('siswa');
  const [uClassId, setUClassId] = useState<number>(1);
  const [uNisn, setUNisn] = useState('');
  const [uSpecialty, setUSpecialty] = useState('');

  // New Class Form
  const [cName, setCName] = useState('');

  // New Material Form
  const [mSubjectId, setMSubjectId] = useState<number>(1);
  const [mName, setMName] = useState('');
  const [mComp, setMComp] = useState('');

  // School Form
  const [schoolForm, setSchoolForm] = useState<AdminOverview['school'] | null>(null);

  const loadAdminData = useCallback(async () => {
    try {
      const [ovRes, clsRes, metaRes] = await Promise.all([
        apiFetch<AdminOverview>('/api/admin/overview'),
        apiFetch<{ classes: ClassItem[] }>('/api/meta/classes'),
        apiFetch<{ subjects: SubjectItem[]; materials: MaterialItem[] }>('/api/meta/subjects'),
      ]);
      setOverview(ovRes);
      setSchoolForm(ovRes.school);
      setClasses(clsRes.classes || []);
      if (clsRes.classes?.length) setUClassId(clsRes.classes[0].id);
      setSubjects(metaRes.subjects || []);
      if (metaRes.subjects?.length) setMSubjectId(metaRes.subjects[0].id);
      setMaterials(metaRes.materials || []);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Gagal memuat data admin.');
    }
  }, []);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  const handleSaveSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolForm) return;
    setErr('');
    setMsg('');
    try {
      await apiFetch('/api/admin/school', {
        method: 'PUT',
        body: JSON.stringify({
          ...schoolForm,
          allow_parent_access: schoolForm.allow_parent_access === 1,
        }),
      });
      setMsg('Pengaturan sekolah dan sistem penilaian berhasil disimpan.');
      loadAdminData();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Gagal menyimpan pengaturan sekolah.');
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    try {
      await apiFetch('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          username: uUsername,
          email: uEmail,
          password: uPassword,
          full_name: uFullName,
          role: uRole,
          class_id: uClassId,
          nisn: uNisn,
          specialty: uSpecialty,
        }),
      });
      setUUsername('');
      setUEmail('');
      setUPassword('');
      setUFullName('');
      setUNisn('');
      setMsg('Akun pengguna baru berhasil ditambahkan.');
      loadAdminData();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Gagal membuat akun.');
    }
  };

  const handleToggleUser = async (id: number) => {
    setErr('');
    try {
      await apiFetch(`/api/admin/users/${id}/toggle`, { method: 'PUT' });
      loadAdminData();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Gagal mengubah status akun.');
    }
  };

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim()) return;
    try {
      await apiFetch('/api/admin/classes', {
        method: 'POST',
        body: JSON.stringify({ name: cName, grade_level: 6 }),
      });
      setCName('');
      setMsg('Kelas baru berhasil dibuat.');
      loadAdminData();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Gagal membuat kelas.');
    }
  };

  const handleCreateMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/materials', {
        method: 'POST',
        body: JSON.stringify({ subject_id: mSubjectId, name: mName, competency: mComp }),
      });
      setMName('');
      setMComp('');
      setMsg('Materi & kompetensi baru berhasil ditambahkan.');
      loadAdminData();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Gagal menambah materi.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Admin Top Sub-Navigation */}
      <div className="no-print border-b border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'academic', label: 'Akademik, Bank Soal & Nilai', icon: BarChart3 },
              { id: 'users', label: 'Kelola Akun, Kelas & Materi', icon: Users },
              { id: 'school', label: 'Profil Sekolah & Pengaturan', icon: Building2 },
              { id: 'logs', label: 'Log Aktivitas', icon: Activity },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setAdminTab(item.id as typeof adminTab)}
                  className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                    adminTab === item.id
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {err && (
        <div className="mx-auto max-w-7xl px-4">
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{err}</div>
        </div>
      )}
      {msg && (
        <div className="mx-auto max-w-7xl px-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{msg}</div>
        </div>
      )}

      {adminTab === 'academic' && <TeacherDashboard user={user} />}

      {adminTab === 'users' && overview && (
        <div className="mx-auto max-w-7xl space-y-6 px-4 py-4 sm:px-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Create Account Form */}
            <form
              onSubmit={handleCreateUser}
              className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <h2 className="font-display text-lg font-bold">Tambah Akun Baru</h2>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold">Peran Akun</label>
                  <select
                    value={uRole}
                    onChange={(e) => setURole(e.target.value as UserRole)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="siswa">Siswa</option>
                    <option value="guru">Guru</option>
                    <option value="admin">Admin</option>
                    <option value="orang_tua">Orang Tua</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Username</label>
                  <input
                    type="text"
                    required
                    value={uUsername}
                    onChange={(e) => setUUsername(e.target.value)}
                    placeholder="misal: siswa11"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Nama Lengkap</label>
                <input
                  type="text"
                  required
                  value={uFullName}
                  onChange={(e) => setUFullName(e.target.value)}
                  placeholder="Nama lengkap siswa / guru"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold">Email</label>
                  <input
                    type="email"
                    required
                    value={uEmail}
                    onChange={(e) => setUEmail(e.target.value)}
                    placeholder="nama@sekolah.sch.id"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Kata Sandi</label>
                  <input
                    type="password"
                    required
                    value={uPassword}
                    onChange={(e) => setUPassword(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>
              {uRole === 'siswa' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Kelas</label>
                    <select
                      value={uClassId}
                      onChange={(e) => setUClassId(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                    >
                      {classes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">NISN</label>
                    <input
                      type="text"
                      value={uNisn}
                      onChange={(e) => setUNisn(e.target.value)}
                      placeholder="10 digit NISN"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                </div>
              )}
              {uRole === 'guru' && (
                <div>
                  <label className="mb-1 block text-xs font-semibold">Bidang / Mapel Ampuan</label>
                  <input
                    type="text"
                    value={uSpecialty}
                    onChange={(e) => setUSpecialty(e.target.value)}
                    placeholder="Guru Kelas 6"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              )}
              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
              >
                <Plus className="h-4 w-4" />
                <span>Buat Akun</span>
              </button>
            </form>

            {/* Classes & Materials Management */}
            <div className="space-y-6 lg:col-span-7">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <h2 className="font-display text-lg font-bold">Daftar Kelas 6</h2>
                <form onSubmit={handleCreateClass} className="mt-3 flex gap-2">
                  <input
                    type="text"
                    value={cName}
                    onChange={(e) => setCName(e.target.value)}
                    placeholder="Nama kelas baru (misal: Kelas 6B)"
                    className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                  <button
                    type="submit"
                    className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white"
                  >
                    Tambah Kelas
                  </button>
                </form>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {classes.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-slate-800 dark:bg-slate-950"
                    >
                      <span className="font-semibold">{c.name}</span>
                      <span className="text-xs text-slate-500">{c.student_count ?? 0} siswa</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <h2 className="font-display text-lg font-bold">Kelola Materi &amp; Kompetensi</h2>
                <form onSubmit={handleCreateMaterial} className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <select
                    value={mSubjectId}
                    onChange={(e) => setMSubjectId(Number(e.target.value))}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    required
                    value={mName}
                    onChange={(e) => setMName(e.target.value)}
                    placeholder="Nama materi baru"
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      required
                      value={mComp}
                      onChange={(e) => setMComp(e.target.value)}
                      placeholder="Kompetensi..."
                      className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                    />
                    <button
                      type="submit"
                      className="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white"
                    >
                      Tambah
                    </button>
                  </div>
                </form>
                <div className="mt-3 max-h-40 space-y-1.5 overflow-y-auto text-xs">
                  {materials.map((m) => (
                    <div key={m.id} className="flex justify-between border-b border-slate-100 py-1.5 dark:border-slate-800">
                      <span className="font-medium">
                        {m.subject_name} · {m.name}
                      </span>
                      <span className="text-slate-500">{m.code}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* User Accounts Table */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="mb-3 font-display text-lg font-bold">
              Daftar Akun Sekolah ({overview.users.length})
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5">Nama</th>
                    <th className="py-2.5">Username</th>
                    <th className="py-2.5">Peran</th>
                    <th className="py-2.5">Detail</th>
                    <th className="py-2.5 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {overview.users.map((u) => (
                    <tr key={u.id}>
                      <td className="py-2.5 font-semibold">{u.full_name}</td>
                      <td className="py-2.5 font-mono-num text-xs">{u.username}</td>
                      <td className="py-2.5 text-xs uppercase">{u.role}</td>
                      <td className="py-2.5 text-xs text-slate-500">
                        {u.class_name || u.specialty || u.email}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleToggleUser(u.id)}
                          className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                            u.is_active === 1
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                          }`}
                        >
                          {u.is_active === 1 ? 'Aktif' : 'Nonaktif'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {adminTab === 'school' && schoolForm && (
        <div className="mx-auto max-w-3xl px-4 py-4">
          <form
            onSubmit={handleSaveSchool}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="font-display text-lg font-bold">Profil Sekolah &amp; Pengaturan Aplikasi</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold">Nama Sekolah</label>
                <input
                  type="text"
                  value={schoolForm.name}
                  onChange={(e) => setSchoolForm({ ...schoolForm, name: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">NPSN</label>
                <input
                  type="text"
                  value={schoolForm.npsn}
                  onChange={(e) => setSchoolForm({ ...schoolForm, npsn: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Alamat Sekolah</label>
              <input
                type="text"
                value={schoolForm.address}
                onChange={(e) => setSchoolForm({ ...schoolForm, address: e.target.value })}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold">Kepala Sekolah</label>
                <input
                  type="text"
                  value={schoolForm.principal_name}
                  onChange={(e) => setSchoolForm({ ...schoolForm, principal_name: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Tahun Ajaran</label>
                <input
                  type="text"
                  value={schoolForm.academic_year}
                  onChange={(e) => setSchoolForm({ ...schoolForm, academic_year: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold">Target Nilai Ketuntasan Default (0–100)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={schoolForm.default_min_score}
                  onChange={(e) =>
                    setSchoolForm({ ...schoolForm, default_min_score: Number(e.target.value) })
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Rumus Penilaian PGK</label>
                <select
                  value={schoolForm.scoring_formula}
                  onChange={(e) => setSchoolForm({ ...schoolForm, scoring_formula: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="weighted_exact">Skor Penuh Kombinasi Tepat (Standar TKA)</option>
                  <option value="proportional">Skor Proporsional per Pernyataan</option>
                </select>
              </div>
            </div>
            <label className="flex items-center gap-2.5 text-sm font-medium">
              <input
                type="checkbox"
                checked={schoolForm.allow_parent_access === 1}
                onChange={(e) =>
                  setSchoolForm({ ...schoolForm, allow_parent_access: e.target.checked ? 1 : 0 })
                }
              />
              <span>Aktifkan fitur akses Orang Tua / Wali Murid untuk memantau perkembangan belajar anak</span>
            </label>

            <button
              type="submit"
              className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Simpan Pengaturan Sekolah
            </button>
          </form>
        </div>
      )}

      {adminTab === 'logs' && overview && (
        <div className="mx-auto max-w-5xl px-4 py-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="mb-4 font-display text-lg font-bold">Catatan Aktivitas Admin &amp; Guru</h2>
            <div className="space-y-2 text-sm">
              {overview.logs.map((log) => (
                <div
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 py-2 dark:border-slate-800"
                >
                  <div>
                    <span className="font-semibold">{log.actor_name || 'Sistem'}</span>
                    <span className="mx-2 text-xs text-slate-400">({log.role})</span>
                    <span className="text-slate-700 dark:text-slate-300">{log.details}</span>
                  </div>
                  <span className="font-mono-num text-xs text-slate-500">
                    {new Date(log.created_at).toLocaleString('id-ID')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
