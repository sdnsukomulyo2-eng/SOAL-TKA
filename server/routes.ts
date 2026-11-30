import express from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import QRCode from 'qrcode';
import * as XLSX from 'xlsx';
import { generateQuestionsWithAI } from './ai.ts';
import {
  AuthenticatedRequest,
  createSessionToken,
  hashPassword,
  logActivity,
  requireAuth,
  requireRole,
  verifyPassword,
} from './auth.ts';
import { db } from './db.ts';
import {
  generateCompetencyRecommendations,
  gradeAndFinalizeSession,
} from './scoring.ts';

const uploadsDir = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const imageUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      const safeExt = ['.png', '.jpg', '.jpeg', '.webp'].includes(ext) ? ext : '.png';
      cb(null, `stim_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${safeExt}`);
    },
  }),
  limits: { fileSize: 3 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/png', 'image/jpeg', 'image/webp'];
    cb(null, allowed.includes(file.mimetype));
  },
});

const spreadsheetUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function generateAccessCode(prefix = 'TKA'): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = prefix;
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  // ==========================
  // AUTH & PUBLIC DEMO LIST
  // ==========================
  router.get('/demo-accounts', (_req, res) => {
    const rows = db
      .prepare(
        `SELECT u.id, u.username, u.full_name, u.role, u.avatar_color,
                c.name AS class_name, t.specialty
         FROM users u
         LEFT JOIN students s ON s.user_id = u.id
         LEFT JOIN classes c ON c.id = s.class_id
         LEFT JOIN teachers t ON t.user_id = u.id
         WHERE u.is_demo = 1 AND u.is_active = 1
         ORDER BY CASE u.role WHEN 'admin' THEN 1 WHEN 'guru' THEN 2 WHEN 'siswa' THEN 3 ELSE 4 END, u.id ASC`
      )
      .all();
    const school = db.prepare('SELECT name, allow_parent_access FROM schools LIMIT 1').get() as
      | { name: string; allow_parent_access: number }
      | undefined;
    res.json({ accounts: rows, school });
  });

  router.post('/auth/login', (req, res) => {
    const { identifier, password } = req.body as { identifier?: string; password?: string };
    if (!identifier || !password) {
      res.status(400).json({ error: 'Username/email dan kata sandi wajib diisi.' });
      return;
    }
    const cleanId = identifier.trim().toLowerCase();
    const userRow = db
      .prepare(
        `SELECT u.*, s.id AS student_id, s.class_id, t.id AS teacher_id
         FROM users u
         LEFT JOIN students s ON s.user_id = u.id
         LEFT JOIN teachers t ON t.user_id = u.id
         WHERE LOWER(u.username) = ? OR LOWER(u.email) = ?`
      )
      .get(cleanId, cleanId) as
      | {
          id: number;
          username: string;
          email: string;
          password_hash: string;
          full_name: string;
          role: 'admin' | 'guru' | 'siswa' | 'orang_tua';
          avatar_color: string;
          is_active: number;
          student_id?: number;
          class_id?: number;
          teacher_id?: number;
        }
      | undefined;

    if (!userRow || !verifyPassword(password, userRow.password_hash)) {
      res.status(401).json({ error: 'Username/email atau kata sandi salah.' });
      return;
    }

    if (userRow.is_active !== 1) {
      res.status(403).json({ error: 'Akun ini sedang dinonaktifkan oleh admin sekolah.' });
      return;
    }

    if (userRow.role === 'orang_tua') {
      const school = db.prepare('SELECT allow_parent_access FROM schools LIMIT 1').get() as
        | { allow_parent_access: number }
        | undefined;
      if (school && school.allow_parent_access !== 1) {
        res.status(403).json({ error: 'Akses orang tua sedang dinonaktifkan oleh sekolah.' });
        return;
      }
    }

    const token = createSessionToken(userRow.id, userRow.role);
    logActivity(userRow.id, userRow.role, 'LOGIN', 'user', userRow.id, `${userRow.full_name} masuk ke aplikasi.`);

    res.json({
      token,
      user: {
        id: userRow.id,
        username: userRow.username,
        email: userRow.email,
        full_name: userRow.full_name,
        role: userRow.role,
        avatar_color: userRow.avatar_color,
        student_id: userRow.student_id,
        class_id: userRow.class_id,
        teacher_id: userRow.teacher_id,
      },
    });
  });

  router.post('/auth/demo-login', (req, res) => {
    const { username } = req.body as { username?: string };
    if (!username) {
      res.status(400).json({ error: 'Pilih akun demo terlebih dahulu.' });
      return;
    }
    const userRow = db
      .prepare(
        `SELECT u.*, s.id AS student_id, s.class_id, t.id AS teacher_id
         FROM users u
         LEFT JOIN students s ON s.user_id = u.id
         LEFT JOIN teachers t ON t.user_id = u.id
         WHERE u.username = ? AND u.is_demo = 1 AND u.is_active = 1`
      )
      .get(username.trim()) as
      | {
          id: number;
          username: string;
          email: string;
          full_name: string;
          role: 'admin' | 'guru' | 'siswa' | 'orang_tua';
          avatar_color: string;
          student_id?: number;
          class_id?: number;
          teacher_id?: number;
        }
      | undefined;

    if (!userRow) {
      res.status(404).json({ error: 'Akun demo tidak ditemukan.' });
      return;
    }

    if (userRow.role === 'orang_tua') {
      const school = db.prepare('SELECT allow_parent_access FROM schools LIMIT 1').get() as
        | { allow_parent_access: number }
        | undefined;
      if (school && school.allow_parent_access !== 1) {
        res.status(403).json({ error: 'Akses orang tua sedang dinonaktifkan oleh admin.' });
        return;
      }
    }

    const token = createSessionToken(userRow.id, userRow.role);
    logActivity(userRow.id, userRow.role, 'DEMO_LOGIN', 'user', userRow.id, `${userRow.full_name} masuk via akun demo.`);

    res.json({
      token,
      user: {
        id: userRow.id,
        username: userRow.username,
        email: userRow.email,
        full_name: userRow.full_name,
        role: userRow.role,
        avatar_color: userRow.avatar_color,
        student_id: userRow.student_id,
        class_id: userRow.class_id,
        teacher_id: userRow.teacher_id,
      },
    });
  });

  router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const school = db.prepare('SELECT * FROM schools LIMIT 1').get();
    res.json({ user: req.authUser, school });
  });

  // ==========================
  // SHARED META ROUTES
  // ==========================
  router.get('/meta/subjects', requireAuth, (_req, res) => {
    const subjects = db.prepare('SELECT * FROM subjects ORDER BY id ASC').all();
    const materials = db
      .prepare(
        `SELECT m.*, s.name AS subject_name, s.code AS subject_code
         FROM materials m
         JOIN subjects s ON s.id = m.subject_id
         ORDER BY m.subject_id ASC, m.id ASC`
      )
      .all();
    res.json({ subjects, materials });
  });

  router.get('/meta/classes', requireAuth, (_req, res) => {
    const classes = db
      .prepare(
        `SELECT c.*, u.full_name AS homeroom_teacher_name,
                (SELECT COUNT(*) FROM students st WHERE st.class_id = c.id) AS student_count
         FROM classes c
         LEFT JOIN users u ON u.id = c.homeroom_teacher_id
         ORDER BY c.id ASC`
      )
      .all();
    res.json({ classes });
  });

  router.get('/meta/stimuli', requireAuth, (_req, res) => {
    const stimuli = db
      .prepare(
        `SELECT st.*, s.name AS subject_name
         FROM stimuli st
         JOIN subjects s ON s.id = st.subject_id
         ORDER BY st.id DESC`
      )
      .all();
    res.json({ stimuli });
  });

  // ==========================
  // STUDENT DASHBOARD & PRACTICE
  // ==========================
  router.get('/student/dashboard', requireAuth, requireRole('siswa'), (req: AuthenticatedRequest, res) => {
    const studentId = req.authUser!.student_id!;
    const studentInfo = db
      .prepare(
        `SELECT s.*, c.name AS class_name, sch.name AS school_name, sch.npsn
         FROM students s
         JOIN classes c ON c.id = s.class_id
         JOIN schools sch ON sch.id = c.school_id
         WHERE s.id = ?`
      )
      .get(studentId) as {
      id: number;
      nisn: string;
      student_number: string;
      weekly_target: number;
      stars: number;
      class_id: number;
      class_name: string;
      school_name: string;
      npsn: string;
    };

    const results = db
      .prepare(
        `SELECT er.*, ep.title AS package_title, ep.mode, ep.show_discussion, ep.end_at,
                COALESCE(subj.name, 'Terpadu (BIN & MAT)') AS subject_name,
                es.duration_seconds, es.submitted_at
         FROM exam_results er
         JOIN exam_packages ep ON ep.id = er.package_id
         JOIN exam_sessions es ON es.id = er.session_id
         LEFT JOIN subjects subj ON subj.id = ep.subject_id
         WHERE er.student_id = ?
         ORDER BY er.created_at DESC`
      )
      .all(studentId) as Array<{
      id: number;
      package_id: number;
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

    const totalCompleted = results.length;
    const latestScore = totalCompleted > 0 ? results[0].final_score : null;
    const avgScore =
      totalCompleted > 0
        ? Math.round(results.reduce((acc, r) => acc + r.final_score, 0) / totalCompleted)
        : 0;

    const weeklyDone = (
      db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM exam_results
           WHERE student_id = ? AND created_at >= datetime('now', '-7 days')`
        )
        .get(studentId) as { cnt: number }
    ).cnt;

    const badges = db
      .prepare('SELECT * FROM achievement_badges WHERE student_id = ? ORDER BY earned_at DESC')
      .all(studentId);

    const competency = generateCompetencyRecommendations(studentId);

    const packages = db
      .prepare(
        `SELECT ep.*, COALESCE(subj.name, 'Terpadu (BIN & MAT)') AS subject_name,
                (SELECT COUNT(*) FROM exam_questions eq WHERE eq.package_id = ep.id) AS actual_question_count,
                (SELECT COUNT(*) FROM exam_sessions es WHERE es.package_id = ep.id AND es.student_id = ? AND es.status IN ('submitted','timeout')) AS my_attempts,
                (SELECT id FROM exam_sessions es WHERE es.package_id = ep.id AND es.student_id = ? AND es.status = 'ongoing' ORDER BY es.id DESC LIMIT 1) AS ongoing_session_id
         FROM exam_packages ep
         LEFT JOIN subjects subj ON subj.id = ep.subject_id
         WHERE ep.status = 'aktif' AND (ep.class_id IS NULL OR ep.class_id = ?)
         ORDER BY CASE ep.mode WHEN 'ulangan' THEN 1 WHEN 'simulasi' THEN 2 ELSE 3 END, ep.id DESC`
      )
      .all(studentId, studentId, studentInfo.class_id);

    const wrongQuestionsCount = (
      db
        .prepare(
          `SELECT COUNT(DISTINCT sa.question_id) AS cnt
           FROM student_answers sa
           JOIN exam_sessions es ON es.id = sa.session_id
           WHERE es.student_id = ? AND sa.is_correct = 0`
        )
        .get(studentId) as { cnt: number }
    ).cnt;

    res.json({
      student: studentInfo,
      stats: {
        totalCompleted,
        latestScore,
        avgScore,
        weeklyDone,
        weeklyTarget: studentInfo.weekly_target,
        stars: studentInfo.stars,
        wrongQuestionsCount,
      },
      badges,
      competency,
      packages,
      history: results,
    });
  });

  router.post('/student/join-code', requireAuth, requireRole('siswa'), (req: AuthenticatedRequest, res) => {
    const { accessCode } = req.body as { accessCode?: string };
    if (!accessCode || !accessCode.trim()) {
      res.status(400).json({ error: 'Masukkan kode ujian terlebih dahulu.' });
      return;
    }
    const clean = accessCode.trim().toUpperCase();
    const pkg = db
      .prepare(
        `SELECT ep.*, COALESCE(subj.name, 'Terpadu (BIN & MAT)') AS subject_name
         FROM exam_packages ep
         LEFT JOIN subjects subj ON subj.id = ep.subject_id
         WHERE UPPER(ep.access_code) = ? AND ep.status IN ('aktif', 'terjadwal')`
      )
      .get(clean) as { id: number; title: string; status: string; start_at: string | null; end_at: string | null } | undefined;

    if (!pkg) {
      res.status(404).json({ error: `Kode ujian "${clean}" tidak ditemukan atau belum aktif.` });
      return;
    }
    res.json({ package: pkg });
  });

  router.post('/student/retry-wrong', requireAuth, requireRole('siswa'), (req: AuthenticatedRequest, res) => {
    const studentId = req.authUser!.student_id!;
    const wrongIds = db
      .prepare(
        `SELECT DISTINCT sa.question_id
         FROM student_answers sa
         JOIN exam_sessions es ON es.id = sa.session_id
         JOIN question_bank qb ON qb.id = sa.question_id
         WHERE es.student_id = ? AND sa.is_correct = 0 AND qb.status = 'aktif'
         LIMIT 15`
      )
      .all(studentId) as Array<{ question_id: number }>;

    if (wrongIds.length === 0) {
      res.status(400).json({ error: 'Hebat! Belum ada soal salah yang perlu diulang saat ini.' });
      return;
    }

    const qIds = wrongIds.map((w) => w.question_id);
    const code = generateAccessCode('ULG');

    const tx = db.transaction(() => {
      const pkgRes = db
        .prepare(
          `INSERT INTO exam_packages
            (title, subject_id, description, class_id, mode, question_count, duration_minutes, max_attempts, access_code, shuffle_questions, shuffle_options, show_discussion, min_score, status, created_by, created_by_role)
           VALUES (?, NULL, ?, ?, 'latihan', ?, 0, 5, ?, 0, 0, 'immediate', 75, 'aktif', ?, 'siswa')`
        )
        .run(
          `Latihan Ulang Soal Sulit (${req.authUser!.full_name})`,
          'Paket latihan pribadi berisi soal-soal yang sebelumnya dijawab kurang tepat.',
          req.authUser!.class_id ?? null,
          qIds.length,
          code,
          req.authUser!.id
        );
      const pkgId = Number(pkgRes.lastInsertRowid);
      const insQ = db.prepare('INSERT INTO exam_questions (package_id, question_id, sort_order, points) VALUES (?, ?, ?, 1)');
      qIds.forEach((qId, idx) => insQ.run(pkgId, qId, idx + 1));

      const sessRes = db
        .prepare(
          `INSERT INTO exam_sessions (package_id, student_id, attempt_number, mode, status, question_order_json, option_order_json)
           VALUES (?, ?, 1, 'latihan', 'ongoing', ?, '{}')`
        )
        .run(pkgId, studentId, JSON.stringify(qIds));

      return { packageId: pkgId, sessionId: Number(sessRes.lastInsertRowid) };
    });

    const created = tx();
    res.json(created);
  });

  // ==========================
  // EXAM SESSION RUNNER (STRICT ANTI-LEAKAGE!)
  // ==========================
  router.post('/sessions/start', requireAuth, requireRole('siswa'), (req: AuthenticatedRequest, res) => {
    const { packageId } = req.body as { packageId?: number };
    const studentId = req.authUser!.student_id!;
    if (!packageId) {
      res.status(400).json({ error: 'ID paket ujian diperlukan.' });
      return;
    }

    const pkg = db
      .prepare('SELECT * FROM exam_packages WHERE id = ?')
      .get(packageId) as
      | {
          id: number;
          status: string;
          mode: 'latihan' | 'simulasi' | 'ulangan';
          duration_minutes: number;
          max_attempts: number;
          shuffle_questions: number;
          shuffle_options: number;
          start_at: string | null;
          end_at: string | null;
        }
      | undefined;

    if (!pkg || pkg.status !== 'aktif') {
      res.status(404).json({ error: 'Paket ujian tidak tersedia atau belum aktif.' });
      return;
    }

    const nowMs = Date.now();
    if (pkg.start_at && new Date(pkg.start_at).getTime() > nowMs) {
      res.status(400).json({ error: 'Ujian belum memasuki jadwal mulai.' });
      return;
    }
    if (pkg.end_at && new Date(pkg.end_at).getTime() < nowMs) {
      res.status(400).json({ error: 'Jadwal ujian telah berakhir.' });
      return;
    }

    // Resume ongoing session if exists
    const ongoing = db
      .prepare(
        `SELECT id, expires_at FROM exam_sessions
         WHERE package_id = ? AND student_id = ? AND status = 'ongoing'
         ORDER BY id DESC LIMIT 1`
      )
      .get(packageId, studentId) as { id: number; expires_at: string | null } | undefined;

    if (ongoing) {
      if (ongoing.expires_at && new Date(ongoing.expires_at).getTime() <= nowMs) {
        db.prepare("UPDATE exam_sessions SET status = 'timeout', submitted_at = datetime('now') WHERE id = ?").run(ongoing.id);
        const graded = gradeAndFinalizeSession(ongoing.id);
        res.json({ sessionId: ongoing.id, autoSubmitted: true, resultId: graded.resultId });
        return;
      }
      res.json({ sessionId: ongoing.id, resumed: true });
      return;
    }

    const completedAttempts = (
      db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM exam_sessions
           WHERE package_id = ? AND student_id = ? AND status IN ('submitted', 'timeout')`
        )
        .get(packageId, studentId) as { cnt: number }
    ).cnt;

    if (completedAttempts >= pkg.max_attempts) {
      res.status(400).json({ error: `Batas percobaan (${pkg.max_attempts}x) untuk paket ini sudah habis.` });
      return;
    }

    const eqRows = db
      .prepare('SELECT question_id FROM exam_questions WHERE package_id = ? ORDER BY sort_order ASC')
      .all(packageId) as Array<{ question_id: number }>;

    if (eqRows.length === 0) {
      res.status(400).json({ error: 'Paket ujian belum memiliki soal.' });
      return;
    }

    let questionOrder = eqRows.map((r) => r.question_id);
    if (pkg.shuffle_questions === 1) {
      questionOrder = shuffleArray(questionOrder);
    }

    const optionOrder: Record<number, number[]> = {};
    if (pkg.shuffle_options === 1) {
      for (const qId of questionOrder) {
        const opts = db
          .prepare('SELECT id FROM question_options WHERE question_id = ? ORDER BY sort_order ASC')
          .all(qId) as Array<{ id: number }>;
        optionOrder[qId] = shuffleArray(opts.map((o) => o.id));
      }
    }

    const expiresAt =
      pkg.duration_minutes > 0
        ? new Date(Date.now() + pkg.duration_minutes * 60 * 1000).toISOString()
        : null;

    const sessRes = db
      .prepare(
        `INSERT INTO exam_sessions
          (package_id, student_id, attempt_number, mode, status, question_order_json, option_order_json, expires_at)
         VALUES (?, ?, ?, ?, 'ongoing', ?, ?, ?)`
      )
      .run(
        packageId,
        studentId,
        completedAttempts + 1,
        pkg.mode,
        JSON.stringify(questionOrder),
        JSON.stringify(optionOrder),
        expiresAt
      );

    const sessionId = Number(sessRes.lastInsertRowid);
    logActivity(req.authUser!.id, 'siswa', 'START_EXAM', 'exam_session', sessionId, `Memulai paket #${packageId}`);
    res.json({ sessionId, resumed: false });
  });

  router.get('/sessions/:id', requireAuth, requireRole('siswa'), (req: AuthenticatedRequest, res) => {
    const sessionId = Number(req.params.id);
    const studentId = req.authUser!.student_id!;

    const session = db
      .prepare(
        `SELECT es.*, ep.title AS package_title, ep.mode AS pkg_mode, ep.duration_minutes,
                ep.show_discussion, COALESCE(subj.name, 'Terpadu (BIN & MAT)') AS subject_name
         FROM exam_sessions es
         JOIN exam_packages ep ON ep.id = es.package_id
         LEFT JOIN subjects subj ON subj.id = ep.subject_id
         WHERE es.id = ? AND es.student_id = ?`
      )
      .get(sessionId, studentId) as
      | {
          id: number;
          package_id: number;
          package_title: string;
          subject_name: string;
          mode: 'latihan' | 'simulasi' | 'ulangan';
          status: string;
          duration_minutes: number;
          show_discussion: string;
          question_order_json: string;
          option_order_json: string;
          started_at: string;
          expires_at: string | null;
          last_saved_at: string;
        }
      | undefined;

    if (!session) {
      res.status(404).json({ error: 'Sesi ujian tidak ditemukan.' });
      return;
    }

    if (session.status === 'ongoing' && session.expires_at && new Date(session.expires_at).getTime() <= Date.now()) {
      db.prepare("UPDATE exam_sessions SET status = 'timeout', submitted_at = datetime('now') WHERE id = ?").run(sessionId);
      const graded = gradeAndFinalizeSession(sessionId);
      res.json({ sessionEnded: true, resultId: graded.resultId });
      return;
    }

    if (session.status !== 'ongoing') {
      const existingResult = db
        .prepare('SELECT id FROM exam_results WHERE session_id = ?')
        .get(sessionId) as { id: number } | undefined;
      res.json({ sessionEnded: true, resultId: existingResult?.id });
      return;
    }

    const qOrder = JSON.parse(session.question_order_json || '[]') as number[];
    const optOrder = JSON.parse(session.option_order_json || '{}') as Record<string, number[]>;

    const questions = qOrder
      .map((qId, idx) => {
        const q = db
          .prepare(
            `SELECT qb.id, qb.code, qb.question_type, qb.question_text, qb.difficulty,
                    m.name AS material_name, s.name AS subject_name,
                    st.id AS stimulus_id, st.title AS stimulus_title, st.stimulus_type,
                    st.content AS stimulus_content, st.table_json AS stimulus_table_json,
                    st.image_url AS stimulus_image_url
             FROM question_bank qb
             JOIN materials m ON m.id = qb.material_id
             JOIN subjects s ON s.id = qb.subject_id
             LEFT JOIN stimuli st ON st.id = qb.stimulus_id
             WHERE qb.id = ?`
          )
          .get(qId) as Record<string, unknown> | undefined;

        if (!q) return null;

        // STRICT SECURITY: NEVER return is_correct, correct_category, or explanation!
        const rawOptions = db
          .prepare(
            `SELECT id, option_key, option_text, category_label, correct_category, sort_order
             FROM question_options
             WHERE question_id = ?
             ORDER BY sort_order ASC, id ASC`
          )
          .all(qId) as Array<{
          id: number;
          option_key: string;
          option_text: string;
          category_label: string;
          correct_category: string | null;
        }>;

        let matchChoices: string[] | undefined;
        if (q.question_type === 'menjodohkan') {
          const rawChoices = Array.from(
            new Set(rawOptions.map((o) => (o.correct_category ?? '').trim()).filter(Boolean))
          );
          // Shuffle right-hand choices so students cannot infer keys by row order
          for (let i = rawChoices.length - 1; i > 0; i -= 1) {
            const j = Math.floor(Math.random() * (i + 1));
            [rawChoices[i], rawChoices[j]] = [rawChoices[j], rawChoices[i]];
          }
          matchChoices = rawChoices;
        }

        let options = rawOptions.map(({ correct_category: _hiddenKey, ...safeOpt }) => safeOpt);

        const customOrder = optOrder[String(qId)];
        if (Array.isArray(customOrder) && customOrder.length === options.length) {
          const mapOpt = new Map(options.map((o) => [o.id, o]));
          options = customOrder.map((id) => mapOpt.get(id)!).filter(Boolean);
        }

        return {
          number: idx + 1,
          ...q,
          stimulus_table: q.stimulus_table_json ? JSON.parse(String(q.stimulus_table_json)) : null,
          options,
          ...(matchChoices ? { match_choices: matchChoices } : {}),
        };
      })
      .filter(Boolean);

    const savedAnswers = db
      .prepare('SELECT question_id, answer_json, is_flagged FROM student_answers WHERE session_id = ?')
      .all(sessionId) as Array<{ question_id: number; answer_json: string; is_flagged: number }>;

    const answersMap: Record<number, { answer: unknown; isFlagged: boolean }> = {};
    for (const a of savedAnswers) {
      try {
        answersMap[a.question_id] = {
          answer: JSON.parse(a.answer_json),
          isFlagged: a.is_flagged === 1,
        };
      } catch {
        answersMap[a.question_id] = { answer: null, isFlagged: a.is_flagged === 1 };
      }
    }

    res.json({
      session: {
        id: session.id,
        package_id: session.package_id,
        package_title: session.package_title,
        subject_name: session.subject_name,
        mode: session.mode,
        duration_minutes: session.duration_minutes,
        show_discussion: session.show_discussion,
        expires_at: session.expires_at,
        server_now: new Date().toISOString(),
        last_saved_at: session.last_saved_at,
      },
      questions,
      answers: answersMap,
    });
  });

  router.put('/sessions/:id/answer', requireAuth, requireRole('siswa'), (req: AuthenticatedRequest, res) => {
    const sessionId = Number(req.params.id);
    const studentId = req.authUser!.student_id!;
    const { questionId, answer, isFlagged } = req.body as {
      questionId?: number;
      answer?: unknown;
      isFlagged?: boolean;
    };

    if (!questionId) {
      res.status(400).json({ error: 'ID soal wajib disertakan.' });
      return;
    }

    const session = db
      .prepare('SELECT id, status, expires_at, question_order_json FROM exam_sessions WHERE id = ? AND student_id = ?')
      .get(sessionId, studentId) as
      | { id: number; status: string; expires_at: string | null; question_order_json: string }
      | undefined;

    if (!session) {
      res.status(404).json({ error: 'Sesi tidak ditemukan.' });
      return;
    }
    if (session.status !== 'ongoing') {
      res.status(400).json({ error: 'Ujian telah selesai.' });
      return;
    }
    if (session.expires_at && new Date(session.expires_at).getTime() <= Date.now()) {
      db.prepare("UPDATE exam_sessions SET status = 'timeout', submitted_at = datetime('now') WHERE id = ?").run(sessionId);
      const graded = gradeAndFinalizeSession(sessionId);
      res.status(409).json({ error: 'Waktu ujian telah habis.', autoSubmitted: true, resultId: graded.resultId });
      return;
    }

    const allowedQIds = JSON.parse(session.question_order_json || '[]') as number[];
    if (!allowedQIds.includes(questionId)) {
      res.status(400).json({ error: 'Soal tidak termasuk dalam sesi ini.' });
      return;
    }

    const serialized = JSON.stringify(answer ?? null);
    db.prepare(
      `INSERT INTO student_answers (session_id, question_id, answer_json, is_flagged, answered_at)
       VALUES (?, ?, ?, ?, datetime('now'))
       ON CONFLICT(session_id, question_id) DO UPDATE SET
         answer_json = excluded.answer_json,
         is_flagged = excluded.is_flagged,
         answered_at = datetime('now')`
    ).run(sessionId, questionId, serialized, isFlagged ? 1 : 0);

    const savedAt = new Date().toISOString();
    db.prepare('UPDATE exam_sessions SET last_saved_at = ? WHERE id = ?').run(savedAt, sessionId);

    res.json({ ok: true, savedAt });
  });

  router.post('/sessions/:id/check-question', requireAuth, requireRole('siswa'), (req: AuthenticatedRequest, res) => {
    const sessionId = Number(req.params.id);
    const studentId = req.authUser!.student_id!;
    const { questionId } = req.body as { questionId?: number };

    const session = db
      .prepare(
        `SELECT es.id, es.mode, es.status, ep.show_discussion
         FROM exam_sessions es
         JOIN exam_packages ep ON ep.id = es.package_id
         WHERE es.id = ? AND es.student_id = ?`
      )
      .get(sessionId, studentId) as { id: number; mode: string; status: string; show_discussion: string } | undefined;

    if (!session || session.mode !== 'latihan' || session.show_discussion !== 'immediate') {
      res.status(403).json({ error: 'Pembahasan langsung hanya tersedia pada Mode Latihan.' });
      return;
    }

    const ansRow = db
      .prepare('SELECT answer_json FROM student_answers WHERE session_id = ? AND question_id = ?')
      .get(sessionId, questionId) as { answer_json: string } | undefined;

    if (!ansRow || ansRow.answer_json === 'null') {
      res.status(400).json({ error: 'Pilih jawaban terlebih dahulu sebelum memeriksa.' });
      return;
    }

    const q = db
      .prepare('SELECT question_type, explanation FROM question_bank WHERE id = ?')
      .get(questionId) as { question_type: string; explanation: string } | undefined;
    const opts = db
      .prepare('SELECT option_key, is_correct, correct_category FROM question_options WHERE question_id = ? ORDER BY sort_order ASC')
      .all(questionId) as Array<{ option_key: string; is_correct: number; correct_category: string | null }>;

    if (!q) {
      res.status(404).json({ error: 'Soal tidak ditemukan.' });
      return;
    }

    const parsedAns = JSON.parse(ansRow.answer_json);
    let isCorrect = false;
    let correctAnswer: unknown = null;

    if (q.question_type === 'pg') {
      const c = opts.find((o) => o.is_correct === 1)?.option_key ?? '';
      correctAnswer = c;
      isCorrect = parsedAns === c;
    } else if (q.question_type === 'pgk_multi') {
      const cKeys = opts.filter((o) => o.is_correct === 1).map((o) => o.option_key).sort();
      correctAnswer = cKeys;
      const sKeys = Array.isArray(parsedAns) ? [...parsedAns].sort() : [];
      isCorrect = sKeys.length === cKeys.length && sKeys.every((k, i) => k === cKeys[i]);
    } else {
      // pgk_kategori & menjodohkan
      const cMap: Record<string, string> = {};
      opts.forEach((o) => {
        cMap[o.option_key] = (o.correct_category ?? '').trim();
      });
      correctAnswer = cMap;
      const aMap = (parsedAns ?? {}) as Record<string, string>;
      isCorrect = opts.every((o) => String(aMap[o.option_key] ?? '').trim() === (o.correct_category ?? '').trim());
    }

    res.json({
      isCorrect,
      correctAnswer,
      explanation: q.explanation,
    });
  });

  router.post('/sessions/:id/submit', requireAuth, requireRole('siswa'), (req: AuthenticatedRequest, res) => {
    const sessionId = Number(req.params.id);
    const studentId = req.authUser!.student_id!;
    const session = db
      .prepare('SELECT id FROM exam_sessions WHERE id = ? AND student_id = ?')
      .get(sessionId, studentId) as { id: number } | undefined;

    if (!session) {
      res.status(404).json({ error: 'Sesi ujian tidak ditemukan.' });
      return;
    }

    const graded = gradeAndFinalizeSession(sessionId);
    logActivity(req.authUser!.id, 'siswa', 'SUBMIT_EXAM', 'exam_result', graded.resultId, `Menyelesaikan ujian dengan nilai ${graded.finalScore}`);
    res.json(graded);
  });

  // ==========================
  // EXAM RESULT & DISCUSSION
  // ==========================
  router.get('/results/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const resultId = Number(req.params.id);
    const result = db
      .prepare(
        `SELECT er.*, ep.title AS package_title, ep.mode, ep.show_discussion, ep.end_at, ep.min_score,
                COALESCE(subj.name, 'Terpadu (BIN & MAT)') AS subject_name,
                es.started_at, es.submitted_at, es.duration_seconds, es.question_order_json,
                u.full_name AS student_name, s.nisn, c.name AS class_name
         FROM exam_results er
         JOIN exam_packages ep ON ep.id = er.package_id
         JOIN exam_sessions es ON es.id = er.session_id
         JOIN students s ON s.id = er.student_id
         JOIN users u ON u.id = s.user_id
         JOIN classes c ON c.id = s.class_id
         LEFT JOIN subjects subj ON subj.id = ep.subject_id
         WHERE er.id = ?`
      )
      .get(resultId) as
      | (Record<string, unknown> & {
          student_id: number;
          show_discussion: string;
          end_at: string | null;
          competency_breakdown_json: string;
          question_order_json: string;
        })
      | undefined;

    if (!result) {
      res.status(404).json({ error: 'Hasil ujian tidak ditemukan.' });
      return;
    }

    const user = req.authUser!;
    if (user.role === 'siswa' && result.student_id !== user.student_id) {
      res.status(403).json({ error: 'Anda hanya dapat melihat hasil milik sendiri.' });
      return;
    }
    if (user.role === 'orang_tua' && result.student_id !== user.child_student_id) {
      res.status(403).json({ error: 'Anda hanya dapat melihat hasil anak Anda.' });
      return;
    }

    const canShowDiscussion =
      user.role === 'admin' ||
      user.role === 'guru' ||
      result.show_discussion === 'immediate' ||
      result.show_discussion === 'after_exam' ||
      (result.show_discussion === 'after_end' &&
        (!result.end_at || new Date(result.end_at).getTime() <= Date.now()));

    let discussions: unknown[] = [];
    if (canShowDiscussion) {
      const qOrder = JSON.parse(result.question_order_json || '[]') as number[];
      const discRows = db
        .prepare(
          `SELECT ad.*, qb.question_text, qb.question_type, qb.competency,
                  st.title AS stimulus_title, st.content AS stimulus_content, st.table_json AS stimulus_table_json, st.image_url AS stimulus_image_url
           FROM answer_discussions ad
           JOIN question_bank qb ON qb.id = ad.question_id
           LEFT JOIN stimuli st ON st.id = qb.stimulus_id
           WHERE ad.result_id = ?`
        )
        .all(resultId) as Array<Record<string, unknown> & { question_id: number }>;

      const discMap = new Map(discRows.map((d) => [d.question_id, d]));
      discussions = qOrder
        .map((qId, idx) => {
          const d = discMap.get(qId);
          if (!d) return null;
          const opts = db
            .prepare('SELECT option_key, option_text, category_label, is_correct, correct_category FROM question_options WHERE question_id = ? ORDER BY sort_order ASC')
            .all(qId);
          return {
            number: idx + 1,
            ...d,
            student_answer: JSON.parse(String(d.student_answer_json || 'null')),
            correct_answer: JSON.parse(String(d.correct_answer_json || 'null')),
            stimulus_table: d.stimulus_table_json ? JSON.parse(String(d.stimulus_table_json)) : null,
            options: opts,
          };
        })
        .filter(Boolean);
    }

    res.json({
      result: {
        ...result,
        competency_breakdown: JSON.parse(result.competency_breakdown_json || '[]'),
      },
      canShowDiscussion,
      discussions,
    });
  });

  // ==========================
  // QUESTION BANK (GURU & ADMIN)
  // ==========================
  router.get('/questions', requireAuth, requireRole('admin', 'guru'), (req, res) => {
    const { subjectId, materialId, type, difficulty, cognitive, status, search } = req.query as Record<
      string,
      string | undefined
    >;

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (subjectId && subjectId !== 'all') {
      conditions.push('qb.subject_id = ?');
      params.push(Number(subjectId));
    }
    if (materialId && materialId !== 'all') {
      conditions.push('qb.material_id = ?');
      params.push(Number(materialId));
    }
    if (type && type !== 'all') {
      conditions.push('qb.question_type = ?');
      params.push(type);
    }
    if (difficulty && difficulty !== 'all') {
      conditions.push('qb.difficulty = ?');
      params.push(difficulty);
    }
    if (cognitive && cognitive !== 'all') {
      conditions.push('qb.cognitive_level = ?');
      params.push(cognitive);
    }
    if (status && status !== 'all') {
      conditions.push('qb.status = ?');
      params.push(status);
    }
    if (search && search.trim()) {
      conditions.push('(qb.question_text LIKE ? OR qb.code LIKE ? OR qb.competency LIKE ?)');
      const like = `%${search.trim()}%`;
      params.push(like, like, like);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const rows = db
      .prepare(
        `SELECT qb.*, s.name AS subject_name, s.code AS subject_code,
                m.name AS material_name, u.full_name AS creator_name,
                st.title AS stimulus_title, st.stimulus_type, st.content AS stimulus_content,
                st.table_json AS stimulus_table_json, st.image_url AS stimulus_image_url
         FROM question_bank qb
         JOIN subjects s ON s.id = qb.subject_id
         JOIN materials m ON m.id = qb.material_id
         LEFT JOIN users u ON u.id = qb.created_by
         LEFT JOIN stimuli st ON st.id = qb.stimulus_id
         ${whereClause}
         ORDER BY qb.id DESC`
      )
      .all(...params) as Array<Record<string, unknown> & { id: number }>;

    const getOpts = db.prepare(
      'SELECT * FROM question_options WHERE question_id = ? ORDER BY sort_order ASC, id ASC'
    );

    const enriched = rows.map((r) => ({
      ...r,
      stimulus_table: r.stimulus_table_json ? JSON.parse(String(r.stimulus_table_json)) : null,
      options: getOpts.all(r.id),
    }));

    res.json({ questions: enriched });
  });

  router.post(
    '/upload/stimulus-image',
    requireAuth,
    requireRole('admin', 'guru'),
    imageUpload.single('image'),
    (req, res) => {
      if (!req.file) {
        res.status(400).json({ error: 'File gambar tidak valid (gunakan PNG/JPG/WEBP maks 3MB).' });
        return;
      }
      res.json({ imageUrl: `/uploads/${req.file.filename}` });
    }
  );

  router.post('/questions', requireAuth, requireRole('admin', 'guru'), (req: AuthenticatedRequest, res) => {
    const body = req.body as {
      subject_id: number;
      material_id: number;
      submaterial?: string;
      competency: string;
      question_type: 'pg' | 'pgk_multi' | 'pgk_kategori' | 'menjodohkan';
      difficulty: 'mudah' | 'sedang' | 'sulit';
      cognitive_level: 'L1_pemahaman' | 'L2_penerapan' | 'L3_penalaran';
      stimulus_id?: number | null;
      new_stimulus?: {
        title: string;
        stimulus_type: 'text' | 'table' | 'image' | 'mixed';
        content: string;
        image_url?: string | null;
      } | null;
      question_text: string;
      explanation: string;
      source?: string;
      status?: 'draft' | 'aktif' | 'arsip';
      weight?: number;
      options: Array<{
        option_key: string;
        option_text: string;
        category_label?: string;
        is_correct: boolean;
        correct_category?: string;
      }>;
    };

    if (!body.subject_id || !body.material_id || !body.question_text?.trim() || !Array.isArray(body.options) || body.options.length < 2) {
      res.status(400).json({ error: 'Lengkapi mata pelajaran, materi, pertanyaan, dan minimal 2 pilihan jawaban.' });
      return;
    }

    const subj = db.prepare('SELECT code FROM subjects WHERE id = ?').get(body.subject_id) as { code: string } | undefined;
    if (!subj) {
      res.status(400).json({ error: 'Mata pelajaran tidak valid.' });
      return;
    }

    const tx = db.transaction(() => {
      let stimId = body.stimulus_id ?? null;
      if (body.new_stimulus && (body.new_stimulus.content?.trim() || body.new_stimulus.image_url)) {
        const sRes = db
          .prepare(
            `INSERT INTO stimuli (subject_id, title, stimulus_type, content, image_url, created_by)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(
            body.subject_id,
            body.new_stimulus.title?.trim() || 'Stimulus Soal',
            body.new_stimulus.stimulus_type || (body.new_stimulus.image_url ? 'image' : 'text'),
            body.new_stimulus.content?.trim() || '',
            body.new_stimulus.image_url || null,
            req.authUser!.id
          );
        stimId = Number(sRes.lastInsertRowid);
      }

      const code = `${subj.code}-${Date.now().toString().slice(-5)}`;
      const qRes = db
        .prepare(
          `INSERT INTO question_bank
            (code, subject_id, material_id, submaterial, competency, question_type, difficulty, cognitive_level, stimulus_id, question_text, explanation, source, status, weight, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          code,
          body.subject_id,
          body.material_id,
          body.submaterial?.trim() || '',
          body.competency?.trim() || 'Kompetensi Kelas 6 SD/MI',
          body.question_type,
          body.difficulty || 'sedang',
          body.cognitive_level || 'L2_penerapan',
          stimId,
          body.question_text.trim(),
          body.explanation?.trim() || 'Pembahasan belum ditambahkan.',
          body.source?.trim() || req.authUser!.full_name,
          body.status || 'aktif',
          body.weight || 1,
          req.authUser!.id
        );

      const qId = Number(qRes.lastInsertRowid);
      const insOpt = db.prepare(
        `INSERT INTO question_options (question_id, option_key, option_text, category_label, is_correct, correct_category, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      );
      body.options.forEach((opt, idx) => {
        insOpt.run(
          qId,
          opt.option_key,
          opt.option_text.trim(),
          opt.category_label || 'Benar|Salah',
          opt.is_correct ? 1 : 0,
          opt.correct_category ?? null,
          idx + 1
        );
      });

      return qId;
    });

    const qId = tx();
    logActivity(req.authUser!.id, req.authUser!.role, 'CREATE_QUESTION', 'question', qId, `Menambahkan soal baru #${qId}`);
    res.json({ id: qId });
  });

  router.put('/questions/:id', requireAuth, requireRole('admin', 'guru'), (req: AuthenticatedRequest, res) => {
    const qId = Number(req.params.id);
    const existing = db.prepare('SELECT id, created_by FROM question_bank WHERE id = ?').get(qId) as
      | { id: number; created_by: number | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Soal tidak ditemukan.' });
      return;
    }

    if (req.authUser!.role === 'guru' && existing.created_by !== null && existing.created_by !== req.authUser!.id) {
      // Check if creator is another teacher or admin
      const creator = db.prepare('SELECT role FROM users WHERE id = ?').get(existing.created_by) as { role: string } | undefined;
      if (creator?.role === 'admin') {
        res.status(403).json({ error: 'Guru tidak dapat mengubah soal milik Admin tanpa izin.' });
        return;
      }
    }

    const body = req.body as {
      subject_id: number;
      material_id: number;
      submaterial?: string;
      competency: string;
      question_type: 'pg' | 'pgk_multi' | 'pgk_kategori' | 'menjodohkan';
      difficulty: 'mudah' | 'sedang' | 'sulit';
      cognitive_level: 'L1_pemahaman' | 'L2_penerapan' | 'L3_penalaran';
      stimulus_id?: number | null;
      question_text: string;
      explanation: string;
      status: 'draft' | 'aktif' | 'arsip';
      weight?: number;
      options: Array<{
        option_key: string;
        option_text: string;
        category_label?: string;
        is_correct: boolean;
        correct_category?: string;
      }>;
    };

    const tx = db.transaction(() => {
      db.prepare(
        `UPDATE question_bank
         SET subject_id = ?, material_id = ?, submaterial = ?, competency = ?, question_type = ?,
             difficulty = ?, cognitive_level = ?, stimulus_id = ?, question_text = ?, explanation = ?,
             status = ?, weight = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        body.subject_id,
        body.material_id,
        body.submaterial || '',
        body.competency,
        body.question_type,
        body.difficulty,
        body.cognitive_level,
        body.stimulus_id ?? null,
        body.question_text.trim(),
        body.explanation.trim(),
        body.status,
        body.weight || 1,
        qId
      );

      db.prepare('DELETE FROM question_options WHERE question_id = ?').run(qId);
      const insOpt = db.prepare(
        `INSERT INTO question_options (question_id, option_key, option_text, category_label, is_correct, correct_category, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      );
      body.options.forEach((opt, idx) => {
        insOpt.run(
          qId,
          opt.option_key,
          opt.option_text.trim(),
          opt.category_label || 'Benar|Salah',
          opt.is_correct ? 1 : 0,
          opt.correct_category ?? null,
          idx + 1
        );
      });
    });

    tx();
    logActivity(req.authUser!.id, req.authUser!.role, 'UPDATE_QUESTION', 'question', qId, `Memperbarui soal #${qId}`);
    res.json({ ok: true });
  });

  router.post('/questions/:id/approve', requireAuth, requireRole('admin', 'guru'), (req: AuthenticatedRequest, res) => {
    const qId = Number(req.params.id);
    db.prepare("UPDATE question_bank SET status = 'aktif', updated_at = datetime('now') WHERE id = ?").run(qId);
    logActivity(req.authUser!.id, req.authUser!.role, 'APPROVE_QUESTION', 'question', qId, `Mengaktifkan soal #${qId} setelah peninjauan`);
    res.json({ ok: true });
  });

  router.post('/questions/:id/duplicate', requireAuth, requireRole('admin', 'guru'), (req: AuthenticatedRequest, res) => {
    const qId = Number(req.params.id);
    const q = db.prepare('SELECT * FROM question_bank WHERE id = ?').get(qId) as Record<string, unknown> | undefined;
    if (!q) {
      res.status(404).json({ error: 'Soal tidak ditemukan.' });
      return;
    }
    const opts = db.prepare('SELECT * FROM question_options WHERE question_id = ? ORDER BY sort_order ASC').all(qId) as Array<Record<string, unknown>>;

    const tx = db.transaction(() => {
      const newCode = `${q.code}-COPY-${Date.now().toString().slice(-4)}`;
      const r = db
        .prepare(
          `INSERT INTO question_bank
            (code, subject_id, material_id, submaterial, competency, question_type, difficulty, cognitive_level, stimulus_id, question_text, explanation, source, status, weight, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)`
        )
        .run(
          newCode,
          q.subject_id,
          q.material_id,
          q.submaterial,
          q.competency,
          q.question_type,
          q.difficulty,
          q.cognitive_level,
          q.stimulus_id,
          `${q.question_text} (Salinan)`,
          q.explanation,
          q.source,
          q.weight,
          req.authUser!.id
        );
      const newId = Number(r.lastInsertRowid);
      const insOpt = db.prepare(
        `INSERT INTO question_options (question_id, option_key, option_text, category_label, is_correct, correct_category, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      );
      opts.forEach((o) => {
        insOpt.run(newId, o.option_key, o.option_text, o.category_label, o.is_correct, o.correct_category, o.sort_order);
      });
      return newId;
    });

    const newId = tx();
    res.json({ id: newId });
  });

  router.delete('/questions/:id', requireAuth, requireRole('admin', 'guru'), (req: AuthenticatedRequest, res) => {
    const qId = Number(req.params.id);
    const usedCount = (
      db.prepare('SELECT COUNT(*) AS cnt FROM student_answers WHERE question_id = ?').get(qId) as { cnt: number }
    ).cnt;
    if (usedCount > 0) {
      db.prepare("UPDATE question_bank SET status = 'arsip', updated_at = datetime('now') WHERE id = ?").run(qId);
      res.json({ archived: true, message: 'Soal sudah memiliki riwayat jawaban siswa sehingga diarsipkan.' });
      return;
    }
    db.prepare('DELETE FROM question_bank WHERE id = ?').run(qId);
    res.json({ deleted: true });
  });

  // ==========================
  // IMPORT & EXPORT EXCEL / CSV
  // ==========================
  router.get('/questions/template', requireAuth, requireRole('admin', 'guru'), (req, res) => {
    const format = req.query.format === 'csv' ? 'csv' : 'xlsx';
    const sampleRows = [
      {
        'Mata pelajaran': 'Bahasa Indonesia',
        Materi: 'Informasi Tersurat & Penting',
        'Bentuk soal': 'pg',
        Pertanyaan: 'Mengapa siswa kelas 6 membawa botol minum isi ulang ke sekolah?',
        Stimulus: 'Setiap siswa kelas 6 dihimbau membawa botol minum isi ulang untuk mengurangi sampah plastik sekali pakai.',
        'Pilihan A': 'Agar lebih berat dibawa',
        'Pilihan B': 'Untuk mengurangi sampah plastik sekali pakai',
        'Pilihan C': 'Karena botol kaca dilarang',
        'Pilihan D': 'Agar mendapat hadiah dari koperasi',
        'Kunci jawaban': 'B',
        Pembahasan: 'Berdasarkan teks stimulus, membawa botol minum isi ulang bertujuan mengurangi sampah plastik sekali pakai.',
        'Tingkat kesulitan': 'mudah',
        'Level kognitif': 'L1_pemahaman',
      },
      {
        'Mata pelajaran': 'Matematika',
        Materi: 'Pecahan, Desimal & Persen',
        'Bentuk soal': 'pgk_multi',
        Pertanyaan: 'Pilih dua pecahan yang senilai dengan 1/2!',
        Stimulus: '',
        'Pilihan A': '2/4',
        'Pilihan B': '3/5',
        'Pilihan C': '4/8',
        'Pilihan D': '5/12',
        'Kunci jawaban': 'A,C',
        Pembahasan: '1/2 dikali 2/2 = 2/4, dan dikali 4/4 = 4/8.',
        'Tingkat kesulitan': 'sedang',
        'Level kognitif': 'L2_penerapan',
      },
      {
        'Mata pelajaran': 'Matematika',
        Materi: 'Faktor, KPK & FPB',
        'Bentuk soal': 'pgk_kategori',
        Pertanyaan: 'Tentukan Benar atau Salah untuk pernyataan tentang bilangan 12 berikut!',
        Stimulus: '',
        'Pilihan A': '12 merupakan kelipatan dari 4',
        'Pilihan B': '12 merupakan bilangan prima',
        'Pilihan C': 'Faktor dari 12 antara lain 1, 2, 3, 4, 6, dan 12',
        'Pilihan D': '',
        'Kunci jawaban': 'A:Benar;B:Salah;C:Benar',
        Pembahasan: '12 kelipatan 4 (Benar). 12 bukan bilangan prima karena punya lebih dari 2 faktor (Salah). Faktor 12 adalah 1,2,3,4,6,12 (Benar).',
        'Tingkat kesulitan': 'sedang',
        'Level kognitif': 'L2_penerapan',
      },
      {
        'Mata pelajaran': 'Matematika',
        Materi: 'Pecahan, Desimal & Persen',
        'Bentuk soal': 'menjodohkan',
        Pertanyaan: 'Pasangkan pecahan di kolom kiri dengan bentuk persen atau desimal yang senilai!',
        Stimulus: '',
        'Pilihan A': '1/2',
        'Pilihan B': '1/4',
        'Pilihan C': '3/4',
        'Pilihan D': '1/5',
        'Kunci jawaban': 'A:50%;B:25%;C:0,75;D:20%',
        Pembahasan: '1/2 = 50%, 1/4 = 25%, 3/4 = 0,75, dan 1/5 = 20%.',
        'Tingkat kesulitan': 'sedang',
        'Level kognitif': 'L2_penerapan',
      },
    ];

    const ws = XLSX.utils.json_to_sheet(sampleRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template Soal TKA');

    if (format === 'csv') {
      const csv = XLSX.utils.sheet_to_csv(ws);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="template_impor_soal_tka6.csv"');
      res.send(csv);
    } else {
      const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="template_impor_soal_tka6.xlsx"');
      res.send(buf);
    }
  });

  router.post(
    '/questions/import/preview',
    requireAuth,
    requireRole('admin', 'guru'),
    spreadsheetUpload.single('file'),
    (req, res) => {
      if (!req.file) {
        res.status(400).json({ error: 'Unggah file Excel (.xlsx) atau CSV (.csv).' });
        return;
      }

      try {
        const wb = XLSX.read(req.file.buffer, { type: 'buffer' });
        const sheetName = wb.SheetNames[0];
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sheetName], { defval: '' });

        const subjects = db.prepare('SELECT * FROM subjects').all() as Array<{ id: number; name: string; code: string }>;
        const materials = db.prepare('SELECT * FROM materials').all() as Array<{ id: number; subject_id: number; name: string }>;
        const existingTexts = new Set(
          (db.prepare('SELECT LOWER(TRIM(question_text)) AS qt FROM question_bank').all() as Array<{ qt: string }>).map(
            (r) => r.qt
          )
        );

        const validRows: unknown[] = [];
        const errors: Array<{ row: number; reason: string }> = [];

        rows.forEach((raw, index) => {
          const rowNum = index + 2;
          const mapelStr = String(raw['Mata pelajaran'] ?? '').trim();
          const materiStr = String(raw['Materi'] ?? '').trim();
          const bentukStr = String(raw['Bentuk soal'] ?? 'pg').trim().toLowerCase();
          const questionText = String(raw['Pertanyaan'] ?? '').trim();
          const stimulus = String(raw['Stimulus'] ?? '').trim();
          const optA = String(raw['Pilihan A'] ?? '').trim();
          const optB = String(raw['Pilihan B'] ?? '').trim();
          const optC = String(raw['Pilihan C'] ?? '').trim();
          const optD = String(raw['Pilihan D'] ?? '').trim();
          const kunci = String(raw['Kunci jawaban'] ?? '').trim();
          const pembahasan = String(raw['Pembahasan'] ?? '').trim();
          const kesulitan = String(raw['Tingkat kesulitan'] ?? 'sedang').trim().toLowerCase();
          const kognitif = String(raw['Level kognitif'] ?? 'L2_penerapan').trim();

          if (!mapelStr || !questionText || !kunci || !optA || !optB) {
            errors.push({ row: rowNum, reason: 'Kolom wajib (Mata pelajaran, Pertanyaan, Pilihan A/B, atau Kunci jawaban) kosong.' });
            return;
          }

          if (existingTexts.has(questionText.toLowerCase())) {
            errors.push({ row: rowNum, reason: 'Soal duplikat (pertanyaan sudah ada di Bank Soal).' });
            return;
          }

          const subj = subjects.find(
            (s) => s.name.toLowerCase() === mapelStr.toLowerCase() || s.code.toLowerCase() === mapelStr.toLowerCase()
          );
          if (!subj) {
            errors.push({ row: rowNum, reason: `Mata pelajaran "${mapelStr}" tidak dikenali (gunakan Bahasa Indonesia atau Matematika).` });
            return;
          }

          const mat =
            materials.find((m) => m.subject_id === subj.id && m.name.toLowerCase().includes(materiStr.toLowerCase())) ??
            materials.find((m) => m.subject_id === subj.id);

          if (!mat) {
            errors.push({ row: rowNum, reason: `Materi untuk ${subj.name} tidak ditemukan.` });
            return;
          }

          if (!['pg', 'pgk_multi', 'pgk_kategori', 'menjodohkan'].includes(bentukStr)) {
            errors.push({
              row: rowNum,
              reason: `Bentuk soal "${bentukStr}" harus pg, pgk_multi, pgk_kategori, atau menjodohkan.`,
            });
            return;
          }

          validRows.push({
            subject_id: subj.id,
            subject_name: subj.name,
            material_id: mat.id,
            material_name: mat.name,
            question_type: bentukStr,
            question_text: questionText,
            stimulus,
            options: { A: optA, B: optB, C: optC, D: optD },
            answer_key: kunci,
            explanation: pembahasan || 'Pembahasan sesuai materi.',
            difficulty: ['mudah', 'sedang', 'sulit'].includes(kesulitan) ? kesulitan : 'sedang',
            cognitive_level: ['L1_pemahaman', 'L2_penerapan', 'L3_penalaran'].includes(kognitif)
              ? kognitif
              : 'L2_penerapan',
          });
        });

        res.json({
          totalRows: rows.length,
          validCount: validRows.length,
          errorCount: errors.length,
          validRows,
          errors,
        });
      } catch {
        res.status(400).json({ error: 'Gagal membaca file Excel/CSV. Pastikan format sesuai template.' });
      }
    }
  );

  router.post('/questions/import/confirm', requireAuth, requireRole('admin', 'guru'), (req: AuthenticatedRequest, res) => {
    const { rows } = req.body as {
      rows?: Array<{
        subject_id: number;
        material_id: number;
        material_name: string;
        question_type: 'pg' | 'pgk_multi' | 'pgk_kategori' | 'menjodohkan';
        question_text: string;
        stimulus?: string;
        options: { A: string; B: string; C?: string; D?: string };
        answer_key: string;
        explanation: string;
        difficulty: string;
        cognitive_level: string;
      }>;
    };

    if (!Array.isArray(rows) || rows.length === 0) {
      res.status(400).json({ error: 'Tidak ada baris valid untuk diimpor.' });
      return;
    }

    let inserted = 0;
    const tx = db.transaction(() => {
      for (const r of rows) {
        let stimId: number | null = null;
        if (r.stimulus && r.stimulus.trim()) {
          const stRes = db
            .prepare("INSERT INTO stimuli (subject_id, title, stimulus_type, content, created_by) VALUES (?, ?, 'text', ?, ?)")
            .run(r.subject_id, 'Stimulus Impor', r.stimulus.trim(), req.authUser!.id);
          stimId = Number(stRes.lastInsertRowid);
        }

        const code = `IMP-${Date.now().toString().slice(-5)}-${inserted + 1}`;
        const qRes = db
          .prepare(
            `INSERT INTO question_bank
              (code, subject_id, material_id, submaterial, competency, question_type, difficulty, cognitive_level, stimulus_id, question_text, explanation, source, status, created_by)
             VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, 'Impor Excel/CSV', 'aktif', ?)`
          )
          .run(
            code,
            r.subject_id,
            r.material_id,
            r.material_name,
            r.question_type,
            r.difficulty,
            r.cognitive_level,
            stimId,
            r.question_text,
            r.explanation,
            req.authUser!.id
          );
        const qId = Number(qRes.lastInsertRowid);

        const optEntries = Object.entries(r.options).filter(([, val]) => val && String(val).trim() !== '');
        const insOpt = db.prepare(
          `INSERT INTO question_options (question_id, option_key, option_text, category_label, is_correct, correct_category, sort_order)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        );

        if (r.question_type === 'pg' || r.question_type === 'pgk_multi') {
          const correctSet = new Set(
            r.answer_key
              .split(',')
              .map((k) => k.trim().toUpperCase())
              .filter(Boolean)
          );
          optEntries.forEach(([key, text], idx) => {
            insOpt.run(qId, key, String(text).trim(), 'Benar|Salah', correctSet.has(key) ? 1 : 0, null, idx + 1);
          });
        } else if (r.question_type === 'menjodohkan') {
          // Format A:Pasangan A;B:Pasangan B
          const catMap = new Map<string, string>();
          r.answer_key.split(';').forEach((pair) => {
            const sepIdx = pair.indexOf(':');
            if (sepIdx > 0) {
              const k = pair.slice(0, sepIdx).trim().toUpperCase();
              const v = pair.slice(sepIdx + 1).trim();
              if (k && v) catMap.set(k, v);
            }
          });
          optEntries.forEach(([key, text], idx) => {
            const pairVal = catMap.get(key) ?? '';
            insOpt.run(qId, key, String(text).trim(), 'Menjodohkan', 1, pairVal, idx + 1);
          });
        } else {
          // Format A:Benar;B:Salah
          const catMap = new Map<string, string>();
          r.answer_key.split(';').forEach((pair) => {
            const [k, v] = pair.split(':').map((x) => x.trim());
            if (k && v) catMap.set(k.toUpperCase(), v);
          });
          optEntries.forEach(([key, text], idx) => {
            const cat = catMap.get(key) ?? 'Benar';
            insOpt.run(qId, key, String(text).trim(), 'Benar|Salah', cat === 'Benar' ? 1 : 0, cat, idx + 1);
          });
        }
        inserted += 1;
      }
    });

    tx();
    logActivity(req.authUser!.id, req.authUser!.role, 'IMPORT_QUESTIONS', 'question_bank', null, `Mengimpor ${inserted} soal dari file.`);
    res.json({ inserted });
  });

  router.get('/questions/export', requireAuth, requireRole('admin', 'guru'), (_req, res) => {
    const rows = db
      .prepare(
        `SELECT qb.id, qb.code, s.name AS subject_name, m.name AS material_name, qb.question_type,
                qb.difficulty, qb.cognitive_level, qb.question_text, qb.explanation, qb.status,
                st.content AS stimulus_content
         FROM question_bank qb
         JOIN subjects s ON s.id = qb.subject_id
         JOIN materials m ON m.id = qb.material_id
         LEFT JOIN stimuli st ON st.id = qb.stimulus_id
         ORDER BY qb.id ASC`
      )
      .all() as Array<Record<string, unknown> & { id: number; question_type: string }>;

    const getOpts = db.prepare('SELECT * FROM question_options WHERE question_id = ? ORDER BY sort_order ASC');
    const sheetData = rows.map((r) => {
      const opts = getOpts.all(r.id) as Array<{
        option_key: string;
        option_text: string;
        is_correct: number;
        correct_category: string | null;
      }>;
      const optMap: Record<string, string> = {};
      opts.forEach((o) => {
        optMap[o.option_key] = o.option_text;
      });
      const keyStr =
        r.question_type === 'pgk_kategori' || r.question_type === 'menjodohkan'
          ? opts.map((o) => `${o.option_key}:${o.correct_category ?? ''}`).join(';')
          : opts
              .filter((o) => o.is_correct === 1)
              .map((o) => o.option_key)
              .join(',');

      return {
        Kode: r.code,
        'Mata pelajaran': r.subject_name,
        Materi: r.material_name,
        'Bentuk soal': r.question_type,
        Pertanyaan: r.question_text,
        Stimulus: r.stimulus_content || '',
        'Pilihan A': optMap['A'] || '',
        'Pilihan B': optMap['B'] || '',
        'Pilihan C': optMap['C'] || '',
        'Pilihan D': optMap['D'] || '',
        'Kunci jawaban': keyStr,
        Pembahasan: r.explanation,
        'Tingkat kesulitan': r.difficulty,
        'Level kognitif': r.cognitive_level,
        Status: r.status,
      };
    });

    const ws = XLSX.utils.json_to_sheet(sheetData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Bank Soal TKA 6');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="bank_soal_tka_smart_class_6.xlsx"');
    res.send(buf);
  });

  // ==========================
  // AI QUESTION GENERATOR (DRAFT ONLY!)
  // ==========================
  router.post('/ai/generate-questions', requireAuth, requireRole('admin', 'guru'), async (req: AuthenticatedRequest, res) => {
    try {
      const { subjectId, materialId, submaterial, competency, count, questionType, difficulty, cognitiveLevel, contextHint } =
        req.body as {
          subjectId: number;
          materialId: number;
          submaterial?: string;
          competency?: string;
          count?: number;
          questionType: 'pg' | 'pgk_multi' | 'pgk_kategori' | 'menjodohkan';
          difficulty: 'mudah' | 'sedang' | 'sulit';
          cognitiveLevel: 'L1_pemahaman' | 'L2_penerapan' | 'L3_penalaran';
          contextHint?: string;
        };

      const subj = db.prepare('SELECT * FROM subjects WHERE id = ?').get(subjectId) as
        | { id: number; name: string; code: string }
        | undefined;
      const mat = db.prepare('SELECT * FROM materials WHERE id = ?').get(materialId) as
        | { id: number; name: string; competency: string }
        | undefined;

      if (!subj || !mat) {
        res.status(400).json({ error: 'Mata pelajaran dan materi wajib dipilih.' });
        return;
      }

      const generated = await generateQuestionsWithAI({
        subjectName: subj.name,
        materialName: mat.name,
        submaterial: submaterial || '',
        competency: competency || mat.competency,
        count: count || 2,
        questionType: questionType || 'pg',
        difficulty: difficulty || 'sedang',
        cognitiveLevel: cognitiveLevel || 'L2_penerapan',
        contextHint,
      });

      const createdIds: number[] = [];
      const tx = db.transaction(() => {
        for (const item of generated) {
          let stimId: number | null = null;
          if (item.stimulusContent && item.stimulusContent.trim().length > 10) {
            const stRes = db
              .prepare("INSERT INTO stimuli (subject_id, title, stimulus_type, content, created_by) VALUES (?, ?, 'text', ?, ?)")
              .run(subj.id, item.stimulusTitle || `Stimulus AI (${mat.name})`, item.stimulusContent.trim(), req.authUser!.id);
            stimId = Number(stRes.lastInsertRowid);
          }

          const code = `AI-${subj.code}-${Date.now().toString().slice(-4)}-${createdIds.length + 1}`;
          // ALWAYS save as 'draft' with is_ai_generated = 1!
          const qRes = db
            .prepare(
              `INSERT INTO question_bank
                (code, subject_id, material_id, submaterial, competency, question_type, difficulty, cognitive_level, stimulus_id, question_text, explanation, source, status, is_ai_generated, created_by)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'AI Pembuat Soal (Draft - Menunggu Review Guru)', 'draft', 1, ?)`
            )
            .run(
              code,
              subj.id,
              mat.id,
              submaterial || '',
              item.competency || mat.competency,
              questionType || 'pg',
              difficulty || 'sedang',
              cognitiveLevel || 'L2_penerapan',
              stimId,
              item.questionText,
              item.explanation,
              req.authUser!.id
            );

          const qId = Number(qRes.lastInsertRowid);
          createdIds.push(qId);

          const insOpt = db.prepare(
            `INSERT INTO question_options (question_id, option_key, option_text, category_label, is_correct, correct_category, sort_order)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          );
          (item.options || []).forEach((opt, idx) => {
            const corrCat =
              questionType === 'pgk_kategori'
                ? opt.correctCategory === 'Salah'
                  ? 'Salah'
                  : 'Benar'
                : questionType === 'menjodohkan'
                  ? opt.correctCategory?.trim() || `Pasangan ${idx + 1}`
                  : null;
            const catLabel = questionType === 'menjodohkan' ? 'Menjodohkan' : 'Benar|Salah';
            const isCorr = questionType === 'menjodohkan' ? 1 : opt.isCorrect ? 1 : 0;
            insOpt.run(qId, opt.key || String.fromCharCode(65 + idx), opt.text, catLabel, isCorr, corrCat, idx + 1);
          });
        }
      });

      tx();
      logActivity(
        req.authUser!.id,
        req.authUser!.role,
        'AI_GENERATE_QUESTIONS',
        'question_bank',
        createdIds.join(','),
        `Membuat ${createdIds.length} draf soal AI pada materi ${mat.name}`
      );
      res.json({ createdIds, count: createdIds.length });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal membuat soal dengan AI.';
      console.error('AI Generate Error:', err);
      res.status(500).json({ error: msg });
    }
  });

  // ==========================
  // EXAM PACKAGES (GURU & ADMIN)
  // ==========================
  router.get('/packages', requireAuth, requireRole('admin', 'guru'), (_req, res) => {
    const packages = db
      .prepare(
        `SELECT ep.*, COALESCE(subj.name, 'Terpadu (BIN & MAT)') AS subject_name,
                c.name AS class_name, u.full_name AS creator_name,
                (SELECT COUNT(*) FROM exam_questions eq WHERE eq.package_id = ep.id) AS actual_question_count,
                (SELECT COUNT(*) FROM exam_results er WHERE er.package_id = ep.id) AS completed_count
         FROM exam_packages ep
         LEFT JOIN subjects subj ON subj.id = ep.subject_id
         LEFT JOIN classes c ON c.id = ep.class_id
         LEFT JOIN users u ON u.id = ep.created_by
         ORDER BY ep.id DESC`
      )
      .all();
    res.json({ packages });
  });

  router.get('/packages/:id', requireAuth, requireRole('admin', 'guru'), (req, res) => {
    const pkgId = Number(req.params.id);
    const pkg = db
      .prepare(
        `SELECT ep.*, COALESCE(subj.name, 'Terpadu (BIN & MAT)') AS subject_name
         FROM exam_packages ep
         LEFT JOIN subjects subj ON subj.id = ep.subject_id
         WHERE ep.id = ?`
      )
      .get(pkgId);
    if (!pkg) {
      res.status(404).json({ error: 'Paket ujian tidak ditemukan.' });
      return;
    }

    const questions = db
      .prepare(
        `SELECT eq.sort_order, eq.points, qb.*, m.name AS material_name, s.name AS subject_name
         FROM exam_questions eq
         JOIN question_bank qb ON qb.id = eq.question_id
         JOIN materials m ON m.id = qb.material_id
         JOIN subjects s ON s.id = qb.subject_id
         WHERE eq.package_id = ?
         ORDER BY eq.sort_order ASC`
      )
      .all(pkgId);

    res.json({ package: pkg, questions });
  });

  router.post('/packages', requireAuth, requireRole('admin', 'guru'), (req: AuthenticatedRequest, res) => {
    const body = req.body as {
      title: string;
      subject_id?: number | null;
      description?: string;
      class_id?: number | null;
      mode: 'latihan' | 'simulasi' | 'ulangan';
      creationMode: 'manual' | 'bank' | 'random' | 'kisi_kisi' | 'remedial';
      question_count: number;
      duration_minutes: number;
      start_at?: string | null;
      end_at?: string | null;
      max_attempts?: number;
      access_code?: string;
      shuffle_questions?: boolean;
      shuffle_options?: boolean;
      show_discussion?: 'immediate' | 'after_exam' | 'after_end';
      min_score?: number;
      status?: 'draft' | 'terjadwal' | 'aktif' | 'selesai';
      questionIds?: number[];
      blueprint?: Array<{ materialId: number; count: number; difficulty?: string }>;
    };

    if (!body.title?.trim()) {
      res.status(400).json({ error: 'Nama paket ujian wajib diisi.' });
      return;
    }

    let chosenIds: number[] = [];

    if (body.creationMode === 'manual' || body.creationMode === 'bank') {
      chosenIds = Array.isArray(body.questionIds) ? body.questionIds.filter((x) => Number.isInteger(x)) : [];
      if (chosenIds.length === 0) {
        res.status(400).json({ error: 'Pilih minimal 1 soal aktif dari Bank Soal.' });
        return;
      }
    } else if (body.creationMode === 'random') {
      const limit = Math.max(1, Number(body.question_count) || 10);
      const rows = (
        body.subject_id
          ? db
              .prepare("SELECT id FROM question_bank WHERE status = 'aktif' AND subject_id = ? ORDER BY RANDOM() LIMIT ?")
              .all(body.subject_id, limit)
          : db.prepare("SELECT id FROM question_bank WHERE status = 'aktif' ORDER BY RANDOM() LIMIT ?").all(limit)
      ) as Array<{ id: number }>;
      chosenIds = rows.map((r) => r.id);
    } else if (body.creationMode === 'kisi_kisi') {
      const blueprint = Array.isArray(body.blueprint) ? body.blueprint : [];
      for (const bp of blueprint) {
        if (!bp.materialId || !bp.count) continue;
        const rows = (
          bp.difficulty && bp.difficulty !== 'all'
            ? db
                .prepare(
                  "SELECT id FROM question_bank WHERE status = 'aktif' AND material_id = ? AND difficulty = ? ORDER BY RANDOM() LIMIT ?"
                )
                .all(bp.materialId, bp.difficulty, bp.count)
            : db
                .prepare("SELECT id FROM question_bank WHERE status = 'aktif' AND material_id = ? ORDER BY RANDOM() LIMIT ?")
                .all(bp.materialId, bp.count)
        ) as Array<{ id: number }>;
        chosenIds.push(...rows.map((r) => r.id));
      }
      chosenIds = Array.from(new Set(chosenIds));
      if (chosenIds.length === 0) {
        res.status(400).json({ error: 'Tidak ditemukan soal aktif yang sesuai dengan kisi-kisi.' });
        return;
      }
    } else if (body.creationMode === 'remedial') {
      // Find materials with lowest average accuracy across students
      const weakMats = db
        .prepare(
          `SELECT qb.material_id, AVG(CASE WHEN sa.is_correct = 1 THEN 1.0 ELSE 0.0 END) AS acc
           FROM student_answers sa
           JOIN question_bank qb ON qb.id = sa.question_id
           GROUP BY qb.material_id
           ORDER BY acc ASC
           LIMIT 3`
        )
        .all() as Array<{ material_id: number; acc: number }>;

      const targetMatIds = weakMats.map((w) => w.material_id);
      const limit = Math.max(1, Number(body.question_count) || 10);
      if (targetMatIds.length > 0) {
        const placeholders = targetMatIds.map(() => '?').join(',');
        const rows = db
          .prepare(
            `SELECT id FROM question_bank
             WHERE status = 'aktif' AND material_id IN (${placeholders})
             ORDER BY RANDOM() LIMIT ?`
          )
          .all(...targetMatIds, limit) as Array<{ id: number }>;
        chosenIds = rows.map((r) => r.id);
      }
      if (chosenIds.length === 0) {
        const fallback = db
          .prepare("SELECT id FROM question_bank WHERE status = 'aktif' ORDER BY RANDOM() LIMIT ?")
          .all(limit) as Array<{ id: number }>;
        chosenIds = fallback.map((r) => r.id);
      }
    }

    const accessCode = (body.access_code?.trim().toUpperCase() || generateAccessCode('TKA')).replace(/\s+/g, '');

    const tx = db.transaction(() => {
      const pkgRes = db
        .prepare(
          `INSERT INTO exam_packages
            (title, subject_id, description, class_id, mode, question_count, duration_minutes, start_at, end_at, max_attempts, access_code, shuffle_questions, shuffle_options, show_discussion, min_score, status, created_by, created_by_role)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          body.title.trim(),
          body.subject_id || null,
          body.description?.trim() || '',
          body.class_id || null,
          body.mode || 'latihan',
          chosenIds.length,
          Number(body.duration_minutes) || 0,
          body.start_at || null,
          body.end_at || null,
          Number(body.max_attempts) || 3,
          accessCode,
          body.shuffle_questions ? 1 : 0,
          body.shuffle_options ? 1 : 0,
          body.show_discussion || 'after_exam',
          Number(body.min_score) || 75,
          body.status || 'aktif',
          req.authUser!.id,
          req.authUser!.role
        );
      const pkgId = Number(pkgRes.lastInsertRowid);
      const insQ = db.prepare('INSERT INTO exam_questions (package_id, question_id, sort_order, points) VALUES (?, ?, ?, 1)');
      chosenIds.forEach((qId, idx) => insQ.run(pkgId, qId, idx + 1));
      return pkgId;
    });

    const pkgId = tx();
    logActivity(req.authUser!.id, req.authUser!.role, 'CREATE_PACKAGE', 'exam_package', pkgId, `Membuat paket "${body.title}" (${chosenIds.length} soal)`);
    res.json({ id: pkgId, accessCode, questionCount: chosenIds.length });
  });

  router.put('/packages/:id', requireAuth, requireRole('admin', 'guru'), (req: AuthenticatedRequest, res) => {
    const pkgId = Number(req.params.id);
    const existing = db.prepare('SELECT id, created_by_role FROM exam_packages WHERE id = ?').get(pkgId) as
      | { id: number; created_by_role: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Paket ujian tidak ditemukan.' });
      return;
    }
    if (req.authUser!.role === 'guru' && existing.created_by_role === 'admin') {
      res.status(403).json({ error: 'Guru tidak boleh mengubah data ujian yang dibuat oleh Admin tanpa izin.' });
      return;
    }

    const body = req.body as {
      title?: string;
      description?: string;
      duration_minutes?: number;
      status?: string;
      show_discussion?: string;
      min_score?: number;
      start_at?: string | null;
      end_at?: string | null;
    };

    db.prepare(
      `UPDATE exam_packages
       SET title = COALESCE(?, title),
           description = COALESCE(?, description),
           duration_minutes = COALESCE(?, duration_minutes),
           status = COALESCE(?, status),
           show_discussion = COALESCE(?, show_discussion),
           min_score = COALESCE(?, min_score),
           start_at = ?,
           end_at = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      body.title?.trim() ?? null,
      body.description?.trim() ?? null,
      body.duration_minutes ?? null,
      body.status ?? null,
      body.show_discussion ?? null,
      body.min_score ?? null,
      body.start_at ?? null,
      body.end_at ?? null,
      pkgId
    );
    logActivity(req.authUser!.id, req.authUser!.role, 'UPDATE_PACKAGE', 'exam_package', pkgId, `Memperbarui paket ujian #${pkgId}`);
    res.json({ ok: true });
  });

  router.delete('/packages/:id', requireAuth, requireRole('admin', 'guru'), (req: AuthenticatedRequest, res) => {
    const pkgId = Number(req.params.id);
    const existing = db.prepare('SELECT id, created_by_role FROM exam_packages WHERE id = ?').get(pkgId) as
      | { id: number; created_by_role: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Paket ujian tidak ditemukan.' });
      return;
    }
    if (req.authUser!.role === 'guru' && existing.created_by_role === 'admin') {
      res.status(403).json({ error: 'Guru tidak boleh menghapus ujian yang dibuat oleh Admin.' });
      return;
    }
    db.prepare('DELETE FROM exam_packages WHERE id = ?').run(pkgId);
    res.json({ ok: true });
  });

  router.get('/packages/:id/qr', requireAuth, async (req, res) => {
    const pkgId = Number(req.params.id);
    const pkg = db.prepare('SELECT id, title, access_code FROM exam_packages WHERE id = ?').get(pkgId) as
      | { id: number; title: string; access_code: string }
      | undefined;
    if (!pkg) {
      res.status(404).json({ error: 'Paket ujian tidak ditemukan.' });
      return;
    }
    const baseUrl = process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL' ? process.env.APP_URL : '';
    const joinPayload = baseUrl ? `${baseUrl}?kode=${pkg.access_code}` : `TKA6-KODE:${pkg.access_code}`;
    const dataUrl = await QRCode.toDataURL(joinPayload, { width: 260, margin: 2 });
    res.json({ accessCode: pkg.access_code, title: pkg.title, qrDataUrl: dataUrl, joinUrl: joinPayload });
  });

  router.get('/packages/:id/monitor', requireAuth, requireRole('admin', 'guru'), (req, res) => {
    const pkgId = Number(req.params.id);
    const sessions = db
      .prepare(
        `SELECT es.id, es.status, es.started_at, es.submitted_at, es.last_saved_at, es.attempt_number,
                u.full_name AS student_name, s.student_number, c.name AS class_name,
                er.final_score, er.correct_count, er.wrong_count,
                (SELECT COUNT(*) FROM student_answers sa WHERE sa.session_id = es.id AND sa.answer_json != 'null') AS answered_count
         FROM exam_sessions es
         JOIN students s ON s.id = es.student_id
         JOIN users u ON u.id = s.user_id
         JOIN classes c ON c.id = s.class_id
         LEFT JOIN exam_results er ON er.session_id = es.id
         WHERE es.package_id = ?
         ORDER BY es.id DESC`
      )
      .all(pkgId);
    res.json({ sessions });
  });

  // ==========================
  // TEACHER ANALYTICS & GRADEBOOK
  // ==========================
  router.get('/teacher/dashboard', requireAuth, requireRole('admin', 'guru'), (req, res) => {
    const { classId, packageId, dateFrom, dateTo } = req.query as Record<string, string | undefined>;

    const students = db
      .prepare(
        `SELECT s.id, s.nisn, s.student_number, s.class_id, u.full_name, c.name AS class_name
         FROM students s
         JOIN users u ON u.id = s.user_id
         JOIN classes c ON c.id = s.class_id
         WHERE u.is_active = 1 ${classId && classId !== 'all' ? 'AND s.class_id = ?' : ''}
         ORDER BY u.full_name ASC`
      )
      .all(...(classId && classId !== 'all' ? [Number(classId)] : [])) as Array<{
      id: number;
      nisn: string;
      student_number: string;
      class_id: number;
      full_name: string;
      class_name: string;
    }>;

    const resultConditions: string[] = [];
    const resultParams: unknown[] = [];
    if (classId && classId !== 'all') {
      resultConditions.push('s.class_id = ?');
      resultParams.push(Number(classId));
    }
    if (packageId && packageId !== 'all') {
      resultConditions.push('er.package_id = ?');
      resultParams.push(Number(packageId));
    }
    if (dateFrom) {
      resultConditions.push('date(er.created_at) >= date(?)');
      resultParams.push(dateFrom);
    }
    if (dateTo) {
      resultConditions.push('date(er.created_at) <= date(?)');
      resultParams.push(dateTo);
    }

    const whereRes = resultConditions.length > 0 ? `WHERE ${resultConditions.join(' AND ')}` : '';
    const allResults = db
      .prepare(
        `SELECT er.*, ep.subject_id, ep.title AS package_title, ep.mode
         FROM exam_results er
         JOIN exam_packages ep ON ep.id = er.package_id
         JOIN students s ON s.id = er.student_id
         ${whereRes}
         ORDER BY er.created_at ASC`
      )
      .all(...resultParams) as Array<{
      id: number;
      student_id: number;
      package_id: number;
      subject_id: number | null;
      final_score: number;
      passed: number;
      competency_breakdown_json: string;
      created_at: string;
    }>;

    const binSubject = db.prepare("SELECT id FROM subjects WHERE code = 'BIN'").get() as { id: number };
    const matSubject = db.prepare("SELECT id FROM subjects WHERE code = 'MAT'").get() as { id: number };

    const gradebook = students.map((st, idx) => {
      const stResults = allResults.filter((r) => r.student_id === st.id);
      const binScores = stResults.filter((r) => r.subject_id === binSubject.id).map((r) => r.final_score);
      const matScores = stResults.filter((r) => r.subject_id === matSubject.id).map((r) => r.final_score);
      const allScores = stResults.map((r) => r.final_score);

      const binAvg = binScores.length > 0 ? Math.round(binScores.reduce((a, b) => a + b, 0) / binScores.length) : null;
      const matAvg = matScores.length > 0 ? Math.round(matScores.reduce((a, b) => a + b, 0) / matScores.length) : null;
      const totalAvg = allScores.length > 0 ? Math.round(allScores.reduce((a, b) => a + b, 0) / allScores.length) : null;

      return {
        no: idx + 1,
        student_id: st.id,
        nisn: st.nisn,
        student_number: st.student_number,
        full_name: st.full_name,
        class_name: st.class_name,
        bahasa_indonesia: binAvg,
        matematika: matAvg,
        average: totalAvg,
        attempts: stResults.length,
      };
    });

    const totalPackages = (db.prepare('SELECT COUNT(*) AS cnt FROM exam_packages').get() as { cnt: number }).cnt;
    const activeExams = (db.prepare("SELECT COUNT(*) AS cnt FROM exam_packages WHERE status = 'aktif'").get() as { cnt: number }).cnt;

    const scores = allResults.map((r) => r.final_score);
    const classAverage = scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;
    const highestScore = scores.length > 0 ? Math.max(...scores) : 0;
    const lowestScore = scores.length > 0 ? Math.min(...scores) : 0;
    const passCount = allResults.filter((r) => r.passed === 1).length;
    const passRate = allResults.length > 0 ? Math.round((passCount / allResults.length) * 100) : 0;

    // Competency analysis across class
    const matAgg = new Map<
      number,
      { materialId: number; materialName: string; subjectName: string; earned: number; max: number }
    >();
    for (const r of allResults) {
      try {
        const items = JSON.parse(r.competency_breakdown_json || '[]') as Array<{
          materialId: number;
          materialName: string;
          subjectName: string;
          earnedPoints: number;
          maxPoints: number;
        }>;
        for (const it of items) {
          const cur = matAgg.get(it.materialId);
          if (cur) {
            cur.earned += it.earnedPoints;
            cur.max += it.maxPoints;
          } else {
            matAgg.set(it.materialId, {
              materialId: it.materialId,
              materialName: it.materialName,
              subjectName: it.subjectName,
              earned: it.earnedPoints,
              max: it.maxPoints,
            });
          }
        }
      } catch {
        // ignore
      }
    }

    const materialAnalysis = Array.from(matAgg.values())
      .map((m) => ({
        materialId: m.materialId,
        materialName: m.materialName,
        subjectName: m.subjectName,
        masteryPercent: m.max > 0 ? Math.round((m.earned / m.max) * 100) : 0,
      }))
      .sort((a, b) => b.masteryPercent - a.masteryPercent);

    // Trend by date
    const dateTrendMap = new Map<string, { date: string; sum: number; count: number }>();
    for (const r of allResults) {
      const d = r.created_at.slice(0, 10);
      const cur = dateTrendMap.get(d);
      if (cur) {
        cur.sum += r.final_score;
        cur.count += 1;
      } else {
        dateTrendMap.set(d, { date: d, sum: r.final_score, count: 1 });
      }
    }
    const classTrend = Array.from(dateTrendMap.values()).map((t) => ({
      date: t.date,
      average: Math.round(t.sum / t.count),
      count: t.count,
    }));

    res.json({
      kpis: {
        totalStudents: students.length,
        totalPackages,
        activeExams,
        classAverage,
        highestScore,
        lowestScore,
        passRate,
      },
      gradebook,
      materialAnalysis,
      classTrend,
    });
  });

  router.get('/teacher/gradebook/export', requireAuth, requireRole('admin', 'guru'), (_req, res) => {
    const binSubject = db.prepare("SELECT id FROM subjects WHERE code = 'BIN'").get() as { id: number };
    const matSubject = db.prepare("SELECT id FROM subjects WHERE code = 'MAT'").get() as { id: number };

    const students = db
      .prepare(
        `SELECT s.id, s.nisn, s.student_number, u.full_name, c.name AS class_name
         FROM students s
         JOIN users u ON u.id = s.user_id
         JOIN classes c ON c.id = s.class_id
         ORDER BY u.full_name ASC`
      )
      .all() as Array<{ id: number; nisn: string; student_number: string; full_name: string; class_name: string }>;

    const results = db
      .prepare(
        `SELECT er.student_id, er.final_score, ep.subject_id
         FROM exam_results er
         JOIN exam_packages ep ON ep.id = er.package_id`
      )
      .all() as Array<{ student_id: number; final_score: number; subject_id: number | null }>;

    const rows = students.map((st, idx) => {
      const stRes = results.filter((r) => r.student_id === st.id);
      const bin = stRes.filter((r) => r.subject_id === binSubject.id).map((r) => r.final_score);
      const mat = stRes.filter((r) => r.subject_id === matSubject.id).map((r) => r.final_score);
      const all = stRes.map((r) => r.final_score);
      return {
        No: idx + 1,
        'No. Absen': st.student_number,
        NISN: st.nisn,
        'Nama Siswa': st.full_name,
        Kelas: st.class_name,
        'Bahasa Indonesia': bin.length ? Math.round(bin.reduce((a, b) => a + b, 0) / bin.length) : '-',
        Matematika: mat.length ? Math.round(mat.reduce((a, b) => a + b, 0) / mat.length) : '-',
        'Rata-rata': all.length ? Math.round(all.reduce((a, b) => a + b, 0) / all.length) : '-',
      };
    });

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Rekap Nilai TKA 6');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="rekap_nilai_tka_smart_class_6.xlsx"');
    res.send(buf);
  });

  // ==========================
  // ADMIN CONSOLE ROUTES
  // ==========================
  router.get('/admin/overview', requireAuth, requireRole('admin'), (_req, res) => {
    const school = db.prepare('SELECT * FROM schools LIMIT 1').get();
    const users = db
      .prepare(
        `SELECT u.id, u.username, u.email, u.full_name, u.role, u.is_active, u.is_demo, u.created_at,
                s.nisn, s.student_number, c.name AS class_name, t.nip, t.specialty
         FROM users u
         LEFT JOIN students s ON s.user_id = u.id
         LEFT JOIN classes c ON c.id = s.class_id
         LEFT JOIN teachers t ON t.user_id = u.id
         ORDER BY CASE u.role WHEN 'admin' THEN 1 WHEN 'guru' THEN 2 WHEN 'siswa' THEN 3 ELSE 4 END, u.id ASC`
      )
      .all();
    const logs = db
      .prepare(
        `SELECT al.*, u.full_name AS actor_name
         FROM activity_logs al
         LEFT JOIN users u ON u.id = al.user_id
         ORDER BY al.id DESC LIMIT 50`
      )
      .all();
    res.json({ school, users, logs });
  });

  router.put('/admin/school', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
    const body = req.body as {
      name: string;
      npsn: string;
      address: string;
      district: string;
      province: string;
      principal_name: string;
      academic_year: string;
      default_min_score: number;
      allow_parent_access: boolean;
      scoring_formula: string;
    };

    db.prepare(
      `UPDATE schools
       SET name = ?, npsn = ?, address = ?, district = ?, province = ?, principal_name = ?,
           academic_year = ?, default_min_score = ?, allow_parent_access = ?, scoring_formula = ?,
           updated_at = datetime('now')
       WHERE id = (SELECT id FROM schools LIMIT 1)`
    ).run(
      body.name,
      body.npsn,
      body.address,
      body.district,
      body.province,
      body.principal_name,
      body.academic_year,
      Number(body.default_min_score) || 75,
      body.allow_parent_access ? 1 : 0,
      body.scoring_formula || 'weighted_exact'
    );
    logActivity(req.authUser!.id, 'admin', 'UPDATE_SCHOOL', 'school', 1, 'Memperbarui profil sekolah dan pengaturan aplikasi.');
    res.json({ ok: true });
  });

  router.post('/admin/users', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
    const body = req.body as {
      username: string;
      email: string;
      password: string;
      full_name: string;
      role: 'admin' | 'guru' | 'siswa' | 'orang_tua';
      class_id?: number;
      nisn?: string;
      nip?: string;
      specialty?: string;
    };

    if (!body.username?.trim() || !body.email?.trim() || !body.password || !body.full_name?.trim()) {
      res.status(400).json({ error: 'Username, email, kata sandi, dan nama lengkap wajib diisi.' });
      return;
    }

    const exists = db
      .prepare('SELECT id FROM users WHERE LOWER(username) = ? OR LOWER(email) = ?')
      .get(body.username.trim().toLowerCase(), body.email.trim().toLowerCase());
    if (exists) {
      res.status(400).json({ error: 'Username atau email sudah terdaftar.' });
      return;
    }

    const passwordHash = hashPassword(body.password);
    const school = db.prepare('SELECT id FROM schools LIMIT 1').get() as { id: number };
    const defaultClass = db.prepare('SELECT id FROM classes LIMIT 1').get() as { id: number };

    const tx = db.transaction(() => {
      const uRes = db
        .prepare(
          `INSERT INTO users (username, email, password_hash, full_name, role, avatar_color, is_active, is_demo)
           VALUES (?, ?, ?, ?, ?, '#2563EB', 1, 0)`
        )
        .run(body.username.trim(), body.email.trim(), passwordHash, body.full_name.trim(), body.role);
      const userId = Number(uRes.lastInsertRowid);

      if (body.role === 'siswa') {
        const count = (db.prepare('SELECT COUNT(*) AS cnt FROM students').get() as { cnt: number }).cnt;
        db.prepare(
          `INSERT INTO students (user_id, class_id, nisn, student_number, weekly_target, stars)
           VALUES (?, ?, ?, ?, 4, 0)`
        ).run(
          userId,
          body.class_id || defaultClass.id,
          body.nisn?.trim() || `01345${String(Date.now()).slice(-5)}`,
          `6A-${String(count + 1).padStart(2, '0')}`
        );
      } else if (body.role === 'guru') {
        db.prepare('INSERT INTO teachers (user_id, school_id, nip, specialty) VALUES (?, ?, ?, ?)').run(
          userId,
          school.id,
          body.nip?.trim() || '-',
          body.specialty?.trim() || 'Guru Kelas 6'
        );
      }
      return userId;
    });

    const newId = tx();
    logActivity(req.authUser!.id, 'admin', 'CREATE_USER', 'user', newId, `Menambahkan akun ${body.role}: ${body.full_name}`);
    res.json({ id: newId });
  });

  router.put('/admin/users/:id/toggle', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
    const targetId = Number(req.params.id);
    if (targetId === req.authUser!.id) {
      res.status(400).json({ error: 'Tidak dapat menonaktifkan akun admin yang sedang digunakan.' });
      return;
    }
    db.prepare('UPDATE users SET is_active = CASE WHEN is_active = 1 THEN 0 ELSE 1 END, updated_at = datetime(\'now\') WHERE id = ?').run(targetId);
    logActivity(req.authUser!.id, 'admin', 'TOGGLE_USER', 'user', targetId, `Mengubah status aktif akun #${targetId}`);
    res.json({ ok: true });
  });

  router.post('/admin/classes', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
    const { name, grade_level, academic_year, homeroom_teacher_id } = req.body as {
      name?: string;
      grade_level?: number;
      academic_year?: string;
      homeroom_teacher_id?: number | null;
    };
    if (!name?.trim()) {
      res.status(400).json({ error: 'Nama kelas wajib diisi.' });
      return;
    }
    const school = db.prepare('SELECT id FROM schools LIMIT 1').get() as { id: number };
    const r = db
      .prepare('INSERT INTO classes (school_id, name, grade_level, academic_year, homeroom_teacher_id) VALUES (?, ?, ?, ?, ?)')
      .run(school.id, name.trim(), grade_level || 6, academic_year || '2026/2027', homeroom_teacher_id || null);
    logActivity(req.authUser!.id, 'admin', 'CREATE_CLASS', 'class', Number(r.lastInsertRowid), `Membuat kelas ${name}`);
    res.json({ id: Number(r.lastInsertRowid) });
  });

  router.post('/admin/materials', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
    const { subject_id, name, submaterial, competency } = req.body as {
      subject_id?: number;
      name?: string;
      submaterial?: string;
      competency?: string;
    };
    if (!subject_id || !name?.trim() || !competency?.trim()) {
      res.status(400).json({ error: 'Mata pelajaran, nama materi, dan kompetensi wajib diisi.' });
      return;
    }
    const subj = db.prepare('SELECT code FROM subjects WHERE id = ?').get(subject_id) as { code: string } | undefined;
    if (!subj) {
      res.status(400).json({ error: 'Mata pelajaran tidak valid.' });
      return;
    }
    const code = `${subj.code}-${Date.now().toString().slice(-4)}`;
    const r = db
      .prepare('INSERT INTO materials (subject_id, code, name, submaterial, competency, description) VALUES (?, ?, ?, ?, ?, ?)')
      .run(subject_id, code, name.trim(), submaterial?.trim() || '', competency.trim(), competency.trim());
    logActivity(req.authUser!.id, 'admin', 'CREATE_MATERIAL', 'material', Number(r.lastInsertRowid), `Menambahkan materi ${name}`);
    res.json({ id: Number(r.lastInsertRowid) });
  });

  // ==========================
  // PARENT DASHBOARD (OPTIONAL ACCESS)
  // ==========================
  router.get('/parent/dashboard', requireAuth, requireRole('orang_tua'), (req: AuthenticatedRequest, res) => {
    const childId = req.authUser!.child_student_id;
    if (!childId) {
      res.status(404).json({ error: 'Data anak belum ditautkan ke akun orang tua ini.' });
      return;
    }
    const studentInfo = db
      .prepare(
        `SELECT s.*, u.full_name, c.name AS class_name, sch.name AS school_name
         FROM students s
         JOIN users u ON u.id = s.user_id
         JOIN classes c ON c.id = s.class_id
         JOIN schools sch ON sch.id = c.school_id
         WHERE s.id = ?`
      )
      .get(childId);

    const history = db
      .prepare(
        `SELECT er.*, ep.title AS package_title, ep.mode,
                COALESCE(subj.name, 'Terpadu (BIN & MAT)') AS subject_name
         FROM exam_results er
         JOIN exam_packages ep ON ep.id = er.package_id
         LEFT JOIN subjects subj ON subj.id = ep.subject_id
         WHERE er.student_id = ?
         ORDER BY er.created_at DESC`
      )
      .all(childId);

    const competency = generateCompetencyRecommendations(childId);
    const badges = db.prepare('SELECT * FROM achievement_badges WHERE student_id = ?').all(childId);

    res.json({ child: studentInfo, history, competency, badges });
  });

  return router;
}
