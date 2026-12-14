// src/types/index.ts
export type ExamType = 'ترکیبی' | 'چهارگزینه‌ای' | 'جای‌خالی' | 'درست/نادرست' | 'پاسخ‌کوتاه';
export type Difficulty = 'آسان' | 'متوسط' | 'سخت';
export type AppState = 'configuring' | 'generating' | 'reviewing' | 'taking' | 'results' | 'saved-exams' | 'loading' | 'advisor';
export type UserRole = 'student' | 'teacher' | 'university';

export interface ExamConfig {
  source_text: string;
  exam_type: ExamType | string;
  difficulty: Difficulty | string;
  num_questions: number;
  chapter_filter: string;
  chapter_filter_end?: string;
  user_name: string;
  exam_duration?: number;
  grade_id?: number | null;
  grade_name?: string;
  textbook_id?: number | null;
  subject_id?: number | null;
  chapter_ids?: number[];
  topic_ids?: number[];
  subtopic_ids?: number[];
  booklet_text?: string;
}

export interface Option {
  id: string;
  text: string;
  is_correct: boolean;
}

export interface QuestionFigure {
  kind?: string;
  fn?: string;
  xMin?: number;
  xMax?: number;
  yMin?: number;
  yMax?: number;
  label?: string;
  title?: string;
  xLabel?: string;
  yLabel?: string;
  points?: Array<{ x?: number; y?: number } | number[]>;
  items?: Array<{ label?: string; value?: number }>;
  headers?: string[];
  rows?: string[][];
  min?: number;
  max?: number;
  marks?: Array<{ value?: number; label?: string }>;
  arrangement?: string;
  elements?: Array<{ type?: string; label?: string; value?: string }>;
  shapes?: Array<{
    type?: string;
    points?: number[][];
    center?: number[];
    r?: number;
    label?: string;
    labels?: string[];
  }>;
  src?: string;
  text?: string;
  dir?: string;
  symbols?: string[];
  events?: Array<{ year?: string; label?: string }>;
  sets?: Array<{ label?: string }>;
}

export interface Question {
  q_id: string;
  type: 'mcq' | 'fitb' | 'short' | 'tf';
  prompt: string;
  options?: Option[];
  correct_answer?: string;
  concept_tags: string[];
  difficulty: number;
  points: number;
  explanation?: string;
  solution_steps?: string;
  common_mistake?: string;
  qc_status?: string;
  qc_notes?: string[];
  figure?: QuestionFigure | null;
}

export interface Exam {
  id: string;
  title: string;
  questions: Question[];
  type?: string;
  difficulty?: string;
}

export interface GeminiResponse {
  exam: Exam;
  grading_instructions: {
    weights: {
      mcq: number;
      fitb: number;
      short: number;
      tf: number;
    };
  };
  feedback_template: {
    fa: string;
  };
  ui_theme: {
    primary: string;
    accent: string;
    background: string;
    text_on_primary: string;
  };
  savedExamId?: number | null;
  review_required?: boolean;
  job_id?: number | null;
  curriculum?: {
    grade?: string;
    grade_name?: string;
    book?: string;
    subject?: string;
    content_status?: string;
    chapters?: string[];
  } | null;
  qc?: { reports?: any[]; booklet?: string[] };
  blueprint?: any;
}

export interface UserAnswers {
  [key: string]: string | boolean;
}

// برای ذخیره‌سازی آزمون
export interface SavedExam {
  id: number;
  exam_title: string;
  exam_type: string;
  difficulty: string;
  score: number;
  total_points: number;
  score_percentage: number;
  correct_count: number;
  wrong_count: number;
  created_at: string;
  completed_at: string;
  submitted_at?: string;
  source?: string;
  is_favorite: boolean;
  tags: string[];
  notes: string;
  status: 'completed' | 'in_progress' | 'abandoned';
  config?: any;
  time_spent?: number;
}

export interface SavedExamDetail extends SavedExam {
  exam_data: Exam;
  user_answers: UserAnswers;
  config: any;
}

export interface ExamStats {
  total_exams: number;
  total_correct: number;
  total_wrong: number;
  avg_score: number;
  max_score: number;
  min_score: number;
  recent_exams: Array<{
    id: number;
    title: string;
    score: number;
    date: string;
  }>;
}

// مدل کاربر
export interface User {
  id: number;
  name: string;
  email?: string;
  national_id?: string;
  birth_date?: string;
  gender?: string;
  parent_phone?: string;
  role: UserRole;
  role_selected?: boolean;
  avatar?: string;
  education_level?: string;
  grade?: string;
  field_of_study?: string;
  school_name?: string;
  university_name?: string;
  province?: string;
  city?: string;
  address?: string;
  postal_code?: string;
  bio?: string;
  profile_completed?: boolean;
  profile_completed_at?: string;
  phone?: string;
  is_active?: boolean;
  last_login?: string;
  created_at?: string;
}

// آمار داشبورد
export interface DashboardStats {
  totalExams: number;
  completedExams: number;
  averageScore: number;
  totalQuestions: number;
  averageTime: number;
  bestScore: number;
  worstScore: number;
}