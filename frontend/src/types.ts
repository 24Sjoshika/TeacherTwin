export type SupportedLanguage =
  | 'English'
  | 'Kannada'
  | 'Hindi'
  | 'Tamil'
  | 'Telugu'
  | 'Malayalam';

export type AssistantLevel = 'beginner' | 'intermediate' | 'advanced';

export interface AssistantDetail {
  title: string;
  explanation: string;
  example: string;
  check_question: string;
}

export interface Lesson {
  id: string;
  topic: string;
  language: SupportedLanguage;
  raw_transcript: string;
  key_concepts: string[];
  learning_objectives: string[];
  assistants: {
    beginner: AssistantDetail;
    intermediate: AssistantDetail;
    advanced: AssistantDetail;
  };
}

export interface ConceptBreakdown {
  concept: string;
  mastery_pct: number;
  status: string;
  misconceptions: string[];
  sample_doubts: string[];
}

export interface RecentInteraction {
  student: string;
  language: string;
  question: string;
  evaluation: string;
  misconception_detected: string | null;
  timestamp: string;
}

export interface ClassroomAnalytics {
  total_students: number;
  strong: number;
  partial: number;
  needs_support: number;
  concepts: ConceptBreakdown[];
  recent_interactions: RecentInteraction[];
}

export interface Classroom {
  code: string;
  name: string;
  subject: string;
  teacher_name: string;
  created_at: string;
  lesson: Lesson | null;
  analytics: ClassroomAnalytics;
}

export interface SprintChallenge {
  challenge_id: string;
  concept: string;
  question: string;
  language: SupportedLanguage;
  level: AssistantLevel;
  total_xp: number;
  streak: number;
}

export interface SprintAnswerResult {
  correct: boolean;
  xp_awarded: number;
  total_xp: number;
  streak: number;
  feedback_local: string;
  explanation_local: string;
  misconception_detected: string | null;
  updated_analytics: ClassroomAnalytics;
}
