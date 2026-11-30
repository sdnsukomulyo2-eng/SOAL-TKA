export type UserRole = 'admin' | 'guru' | 'siswa' | 'orang_tua';

export interface UserProfile {
  id: number;
  username: string;
  email: string;
  full_name: string;
  role: UserRole;
  avatar_color: string;
  student_id?: number;
  class_id?: number;
  teacher_id?: number;
}

export interface DemoAccount {
  id: number;
  username: string;
  full_name: string;
  role: UserRole;
  avatar_color: string;
  class_name?: string;
  specialty?: string;
}

export interface SubjectItem {
  id: number;
  code: string;
  name: string;
  description: string;
}

export interface MaterialItem {
  id: number;
  subject_id: number;
  subject_name: string;
  subject_code: string;
  code: string;
  name: string;
  submaterial: string;
  competency: string;
}

export interface ClassItem {
  id: number;
  name: string;
  grade_level: number;
  academic_year: string;
  homeroom_teacher_id: number | null;
  homeroom_teacher_name?: string;
  student_count?: number;
}

export interface StimulusTable {
  headers: string[];
  rows: string[][];
}

export interface QuestionOption {
  id?: number;
  option_key: string;
  option_text: string;
  category_label?: string;
  is_correct?: number | boolean;
  correct_category?: string | null;
}

export interface QuestionItem {
  id: number;
  code: string;
  subject_id: number;
  subject_name: string;
  subject_code: string;
  material_id: number;
  material_name: string;
  submaterial: string;
  competency: string;
  question_type: 'pg' | 'pgk_multi' | 'pgk_kategori' | 'menjodohkan';
  difficulty: 'mudah' | 'sedang' | 'sulit';
  cognitive_level: 'L1_pemahaman' | 'L2_penerapan' | 'L3_penalaran';
  stimulus_id: number | null;
  stimulus_title?: string;
  stimulus_type?: string;
  stimulus_content?: string;
  stimulus_table?: StimulusTable | null;
  stimulus_image_url?: string | null;
  question_text: string;
  explanation: string;
  source: string;
  status: 'draft' | 'aktif' | 'arsip';
  weight: number;
  is_ai_generated: number;
  creator_name?: string;
  created_at: string;
  options: QuestionOption[];
}

export interface ExamPackage {
  id: number;
  title: string;
  subject_id: number | null;
  subject_name: string;
  description: string;
  class_id: number | null;
  class_name?: string;
  mode: 'latihan' | 'simulasi' | 'ulangan';
  question_count: number;
  actual_question_count?: number;
  duration_minutes: number;
  start_at: string | null;
  end_at: string | null;
  max_attempts: number;
  access_code: string;
  shuffle_questions: number;
  shuffle_options: number;
  show_discussion: 'immediate' | 'after_exam' | 'after_end';
  min_score: number;
  status: 'draft' | 'terjadwal' | 'aktif' | 'selesai';
  created_by_role: string;
  creator_name?: string;
  completed_count?: number;
  my_attempts?: number;
  ongoing_session_id?: number | null;
}

export interface ExamQuestionClient {
  number: number;
  id: number;
  code: string;
  question_type: 'pg' | 'pgk_multi' | 'pgk_kategori' | 'menjodohkan';
  question_text: string;
  difficulty: string;
  material_name: string;
  subject_name: string;
  stimulus_id: number | null;
  stimulus_title?: string;
  stimulus_type?: string;
  stimulus_content?: string;
  stimulus_table?: StimulusTable | null;
  stimulus_image_url?: string | null;
  match_choices?: string[];
  options: Array<{
    id: number;
    option_key: string;
    option_text: string;
    category_label: string;
  }>;
}
