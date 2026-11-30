import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const uploadsDir = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'tka_smart_class.db');
export const db = new Database(dbPath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initializeDatabase(): void {
  db.exec(`
    -- 1. users
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('admin', 'guru', 'siswa', 'orang_tua')),
      avatar_color TEXT NOT NULL DEFAULT '#2563EB',
      is_active INTEGER NOT NULL DEFAULT 1,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 2. schools
    CREATE TABLE IF NOT EXISTS schools (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      npsn TEXT NOT NULL,
      address TEXT NOT NULL,
      district TEXT NOT NULL,
      province TEXT NOT NULL,
      principal_name TEXT NOT NULL,
      academic_year TEXT NOT NULL DEFAULT '2026/2027',
      default_min_score REAL NOT NULL DEFAULT 75,
      allow_parent_access INTEGER NOT NULL DEFAULT 1,
      scoring_formula TEXT NOT NULL DEFAULT 'weighted_exact',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 3. classes
    CREATE TABLE IF NOT EXISTS classes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      grade_level INTEGER NOT NULL DEFAULT 6,
      academic_year TEXT NOT NULL DEFAULT '2026/2027',
      homeroom_teacher_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 4. students
    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      nisn TEXT NOT NULL UNIQUE,
      student_number TEXT NOT NULL,
      parent_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      weekly_target INTEGER NOT NULL DEFAULT 3,
      stars INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 5. teachers
    CREATE TABLE IF NOT EXISTS teachers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      nip TEXT NOT NULL,
      specialty TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 6. subjects
    CREATE TABLE IF NOT EXISTS subjects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 7. materials
    CREATE TABLE IF NOT EXISTS materials (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      submaterial TEXT NOT NULL DEFAULT '',
      competency TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 10. stimuli (referenced by question_bank)
    CREATE TABLE IF NOT EXISTS stimuli (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      stimulus_type TEXT NOT NULL CHECK (stimulus_type IN ('text', 'table', 'diagram', 'image', 'mixed')),
      content TEXT NOT NULL DEFAULT '',
      table_json TEXT DEFAULT NULL,
      image_url TEXT DEFAULT NULL,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 8. question_bank
    CREATE TABLE IF NOT EXISTS question_bank (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      material_id INTEGER NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
      submaterial TEXT NOT NULL DEFAULT '',
      competency TEXT NOT NULL,
      question_type TEXT NOT NULL CHECK (question_type IN ('pg', 'pgk_multi', 'pgk_kategori', 'menjodohkan')),
      difficulty TEXT NOT NULL CHECK (difficulty IN ('mudah', 'sedang', 'sulit')),
      cognitive_level TEXT NOT NULL CHECK (cognitive_level IN ('L1_pemahaman', 'L2_penerapan', 'L3_penalaran')),
      stimulus_id INTEGER REFERENCES stimuli(id) ON DELETE SET NULL,
      question_text TEXT NOT NULL,
      explanation TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'Tim Guru TKA Smart Class 6',
      status TEXT NOT NULL DEFAULT 'aktif' CHECK (status IN ('draft', 'aktif', 'arsip')),
      weight REAL NOT NULL DEFAULT 1,
      is_ai_generated INTEGER NOT NULL DEFAULT 0,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 9. question_options
    CREATE TABLE IF NOT EXISTS question_options (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      question_id INTEGER NOT NULL REFERENCES question_bank(id) ON DELETE CASCADE,
      option_key TEXT NOT NULL,
      option_text TEXT NOT NULL,
      category_label TEXT NOT NULL DEFAULT 'Benar|Salah',
      is_correct INTEGER NOT NULL DEFAULT 0,
      correct_category TEXT DEFAULT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    -- 11. exam_packages
    CREATE TABLE IF NOT EXISTS exam_packages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      subject_id INTEGER REFERENCES subjects(id) ON DELETE SET NULL,
      description TEXT NOT NULL DEFAULT '',
      class_id INTEGER REFERENCES classes(id) ON DELETE SET NULL,
      mode TEXT NOT NULL CHECK (mode IN ('latihan', 'simulasi', 'ulangan')),
      question_count INTEGER NOT NULL DEFAULT 10,
      duration_minutes INTEGER NOT NULL DEFAULT 30,
      start_at TEXT DEFAULT NULL,
      end_at TEXT DEFAULT NULL,
      max_attempts INTEGER NOT NULL DEFAULT 5,
      access_code TEXT NOT NULL UNIQUE,
      shuffle_questions INTEGER NOT NULL DEFAULT 0,
      shuffle_options INTEGER NOT NULL DEFAULT 0,
      show_discussion TEXT NOT NULL DEFAULT 'after_exam' CHECK (show_discussion IN ('immediate', 'after_exam', 'after_end')),
      min_score REAL NOT NULL DEFAULT 75,
      scoring_config_json TEXT NOT NULL DEFAULT '{"pgk_multi_rule":"exact","pgk_kategori_rule":"per_item"}',
      status TEXT NOT NULL DEFAULT 'aktif' CHECK (status IN ('draft', 'terjadwal', 'aktif', 'selesai')),
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_by_role TEXT NOT NULL DEFAULT 'guru',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 12. exam_questions
    CREATE TABLE IF NOT EXISTS exam_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      package_id INTEGER NOT NULL REFERENCES exam_packages(id) ON DELETE CASCADE,
      question_id INTEGER NOT NULL REFERENCES question_bank(id) ON DELETE CASCADE,
      sort_order INTEGER NOT NULL DEFAULT 1,
      points REAL NOT NULL DEFAULT 1,
      UNIQUE(package_id, question_id)
    );

    -- 13. exam_sessions
    CREATE TABLE IF NOT EXISTS exam_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      package_id INTEGER NOT NULL REFERENCES exam_packages(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      attempt_number INTEGER NOT NULL DEFAULT 1,
      mode TEXT NOT NULL CHECK (mode IN ('latihan', 'simulasi', 'ulangan')),
      status TEXT NOT NULL DEFAULT 'ongoing' CHECK (status IN ('ongoing', 'submitted', 'timeout')),
      question_order_json TEXT NOT NULL,
      option_order_json TEXT NOT NULL DEFAULT '{}',
      started_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT DEFAULT NULL,
      submitted_at TEXT DEFAULT NULL,
      last_saved_at TEXT NOT NULL DEFAULT (datetime('now')),
      duration_seconds INTEGER NOT NULL DEFAULT 0
    );

    -- 14. student_answers
    CREATE TABLE IF NOT EXISTS student_answers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL REFERENCES exam_sessions(id) ON DELETE CASCADE,
      question_id INTEGER NOT NULL REFERENCES question_bank(id) ON DELETE CASCADE,
      answer_json TEXT NOT NULL DEFAULT 'null',
      is_flagged INTEGER NOT NULL DEFAULT 0,
      is_correct INTEGER DEFAULT NULL,
      earned_points REAL NOT NULL DEFAULT 0,
      max_points REAL NOT NULL DEFAULT 1,
      answered_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(session_id, question_id)
    );

    -- 15. exam_results
    CREATE TABLE IF NOT EXISTS exam_results (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL UNIQUE REFERENCES exam_sessions(id) ON DELETE CASCADE,
      package_id INTEGER NOT NULL REFERENCES exam_packages(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      raw_score REAL NOT NULL DEFAULT 0,
      max_raw_score REAL NOT NULL DEFAULT 0,
      correct_count INTEGER NOT NULL DEFAULT 0,
      wrong_count INTEGER NOT NULL DEFAULT 0,
      blank_count INTEGER NOT NULL DEFAULT 0,
      percentage REAL NOT NULL DEFAULT 0,
      final_score REAL NOT NULL DEFAULT 0,
      passed INTEGER NOT NULL DEFAULT 0,
      competency_breakdown_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 16. answer_discussions
    CREATE TABLE IF NOT EXISTS answer_discussions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      result_id INTEGER NOT NULL REFERENCES exam_results(id) ON DELETE CASCADE,
      question_id INTEGER NOT NULL REFERENCES question_bank(id) ON DELETE CASCADE,
      student_answer_json TEXT NOT NULL,
      correct_answer_json TEXT NOT NULL,
      is_correct INTEGER NOT NULL DEFAULT 0,
      explanation TEXT NOT NULL,
      material_name TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 17. achievement_badges
    CREATE TABLE IF NOT EXISTS achievement_badges (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      badge_code TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      earned_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(student_id, badge_code)
    );

    -- 18. activity_logs
    CREATE TABLE IF NOT EXISTS activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      role TEXT NOT NULL DEFAULT 'system',
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL DEFAULT 'system',
      entity_id TEXT DEFAULT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_qb_subject ON question_bank(subject_id);
    CREATE INDEX IF NOT EXISTS idx_qb_material ON question_bank(material_id);
    CREATE INDEX IF NOT EXISTS idx_qb_status ON question_bank(status);
    CREATE INDEX IF NOT EXISTS idx_sessions_student ON exam_sessions(student_id);
    CREATE INDEX IF NOT EXISTS idx_results_student ON exam_results(student_id);
    CREATE INDEX IF NOT EXISTS idx_results_package ON exam_results(package_id);
  `);

  const qbSchema = db
    .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='question_bank'")
    .get() as { sql?: string } | undefined;

  if (qbSchema?.sql && !qbSchema.sql.includes("'menjodohkan'")) {
    db.pragma('foreign_keys = OFF');
    const migrateTx = db.transaction(() => {
      db.exec(`
        CREATE TABLE question_bank_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          code TEXT NOT NULL UNIQUE,
          subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
          material_id INTEGER NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
          submaterial TEXT NOT NULL DEFAULT '',
          competency TEXT NOT NULL,
          question_type TEXT NOT NULL CHECK (question_type IN ('pg', 'pgk_multi', 'pgk_kategori', 'menjodohkan')),
          difficulty TEXT NOT NULL CHECK (difficulty IN ('mudah', 'sedang', 'sulit')),
          cognitive_level TEXT NOT NULL CHECK (cognitive_level IN ('L1_pemahaman', 'L2_penerapan', 'L3_penalaran')),
          stimulus_id INTEGER REFERENCES stimuli(id) ON DELETE SET NULL,
          question_text TEXT NOT NULL,
          explanation TEXT NOT NULL,
          source TEXT NOT NULL DEFAULT 'Tim Guru TKA Smart Class 6',
          status TEXT NOT NULL DEFAULT 'aktif' CHECK (status IN ('draft', 'aktif', 'arsip')),
          weight REAL NOT NULL DEFAULT 1,
          is_ai_generated INTEGER NOT NULL DEFAULT 0,
          created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        INSERT INTO question_bank_new (
          id, code, subject_id, material_id, submaterial, competency, question_type, difficulty,
          cognitive_level, stimulus_id, question_text, explanation, source, status, weight,
          is_ai_generated, created_by, created_at, updated_at
        )
        SELECT
          id, code, subject_id, material_id, submaterial, competency, question_type, difficulty,
          cognitive_level, stimulus_id, question_text, explanation, source, status, weight,
          is_ai_generated, created_by, created_at, updated_at
        FROM question_bank;

        DROP TABLE question_bank;
        ALTER TABLE question_bank_new RENAME TO question_bank;

        CREATE INDEX IF NOT EXISTS idx_qb_subject ON question_bank(subject_id);
        CREATE INDEX IF NOT EXISTS idx_qb_material ON question_bank(material_id);
        CREATE INDEX IF NOT EXISTS idx_qb_status ON question_bank(status);
      `);
    });
    migrateTx();
    db.pragma('foreign_keys = ON');
  }
}
