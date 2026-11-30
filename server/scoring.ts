import { db } from './db.ts';

export interface ScoringConfig {
  pgk_multi_rule?: 'exact' | 'partial';
  pgk_kategori_rule?: 'per_item' | 'exact';
}

export interface QuestionOptionRow {
  id: number;
  question_id: number;
  option_key: string;
  option_text: string;
  category_label: string;
  is_correct: number;
  correct_category: string | null;
  sort_order: number;
}

export interface EvaluatedQuestion {
  questionId: number;
  isCorrect: boolean;
  isBlank: boolean;
  earnedPoints: number;
  maxPoints: number;
  correctAnswerPayload: unknown;
}

export function evaluateAnswer(
  questionType: 'pg' | 'pgk_multi' | 'pgk_kategori' | 'menjodohkan',
  options: QuestionOptionRow[],
  studentAnswer: unknown,
  maxPoints: number,
  config: ScoringConfig
): EvaluatedQuestion {
  const qId = options[0]?.question_id ?? 0;

  if (questionType === 'pg') {
    const correctOpt = options.find((o) => o.is_correct === 1);
    const correctKey = correctOpt?.option_key ?? '';
    const selected = typeof studentAnswer === 'string' ? studentAnswer.trim() : '';
    const isBlank = selected === '';
    const isCorrect = !isBlank && selected === correctKey;
    return {
      questionId: qId,
      isCorrect,
      isBlank,
      earnedPoints: isCorrect ? maxPoints : 0,
      maxPoints,
      correctAnswerPayload: correctKey,
    };
  }

  if (questionType === 'pgk_multi') {
    const correctKeys = options
      .filter((o) => o.is_correct === 1)
      .map((o) => o.option_key)
      .sort();
    const selectedArr = Array.isArray(studentAnswer)
      ? Array.from(new Set(studentAnswer.map((x) => String(x)))).sort()
      : [];
    const isBlank = selectedArr.length === 0;
    const isExactMatch =
      !isBlank &&
      selectedArr.length === correctKeys.length &&
      selectedArr.every((k, idx) => k === correctKeys[idx]);

    let earned = 0;
    if (isExactMatch) {
      earned = maxPoints;
    } else if (config.pgk_multi_rule === 'partial' && !isBlank && correctKeys.length > 0) {
      const truePos = selectedArr.filter((k) => correctKeys.includes(k)).length;
      const falsePos = selectedArr.filter((k) => !correctKeys.includes(k)).length;
      const ratio = Math.max(0, (truePos - falsePos) / correctKeys.length);
      earned = Number((maxPoints * ratio).toFixed(2));
    }

    return {
      questionId: qId,
      isCorrect: isExactMatch,
      isBlank,
      earnedPoints: earned,
      maxPoints,
      correctAnswerPayload: correctKeys,
    };
  }

  // pgk_kategori & menjodohkan
  const correctMap: Record<string, string> = {};
  for (const opt of options) {
    correctMap[opt.option_key] = (opt.correct_category ?? '').trim();
  }

  const answerMap =
    studentAnswer && typeof studentAnswer === 'object' && !Array.isArray(studentAnswer)
      ? (studentAnswer as Record<string, string>)
      : {};

  const answeredKeys = Object.keys(answerMap).filter((k) => answerMap[k] && String(answerMap[k]).trim() !== '');
  const isBlank = answeredKeys.length === 0;

  let correctItems = 0;
  for (const opt of options) {
    if (String(answerMap[opt.option_key] ?? '').trim() === (opt.correct_category ?? '').trim()) {
      correctItems += 1;
    }
  }

  const totalItems = options.length || 1;
  const allCorrect = !isBlank && correctItems === totalItems;

  let earned = 0;
  if (config.pgk_kategori_rule === 'exact') {
    earned = allCorrect ? maxPoints : 0;
  } else {
    earned = Number(((correctItems / totalItems) * maxPoints).toFixed(2));
  }

  return {
    questionId: qId,
    isCorrect: allCorrect,
    isBlank,
    earnedPoints: earned,
    maxPoints,
    correctAnswerPayload: correctMap,
  };
}

export interface CompetencyBreakdownItem {
  materialId: number;
  materialName: string;
  subjectName: string;
  competency: string;
  totalQuestions: number;
  correctCount: number;
  earnedPoints: number;
  maxPoints: number;
  masteryPercent: number;
}

export function gradeAndFinalizeSession(sessionId: number): {
  resultId: number;
  finalScore: number;
} {
  const session = db
    .prepare(
      `SELECT es.*, ep.min_score, ep.scoring_config_json, ep.mode AS pkg_mode, ep.subject_id
       FROM exam_sessions es
       JOIN exam_packages ep ON ep.id = es.package_id
       WHERE es.id = ?`
    )
    .get(sessionId) as
    | {
        id: number;
        package_id: number;
        student_id: number;
        mode: string;
        status: string;
        question_order_json: string;
        started_at: string;
        min_score: number;
        scoring_config_json: string;
      }
    | undefined;

  if (!session) {
    throw new Error('Sesi ujian tidak ditemukan.');
  }

  const existingResult = db
    .prepare('SELECT id, final_score FROM exam_results WHERE session_id = ?')
    .get(sessionId) as { id: number; final_score: number } | undefined;

  if (existingResult) {
    return { resultId: existingResult.id, finalScore: existingResult.final_score };
  }

  let scoringConfig: ScoringConfig = { pgk_multi_rule: 'exact', pgk_kategori_rule: 'per_item' };
  try {
    scoringConfig = JSON.parse(session.scoring_config_json || '{}') as ScoringConfig;
  } catch {
    // fallback default
  }

  const questionOrder = JSON.parse(session.question_order_json || '[]') as number[];
  const pkgQuestions = db
    .prepare(
      `SELECT eq.question_id, eq.points, qb.question_type, qb.explanation, qb.competency,
              m.id AS material_id, m.name AS material_name, s.name AS subject_name
       FROM exam_questions eq
       JOIN question_bank qb ON qb.id = eq.question_id
       JOIN materials m ON m.id = qb.material_id
       JOIN subjects s ON s.id = qb.subject_id
       WHERE eq.package_id = ?`
    )
    .all(session.package_id) as Array<{
    question_id: number;
    points: number;
    question_type: 'pg' | 'pgk_multi' | 'pgk_kategori' | 'menjodohkan';
    explanation: string;
    competency: string;
    material_id: number;
    material_name: string;
    subject_name: string;
  }>;

  const qMetaMap = new Map(pkgQuestions.map((q) => [q.question_id, q]));

  const savedAnswers = db
    .prepare('SELECT * FROM student_answers WHERE session_id = ?')
    .all(sessionId) as Array<{
    id: number;
    question_id: number;
    answer_json: string;
    is_flagged: number;
  }>;
  const answerMap = new Map(savedAnswers.map((a) => [a.question_id, a]));

  let rawScore = 0;
  let maxRawScore = 0;
  let correctCount = 0;
  let wrongCount = 0;
  let blankCount = 0;

  const materialStats = new Map<number, CompetencyBreakdownItem>();
  const discussionInserts: Array<{
    questionId: number;
    studentAnswerJson: string;
    correctAnswerJson: string;
    isCorrect: number;
    explanation: string;
    materialName: string;
  }> = [];

  const upsertAnswer = db.prepare(`
    INSERT INTO student_answers (session_id, question_id, answer_json, is_flagged, is_correct, earned_points, max_points, answered_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(session_id, question_id) DO UPDATE SET
      is_correct = excluded.is_correct,
      earned_points = excluded.earned_points,
      max_points = excluded.max_points
  `);

  const transaction = db.transaction(() => {
    for (const qId of questionOrder) {
      const meta = qMetaMap.get(qId);
      if (!meta) continue;

      const options = db
        .prepare('SELECT * FROM question_options WHERE question_id = ? ORDER BY sort_order ASC, id ASC')
        .all(qId) as QuestionOptionRow[];

      const saved = answerMap.get(qId);
      let parsedAnswer: unknown = null;
      if (saved) {
        try {
          parsedAnswer = JSON.parse(saved.answer_json);
        } catch {
          parsedAnswer = null;
        }
      }

      const evaluated = evaluateAnswer(
        meta.question_type,
        options,
        parsedAnswer,
        meta.points,
        scoringConfig
      );

      rawScore += evaluated.earnedPoints;
      maxRawScore += evaluated.maxPoints;

      if (evaluated.isBlank) {
        blankCount += 1;
      } else if (evaluated.isCorrect) {
        correctCount += 1;
      } else {
        wrongCount += 1;
      }

      upsertAnswer.run(
        sessionId,
        qId,
        saved ? saved.answer_json : 'null',
        saved ? saved.is_flagged : 0,
        evaluated.isCorrect ? 1 : 0,
        evaluated.earnedPoints,
        evaluated.maxPoints
      );

      const existingMat = materialStats.get(meta.material_id);
      if (existingMat) {
        existingMat.totalQuestions += 1;
        existingMat.correctCount += evaluated.isCorrect ? 1 : 0;
        existingMat.earnedPoints += evaluated.earnedPoints;
        existingMat.maxPoints += evaluated.maxPoints;
      } else {
        materialStats.set(meta.material_id, {
          materialId: meta.material_id,
          materialName: meta.material_name,
          subjectName: meta.subject_name,
          competency: meta.competency,
          totalQuestions: 1,
          correctCount: evaluated.isCorrect ? 1 : 0,
          earnedPoints: evaluated.earnedPoints,
          maxPoints: evaluated.maxPoints,
          masteryPercent: 0,
        });
      }

      discussionInserts.push({
        questionId: qId,
        studentAnswerJson: saved ? saved.answer_json : 'null',
        correctAnswerJson: JSON.stringify(evaluated.correctAnswerPayload),
        isCorrect: evaluated.isCorrect ? 1 : 0,
        explanation: meta.explanation,
        materialName: meta.material_name,
      });
    }

    const breakdown = Array.from(materialStats.values()).map((item) => ({
      ...item,
      masteryPercent:
        item.maxPoints > 0 ? Math.round((item.earnedPoints / item.maxPoints) * 100) : 0,
    }));

    const percentage = maxRawScore > 0 ? Number(((rawScore / maxRawScore) * 100).toFixed(1)) : 0;
    const finalScore = Math.round(percentage);
    const passed = finalScore >= session.min_score ? 1 : 0;

    // Update session status & duration
    const startMs = new Date(session.started_at + (session.started_at.endsWith('Z') ? '' : 'Z')).getTime();
    const durationSec = Math.max(1, Math.round((Date.now() - startMs) / 1000));

    db.prepare(
      `UPDATE exam_sessions
       SET status = CASE WHEN status = 'ongoing' THEN 'submitted' ELSE status END,
           submitted_at = COALESCE(submitted_at, datetime('now')),
           duration_seconds = CASE WHEN duration_seconds = 0 THEN ? ELSE duration_seconds END
       WHERE id = ?`
    ).run(durationSec, sessionId);

    const resInsert = db
      .prepare(
        `INSERT INTO exam_results
          (session_id, package_id, student_id, raw_score, max_raw_score, correct_count, wrong_count, blank_count, percentage, final_score, passed, competency_breakdown_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        sessionId,
        session.package_id,
        session.student_id,
        Number(rawScore.toFixed(2)),
        Number(maxRawScore.toFixed(2)),
        correctCount,
        wrongCount,
        blankCount,
        percentage,
        finalScore,
        passed,
        JSON.stringify(breakdown)
      );

    const resultId = Number(resInsert.lastInsertRowid);

    const insertDisc = db.prepare(
      `INSERT INTO answer_discussions
        (result_id, question_id, student_answer_json, correct_answer_json, is_correct, explanation, material_name)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );

    for (const d of discussionInserts) {
      insertDisc.run(
        resultId,
        d.questionId,
        d.studentAnswerJson,
        d.correctAnswerJson,
        d.isCorrect,
        d.explanation,
        d.materialName
      );
    }

    // Award stars & badges
    const earnedStars = finalScore >= 85 ? 5 : finalScore >= 70 ? 3 : 2;
    db.prepare('UPDATE students SET stars = stars + ? WHERE id = ?').run(earnedStars, session.student_id);

    const completedCount = (
      db
        .prepare('SELECT COUNT(*) AS cnt FROM exam_results WHERE student_id = ?')
        .get(session.student_id) as { cnt: number }
    ).cnt;

    const awardBadge = db.prepare(
      `INSERT OR IGNORE INTO achievement_badges (student_id, badge_code, title, description)
       VALUES (?, ?, ?, ?)`
    );

    if (completedCount >= 1) {
      awardBadge.run(
        session.student_id,
        'FIRST_PRACTICE',
        'Langkah Pertama TKA',
        'Menyelesaikan latihan atau simulasi TKA pertamamu!'
      );
    }
    if (completedCount >= 3) {
      awardBadge.run(
        session.student_id,
        'CONSISTENT_LEARNER',
        'Pejuang Belajar Tekun',
        'Menyelesaikan minimal 3 sesi latihan atau simulasi TKA!'
      );
    }
    if (finalScore >= 80) {
      awardBadge.run(
        session.student_id,
        'HIGH_ACHIEVER',
        'Bintang Prestasi 80+',
        'Meraih nilai latihan minimal 80 dalam sesi evaluasi TKA!'
      );
    }
    if (finalScore === 100) {
      awardBadge.run(
        session.student_id,
        'PERFECT_SCORE',
        'Skor Sempurna 100',
        'Menjawab seluruh soal dengan tepat dan memperoleh nilai 100!'
      );
    }

    return { resultId, finalScore };
  });

  return transaction();
}

export function generateCompetencyRecommendations(
  studentId: number
): {
  materials: Array<{
    materialId: number;
    materialName: string;
    subjectName: string;
    competency: string;
    masteryPercent: number;
    attempts: number;
  }>;
  bestMaterial: string | null;
  lowestMaterial: string | null;
  recommendations: string[];
} {
  const results = db
    .prepare('SELECT competency_breakdown_json FROM exam_results WHERE student_id = ? ORDER BY created_at DESC LIMIT 20')
    .all(studentId) as Array<{ competency_breakdown_json: string }>;

  const agg = new Map<
    number,
    {
      materialId: number;
      materialName: string;
      subjectName: string;
      competency: string;
      earned: number;
      max: number;
      attempts: number;
    }
  >();

  for (const r of results) {
    try {
      const items = JSON.parse(r.competency_breakdown_json || '[]') as CompetencyBreakdownItem[];
      for (const item of items) {
        const cur = agg.get(item.materialId);
        if (cur) {
          cur.earned += item.earnedPoints;
          cur.max += item.maxPoints;
          cur.attempts += item.totalQuestions;
        } else {
          agg.set(item.materialId, {
            materialId: item.materialId,
            materialName: item.materialName,
            subjectName: item.subjectName,
            competency: item.competency,
            earned: item.earnedPoints,
            max: item.maxPoints,
            attempts: item.totalQuestions,
          });
        }
      }
    } catch {
      // ignore malformed JSON
    }
  }

  const materials = Array.from(agg.values())
    .map((m) => ({
      materialId: m.materialId,
      materialName: m.materialName,
      subjectName: m.subjectName,
      competency: m.competency,
      masteryPercent: m.max > 0 ? Math.round((m.earned / m.max) * 100) : 0,
      attempts: m.attempts,
    }))
    .sort((a, b) => b.masteryPercent - a.masteryPercent);

  if (materials.length === 0) {
    return {
      materials: [],
      bestMaterial: null,
      lowestMaterial: null,
      recommendations: [
        'Mulai dengan mengerjakan Paket Latihan Bahasa Indonesia atau Matematika untuk melihat pemetaan kompetensi belajarmu.',
      ],
    };
  }

  const bestMaterial = `${materials[0].materialName} (${materials[0].masteryPercent}%)`;
  const lowest = materials[materials.length - 1];
  const lowestMaterial = `${lowest.materialName} (${lowest.masteryPercent}%)`;

  const weakOnes = materials.filter((m) => m.masteryPercent < 75);
  const recommendations: string[] = [];

  if (weakOnes.length > 0) {
    for (const w of weakOnes.slice(-3).reverse()) {
      recommendations.push(
        `Siswa perlu berlatih kembali materi ${w.materialName} (${w.subjectName}) karena penguasaan saat ini ${w.masteryPercent}%.`
      );
    }
  } else {
    recommendations.push(
      `Penguasaan seluruh materi sudah baik (>= 75%). Lanjutkan latihan pada mode Simulasi TKA berbatas waktu untuk menjaga ketelitian.`
    );
  }

  return {
    materials,
    bestMaterial,
    lowestMaterial,
    recommendations,
  };
}
