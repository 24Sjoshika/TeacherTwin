import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Volume2,
  Square,
  Sparkles,
  Users,
  BookOpen,
  BrainCircuit,
  GraduationCap,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Download,
  Globe,
  Layers,
  Send,
  PlusCircle,
  ShieldAlert,
  KeyRound,
  Trophy,
  Flame,
  RefreshCw,
} from 'lucide-react';
import type { AssistantLevel, Classroom, SprintAnswerResult, SprintChallenge, SupportedLanguage } from './types.ts';
import { useVoice } from './hooks/useVoice';

const LANGUAGES: { name: SupportedLanguage; native: string }[] = [
  { name: 'Kannada', native: 'ಕನ್ನಡ' },
  { name: 'English', native: 'English' },
  { name: 'Hindi', native: 'हिन्दी' },
  { name: 'Tamil', native: 'தமிழ்' },
  { name: 'Telugu', native: 'తెలుగు' },
  { name: 'Malayalam', native: 'മലയാളം' },
];

type AppView = 'landing' | 'teacher' | 'student';
type TeacherTab = 'create' | 'assistants' | 'intelligence' | 'report';
type StudentModeTab = 'doubt' | 'sprint';

async function requestApi(path: string, options?: RequestInit) {
  const timeoutMs = path === '/api/student/sprint/next' ? 45000
    : path === '/api/health' || path.startsWith('/api/classrooms') ? 8000
    : 25000;
  try {
    return await fetch(path, { ...options, signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'TimeoutError') {
      throw new Error('TeacherTwin took too long to respond. Please try again.');
    }
    throw err;
  }
}

async function safeParseJson(res: Response) {
  const text = await res.text();
  if (!text.trim()) {
    throw new Error(`Empty response from backend (HTTP ${res.status}). Make sure uvicorn is running on port 3000.`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`Backend returned non-JSON response (HTTP ${res.status}): ${text.slice(0, 140)}`);
  }
}

async function parseError(res: Response): Promise<string> {
  try {
    const errBody = await safeParseJson(res);
    return errBody.detail || `Request failed (${res.status})`;
  } catch (err) {
    return err instanceof Error ? err.message : `Request failed (${res.status})`;
  }
}

export default function App() {
  const [view, setView] = useState<AppView>('landing');
  const [teacherTab, setTeacherTab] = useState<TeacherTab>('create');
  const focusRecentResponses = useRef(false);
  const recentResponsesHeading = useCallback((heading: HTMLHeadingElement | null) => {
    if (!heading || !focusRecentResponses.current) return;
    focusRecentResponses.current = false;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: 'center' });
  }, []);
  const [studentTab, setStudentTab] = useState<StudentModeTab>('doubt');
  const [mode, setMode] = useState<string>('awaiting_api_key');
  const [modelName, setModelName] = useState<string>('gemini-3.8-flash');
  const [classroom, setClassroom] = useState<Classroom | null>(null);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  // Teacher State
  const [newClassName, setNewClassName] = useState('AI Fundamentals');
  const [lessonLang, setLessonLang] = useState<SupportedLanguage>('English');
  const [lessonDraft, setLessonDraft] = useState('');
  const [activeAssistantTab, setActiveAssistantTab] = useState<AssistantLevel>('beginner');
  const [selectedConceptIdx, setSelectedConceptIdx] = useState<number>(0);

  // Student State
  const [joinCode, setJoinCode] = useState('AI-101');
  const [studentName, setStudentName] = useState('Rohan K.');
  const [studentLang, setStudentLang] = useState<SupportedLanguage>('Kannada');
  const [studentLevel, setStudentLevel] = useState<AssistantLevel>('beginner');
  const [studentQuestion, setStudentQuestion] = useState('');
  const [tutorReply, setTutorReply] = useState<{
    language: SupportedLanguage;
    answer_text: string;
    transliteration: string;
    followup_question: string;
    followup_english: string;
  } | null>(null);
  const [studentCheckAnswer, setStudentCheckAnswer] = useState('');
  const [checkEvaluation, setCheckEvaluation] = useState<{
    understanding_level: string;
    feedback_local: string;
    feedback_english: string;
    misconception_detected: string | null;
  } | null>(null);

  // TwinQuest Concept Sprint State
  const [sprintChallenge, setSprintChallenge] = useState<SprintChallenge | null>(null);
  const [sprintAnswer, setSprintAnswer] = useState('');
  const [sprintStreak, setSprintStreak] = useState(0);
  const [sprintXp, setSprintXp] = useState(0);
  const [sprintResult, setSprintResult] = useState<SprintAnswerResult | null>(null);

  const teacherVoice = useVoice(lessonLang, true);
  const studentVoice = useVoice(studentLang);
  const stopTeacherListening = teacherVoice.stopListening;
  useEffect(() => {
    if (view === 'teacher' && teacherTab === 'create') return stopTeacherListening;
  }, [view, teacherTab, stopTeacherListening]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const hRes = await requestApi('/api/health');
        if (hRes.ok && !cancelled) {
          const h = await safeParseJson(hRes);
          if (typeof h.llm_configured === 'boolean') {
            setMode(h.llm_configured ? 'live_llm' : 'awaiting_api_key');
          } else if (h.mode) {
            setMode(h.mode);
          }
          if (h.model) setModelName(h.model);
        }

      } catch {
        // Classroom loading can proceed if the status endpoint is unavailable.
      }
    })();

    (async () => {
      try {
        const cRes = await requestApi('/api/classrooms/AI-101');
        if (!cancelled) {
          if (!cRes.ok) {
            setApiError(await parseError(cRes));
            return;
          }
          const data = await safeParseJson(cRes);
          if (data.classroom) setClassroom(data.classroom);
          if (data.mode) setMode(data.mode);
        }
      } catch (err) {
        if (!cancelled) {
          setApiError(
            err instanceof Error
              ? err.message
              : 'Could not connect to backend on port 3000. Run python -m uvicorn backend.main:app --host 0.0.0.0 --port 3000 --reload'
          );
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleCreateClassroom = async () => {
    if (!newClassName.trim()) return;
    setApiError(null);
    setLoading(true);
    try {
      const res = await requestApi('/api/classrooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newClassName }),
      });
      if (!res.ok) {
        setApiError(await parseError(res));
        return;
      }
      const data = await safeParseJson(res);
      setClassroom(data.classroom);
      setJoinCode(data.classroom.code);
      setTeacherTab('create');
      setTutorReply(null);
      setCheckEvaluation(null);
      setSprintChallenge(null);
      setSprintResult(null);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Failed to create classroom');
    } finally {
      setLoading(false);
    }
  };

  const handleProcessLesson = async () => {
    if (!classroom || !lessonDraft.trim()) return;
    setApiError(null);
    setLoading(true);
    try {
      const res = await requestApi('/api/lessons/process', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classroom_code: classroom.code,
          language: lessonLang,
          transcript: lessonDraft,
        }),
      });
      if (!res.ok) {
        setApiError(await parseError(res));
        return;
      }
      const data = await safeParseJson(res);
      setClassroom({ ...classroom, lesson: data.lesson });
      setTutorReply(null);
      setCheckEvaluation(null);
      setSprintChallenge(null);
      setSprintResult(null);
      setMode(data.mode || 'live_llm');
      setTeacherTab('assistants');
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Failed to process lesson');
    } finally {
      setLoading(false);
    }
  };

  const handleJoinClassroom = async () => {
    setApiError(null);
    setLoading(true);
    try {
      const res = await requestApi(`/api/classrooms/${joinCode.trim().toUpperCase()}`);
      if (!res.ok) {
        setApiError(await parseError(res));
        return;
      }
      const data = await safeParseJson(res);
      setClassroom(data.classroom);
      setTutorReply(null);
      setCheckEvaluation(null);
      setSprintChallenge(null);
      setSprintResult(null);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Failed to join classroom');
    } finally {
      setLoading(false);
    }
  };

  const handleAskDoubt = async (overrideQuestion?: string) => {
    const q = (overrideQuestion ?? studentQuestion).trim();
    if (!classroom || !q) return;
    setStudentQuestion(q);
    setCheckEvaluation(null);
    setApiError(null);
    setLoading(true);
    try {
      const res = await requestApi('/api/student/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classroom_code: classroom.code,
          student_name: studentName,
          language: studentLang,
          level: studentLevel,
          question: q,
        }),
      });
      if (!res.ok) {
        setApiError(await parseError(res));
        return;
      }
      const data = await safeParseJson(res);
      setTutorReply(data);
      studentVoice.speak(`${data.answer_text} ${data.followup_question}`, studentLang);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Failed to ask doubt');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitComprehensionAnswer = async (overrideAns?: string) => {
    const ans = (overrideAns ?? studentCheckAnswer).trim();
    if (!classroom || !tutorReply || !ans) return;
    setStudentCheckAnswer(ans);
    setApiError(null);
    setLoading(true);
    try {
      const res = await requestApi('/api/student/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classroom_code: classroom.code,
          student_name: studentName,
          language: studentLang,
          question_asked: tutorReply.followup_question,
          student_answer: ans,
        }),
      });
      if (!res.ok) {
        setApiError(await parseError(res));
        return;
      }
      const data = await safeParseJson(res);
      setCheckEvaluation(data);
      if (data.updated_analytics) {
        setClassroom({ ...classroom, analytics: data.updated_analytics });
      }
      studentVoice.speak(data.feedback_local, studentLang);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Failed to evaluate answer');
    } finally {
      setLoading(false);
    }
  };

  const handleNextSprintChallenge = async () => {
    if (!classroom) return;
    setApiError(null);
    setLoading(true);
    try {
      const res = await requestApi('/api/student/sprint/next', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classroom_code: classroom.code,
          student_name: studentName,
          language: studentLang,
          level: studentLevel,
        }),
      });
      if (!res.ok) {
        setApiError(await parseError(res));
        return;
      }
      const data: SprintChallenge = await safeParseJson(res);
      setSprintChallenge(data);
      setSprintResult(null);
      setSprintAnswer('');
      setSprintStreak(data.streak);
      setSprintXp(data.total_xp);
      studentVoice.speak(data.question, data.language);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Failed to load sprint challenge');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitSprintAnswer = async (overrideAns?: string) => {
    const ans = (overrideAns ?? sprintAnswer).trim();
    if (!classroom || !sprintChallenge || !ans || loading || sprintResult) return;
    setSprintAnswer(ans);
    setApiError(null);
    setLoading(true);
    try {
      const res = await requestApi('/api/student/sprint/answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classroom_code: classroom.code,
          student_name: studentName,
          language: sprintChallenge.language,
          challenge_id: sprintChallenge.challenge_id,
          student_answer: ans,
        }),
      });
      if (!res.ok) {
        setApiError(await parseError(res));
        return;
      }
      const data: SprintAnswerResult = await safeParseJson(res);
      setSprintResult(data);
      setSprintStreak(data.streak);
      setSprintXp(data.total_xp);
      setClassroom({ ...classroom, analytics: data.updated_analytics });
      studentVoice.speak(data.feedback_local, sprintChallenge.language);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Failed to submit sprint answer');
    } finally {
      setLoading(false);
    }
  };

  const exportClassroomReport = () => {
    if (!classroom) return;
    const { lesson, analytics } = classroom;
    const lines = [
      `TEACHERTWIN — CLASSROOM UNDERSTANDING REPORT`,
      `Classroom: ${classroom.name} (${classroom.code}) | Teacher: ${classroom.teacher_name}`,
      `Lesson Topic: ${lesson?.topic ?? 'No active lesson'}`,
      `------------------------------------------------------------`,
      `STUDENT UNDERSTANDING DISTRIBUTION (Total: ${analytics.total_students})`,
      `- Strong Understanding: ${analytics.strong} students`,
      `- Partial Understanding: ${analytics.partial} students`,
      `- Needs Additional Support: ${analytics.needs_support} students`,
      ``,
      `KEY CONCEPTS & DETECTED MISCONCEPTIONS`,
      ...analytics.concepts.map(
        (c) =>
          `* ${c.concept} (${c.mastery_pct}% mastery — ${c.status})\n  Misconceptions: ${c.misconceptions.join(' | ')}`
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${classroom.code}-TeacherTwin-Report.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-lavender-field to-lavender-canvas text-lavender-ink">
      <header className="sticky top-0 z-30 bg-lavender-surface/95 backdrop-blur border-b border-lavender-line">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={() => setView('landing')}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="w-9 h-9 rounded-xl bg-lavender-soft border border-lavender-outline flex items-center justify-center text-lavender-strong">
              <BrainCircuit className="w-5 h-5" />
            </div>
            <div>
              <span className="font-bold text-lg tracking-tight text-lavender-ink">
                Teacher<span className="text-lavender-primary">Twin</span>
              </span>
              <span className="hidden sm:inline-block ml-2 text-xs font-medium px-2 py-0.5 rounded-full bg-lavender-soft text-lavender-strong border border-lavender-line">
                Wispr Flow + LLM
              </span>
            </div>
          </button>

          {/* Role Switcher */}
          <nav aria-label="Main navigation" className="order-last flex w-full items-center gap-1 bg-lavender-soft p-1 rounded-xl border border-lavender-line sm:order-none sm:w-auto">
            <button
              onClick={() => setView('landing')}
              aria-current={view === 'landing' ? 'page' : undefined}
              className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition ${
                view === 'landing'
                  ? 'bg-lavender-primary text-white shadow-sm'
                  : 'text-lavender-muted hover:text-lavender-ink'
              }`}
            >
              Overview
            </button>
            <button
              onClick={() => setView('teacher')}
              aria-current={view === 'teacher' ? 'page' : undefined}
              className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition flex items-center gap-1.5 ${
                view === 'teacher'
                  ? 'bg-lavender-primary text-white shadow-sm'
                  : 'text-lavender-muted hover:text-lavender-ink'
              }`}
            >
              <GraduationCap className="w-4 h-4" />
              Teacher Studio
            </button>
            <button
              onClick={() => setView('student')}
              aria-current={view === 'student' ? 'page' : undefined}
              className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition flex items-center gap-1.5 ${
                view === 'student'
                  ? 'bg-lavender-primary text-white shadow-sm'
                  : 'text-lavender-muted hover:text-lavender-ink'
              }`}
            >
              <Mic className="w-4 h-4" />
              Student Tutor & Sprint
            </button>
          </nav>

          {/* LLM Status Pill */}
          <div className="hidden md:flex items-center gap-2">
            {mode === 'live_llm' ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                LLM Configured ({modelName})
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-amber-50 text-amber-900 border border-amber-200">
                <KeyRound className="w-3.5 h-3.5" />
                Set a provider API key in .env
              </span>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        {apiError && (
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-950 flex items-start justify-between gap-4 text-sm">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">Connection / API Notice</div>
                <p className="mt-0.5">{apiError}</p>
              </div>
            </div>
            <button
              onClick={() => setApiError(null)}
              className="text-xs font-semibold underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* ==================== OVERVIEW ==================== */}
        {view === 'landing' && (
          <div className="space-y-8">
            <div className="rounded-3xl bg-gradient-to-br from-lavender-surface via-lavender-soft to-lavender-glow p-6 sm:p-12 border border-lavender-outline shadow-sm">
              <div className="max-w-3xl space-y-5">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-lavender-surface text-lavender-strong text-xs font-semibold border border-lavender-line">
                  <Sparkles className="w-3.5 h-3.5" />
                  Kannada, Hindi, Tamil, Telugu, Malayalam & English • Wispr Flow Compatible
                </div>
                <h1 className="text-3xl sm:text-5xl font-bold tracking-tight leading-tight text-lavender-ink">
                  One Teacher. <span className="text-lavender-primary">Multiple Multilingual</span> Learning Assistants.
                </h1>
                <p className="text-lavender-muted text-base sm:text-lg leading-relaxed">
                  Speak or dictate a lesson via Wispr Flow, generate Beginner, Intermediate, and Advanced AI
                  assistants via LLM, let students ask doubts or play <strong>TwinQuest Concept Sprints</strong> in
                  Kannada and other Indian languages, and inspect live classroom misconceptions.
                </p>

                <div className="pt-2 flex flex-wrap gap-3">
                  <button
                    onClick={() => {
                      setView('teacher');
                      setTeacherTab('create');
                    }}
                    className="px-5 py-3 rounded-xl bg-lavender-primary hover:bg-lavender-strong text-white font-semibold text-sm flex items-center gap-2 shadow-sm transition"
                  >
                    <Mic className="w-4 h-4" />
                    Step 1: Teacher Studio
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => {
                      setView('student');
                      setStudentTab('sprint');
                    }}
                    className="px-5 py-3 rounded-xl bg-lavender-surface hover:bg-lavender-soft text-lavender-strong font-semibold text-sm flex items-center gap-2 border border-lavender-outline transition"
                  >
                    <Trophy className="w-4 h-4 text-lavender-primary" />
                    Step 2: Student Tutor & TwinQuest Sprint
                  </button>
                </div>
              </div>
            </div>

            <div className="grid md:grid-cols-3 gap-6">
              <div className="bg-lavender-surface rounded-2xl p-6 border border-lavender-line shadow-sm space-y-2.5">
                <div className="w-10 h-10 rounded-xl bg-lavender-soft text-lavender-primary flex items-center justify-center">
                  <Mic className="w-5 h-5" />
                </div>
                <h3 className="font-bold text-base text-lavender-ink">1. Voice Lesson to 3 Levels</h3>
                <p className="text-sm text-lavender-muted leading-relaxed">
                  Record or dictate lessons with Wispr Flow and generate Beginner, Intermediate, and Advanced
                  assistants grounded in your lecture.
                </p>
              </div>

              <div className="bg-lavender-surface rounded-2xl p-6 border border-lavender-line shadow-sm space-y-2.5">
                <div className="w-10 h-10 rounded-xl bg-lavender-soft text-lavender-primary flex items-center justify-center">
                  <Flame className="w-5 h-5" />
                </div>
                <h3 className="font-bold text-base text-lavender-ink">2. Multilingual Voice + TwinQuest</h3>
                <p className="text-sm text-lavender-muted leading-relaxed">
                  Students switch to Kannada or other Indian languages, ask doubts by voice, and play fast XP & streak
                  Concept Sprints.
                </p>
              </div>

              <div className="bg-lavender-surface rounded-2xl p-6 border border-lavender-line shadow-sm space-y-2.5">
                <div className="w-10 h-10 rounded-xl bg-lavender-soft text-lavender-primary flex items-center justify-center">
                  <BrainCircuit className="w-5 h-5" />
                </div>
                <h3 className="font-bold text-base text-lavender-ink">3. Live Understanding Intelligence</h3>
                <p className="text-sm text-lavender-muted leading-relaxed">
                  Spoken comprehension checks and sprint answers update classroom counts, misconceptions, and
                  exportable reports in real time.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* ==================== TEACHER STUDIO ==================== */}
        {view === 'teacher' && classroom && (
          <div className="space-y-6">
            <div className="bg-lavender-surface rounded-2xl p-5 border border-lavender-line shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className="text-xl font-bold text-lavender-ink">{classroom.name}</h2>
                  <span className="font-mono text-sm font-bold px-3 py-0.5 rounded-lg bg-lavender-soft text-lavender-strong border border-lavender-outline">
                    Code: {classroom.code}
                  </span>
                </div>
                <p className="text-xs text-lavender-muted mt-1">
                  Teacher: {classroom.teacher_name} • Active Lesson: <strong>{classroom.lesson?.topic ?? 'No active lesson'}</strong>
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'create', label: '1. Voice Lesson', icon: Mic },
                  { id: 'assistants', label: '2. 3 Assistants', icon: Layers },
                  { id: 'intelligence', label: '3. Understanding', icon: BrainCircuit },
                  { id: 'report', label: '4. Report', icon: Download },
                ].map((tab) => {
                  const Icon = tab.icon;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setTeacherTab(tab.id as TeacherTab)}
                      className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition ${
                        teacherTab === tab.id
                          ? 'bg-lavender-primary text-white shadow-sm'
                          : 'bg-lavender-soft text-lavender-muted hover:bg-lavender-glow'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {teacherTab === 'create' && (
              <div className="grid lg:grid-cols-3 gap-6">
                <div className="bg-lavender-surface rounded-2xl p-6 border border-lavender-line shadow-sm space-y-4">
                  <h3 className="font-bold text-base text-lavender-ink flex items-center gap-2">
                    <PlusCircle className="w-4 h-4 text-lavender-primary" />
                    Classroom Setup
                  </h3>
                  <div>
                    <label className="block text-xs font-semibold text-lavender-muted mb-1">Classroom Name</label>
                    <input
                      value={newClassName}
                      onChange={(e) => setNewClassName(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl border border-lavender-outline bg-lavender-field text-sm"
                    />
                  </div>
                  <button
                    onClick={handleCreateClassroom}
                    disabled={loading}
                    className="w-full py-2.5 rounded-xl bg-lavender-primary hover:bg-lavender-strong text-white text-sm font-semibold transition"
                  >
                    Create / Activate Classroom
                  </button>
                </div>

                <div className="lg:col-span-2 bg-lavender-surface rounded-2xl p-6 border border-lavender-line shadow-sm space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="font-bold text-lg text-lavender-ink">Speak or Dictate Lesson</h3>
                      <p className="text-xs text-lavender-muted">
                        Use the microphone or dictate directly with Wispr Flow into the lesson box.
                      </p>
                    </div>
                    <select
                      value={lessonLang}
                      onChange={(e) => setLessonLang(e.target.value as SupportedLanguage)}
                      className="px-3 py-2 rounded-xl border border-lavender-outline text-xs font-semibold bg-lavender-field"
                    >
                      {LANGUAGES.map((l) => (
                        <option key={l.name} value={l.name}>
                          {l.name} ({l.native})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="rounded-2xl bg-lavender-soft border border-lavender-line p-5 flex items-center gap-5">
                    <div className="relative">
                      {teacherVoice.isListening && (
                        <span className="absolute inset-0 rounded-full bg-rose-400 mic-pulse" />
                      )}
                      <button
                        onClick={() =>
                          teacherVoice.isListening
                            ? teacherVoice.stopListening()
                            : teacherVoice.startListening((spoken) =>
                                setLessonDraft([lessonDraft.trim(), spoken].filter(Boolean).join(' '))
                              )
                        }
                        className={`relative z-10 w-14 h-14 rounded-full flex items-center justify-center text-white shadow-sm transition ${
                          teacherVoice.isListening
                            ? 'bg-rose-600 hover:bg-rose-500'
                            : 'bg-lavender-primary hover:bg-lavender-strong'
                        }`}
                      >
                        {teacherVoice.isListening ? (
                          <MicOff className="w-6 h-6" />
                        ) : (
                          <Mic className="w-6 h-6" />
                        )}
                      </button>
                    </div>
                    <div className="text-xs sm:text-sm">
                      <div className="font-bold text-lavender-ink">
                        {teacherVoice.isListening ? 'Listening… Click the mic to stop' : 'Click Mic or Dictate with Wispr Flow'}
                      </div>
                      <p className="text-lavender-muted mt-0.5">
                        {teacherVoice.voiceError || 'Focus the transcript box below and speak naturally.'}
                      </p>
                    </div>
                  </div>

                  <textarea
                    rows={4}
                    value={lessonDraft}
                    readOnly={teacherVoice.isListening}
                    onChange={(e) => setLessonDraft(e.target.value)}
                    placeholder="Enter the lesson transcript. The assistants will use this text."
                    className="w-full p-3.5 rounded-xl border border-lavender-outline bg-lavender-field text-sm leading-relaxed"
                  />

                  <div className="flex justify-end">
                    <button
                      onClick={handleProcessLesson}
                      disabled={loading || teacherVoice.isListening || !lessonDraft.trim()}
                      className="px-6 py-3 rounded-xl bg-lavender-primary hover:bg-lavender-strong text-white font-semibold text-sm flex items-center gap-2 disabled:opacity-50"
                    >
                      <Sparkles className="w-4 h-4" />
                      {loading ? 'Calling LLM...' : 'Generate 3 Assistants via LLM'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {teacherTab === 'assistants' && !classroom.lesson && (
              <p className="bg-lavender-surface rounded-2xl p-6 border border-lavender-line">
                Enter a transcript and generate assistants in Voice Lesson to see them here.
              </p>
            )}
            {teacherTab === 'assistants' && classroom.lesson && (
              <div className="bg-lavender-surface rounded-2xl p-6 border border-lavender-line shadow-sm space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-lavender-soft pb-4">
                  <div>
                    <h3 className="text-xl font-bold text-lavender-ink">{classroom.lesson.topic}</h3>
                    <p className="text-xs text-lavender-muted mt-0.5">{classroom.lesson.raw_transcript}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {classroom.lesson.key_concepts.map((kc, idx) => (
                      <span
                        key={idx}
                        className="text-xs font-medium px-3 py-1 rounded-full bg-lavender-soft text-lavender-strong border border-lavender-line"
                      >
                        {kc}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="grid sm:grid-cols-3 gap-3">
                  {(['beginner', 'intermediate', 'advanced'] as AssistantLevel[]).map((lvl) => (
                    <button
                      key={lvl}
                      onClick={() => setActiveAssistantTab(lvl)}
                      className={`p-4 rounded-xl border text-left capitalize font-bold text-sm transition ${
                        activeAssistantTab === lvl
                          ? 'border-lavender-primary bg-lavender-soft text-lavender-strong'
                          : 'border-lavender-line bg-lavender-surface text-lavender-muted'
                      }`}
                    >
                      {lvl} Assistant
                    </button>
                  ))}
                </div>

                {(() => {
                  const active = classroom.lesson?.assistants[activeAssistantTab];
                  if (!active) return null;
                  return (
                    <div className="rounded-2xl bg-lavender-field border border-lavender-line p-6 space-y-4">
                      <div className="flex items-center justify-between">
                        <h4 className="font-bold text-base text-lavender-ink">{active.title}</h4>
                        <button
                          onClick={() => teacherVoice.speak(active.explanation, 'English')}
                          className="px-3 py-1.5 rounded-lg bg-lavender-surface border border-lavender-outline text-xs font-semibold flex items-center gap-1.5 text-lavender-strong"
                        >
                          <Volume2 className="w-3.5 h-3.5 text-lavender-primary" />
                          Speak Aloud
                        </button>
                      </div>
                      <p className="text-sm text-lavender-ink leading-relaxed">{active.explanation}</p>
                      <div className="p-4 rounded-xl bg-lavender-surface border border-lavender-line text-sm">
                        <strong>Example:</strong> {active.example}
                      </div>
                      <div className="p-4 rounded-xl bg-lavender-soft border border-lavender-outline text-sm text-lavender-ink">
                        <strong className="text-lavender-strong">Check Question:</strong> {active.check_question}
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

            {teacherTab === 'intelligence' && (
              <div className="space-y-6">
                <div className="grid sm:grid-cols-4 gap-4">
                  <div className="bg-lavender-surface rounded-2xl p-5 border border-lavender-line">
                    <div className="text-xs font-semibold text-lavender-muted flex items-center gap-1.5">
                      <Users className="w-4 h-4 text-lavender-primary" /> Total Evaluated
                    </div>
                    <div className="text-3xl font-bold mt-2">{classroom.analytics.total_students}</div>
                  </div>
                  <div className="bg-emerald-50/80 rounded-2xl p-5 border border-emerald-200">
                    <div className="text-xs font-semibold text-emerald-900 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Strong
                    </div>
                    <div className="text-3xl font-bold text-emerald-950 mt-2">{classroom.analytics.strong}</div>
                  </div>
                  <div className="bg-amber-50/80 rounded-2xl p-5 border border-amber-200">
                    <div className="text-xs font-semibold text-amber-900 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-amber-600" /> Partial
                    </div>
                    <div className="text-3xl font-bold text-amber-950 mt-2">{classroom.analytics.partial}</div>
                  </div>
                  <div className="bg-rose-50/80 rounded-2xl p-5 border border-rose-200">
                    <div className="text-xs font-semibold text-rose-900 flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4 text-rose-600" /> Needs Support
                    </div>
                    <div className="text-3xl font-bold text-rose-950 mt-2">{classroom.analytics.needs_support}</div>
                  </div>
                </div>

                <div className="grid lg:grid-cols-5 gap-6">
                  <div className="lg:col-span-2 bg-lavender-surface rounded-2xl p-6 border border-lavender-line space-y-3">
                    <h3 className="font-bold text-base text-lavender-ink">Concepts (Click to Inspect)</h3>
                    {classroom.analytics.concepts.map((c, idx) => (
                      <button
                        key={idx}
                        onClick={() => setSelectedConceptIdx(idx)}
                        className={`w-full text-left p-4 rounded-xl border transition ${
                          selectedConceptIdx === idx
                            ? 'border-lavender-primary bg-lavender-soft'
                            : 'border-lavender-line bg-lavender-surface'
                        }`}
                      >
                        <div className="flex justify-between text-sm font-bold">
                          <span>{c.concept}</span>
                          <span>{c.mastery_pct}%</span>
                        </div>
                        <div className="w-full h-2 bg-lavender-soft rounded-full overflow-hidden my-2">
                          <div
                            className="h-full bg-lavender-primary"
                            style={{ width: `${c.mastery_pct}%` }}
                          />
                        </div>
                        <span className="text-xs text-lavender-muted">{c.status}</span>
                      </button>
                    ))}
                  </div>

                  <div className="lg:col-span-3 bg-lavender-surface rounded-2xl p-6 border border-lavender-line space-y-4">
                    <h4 className="font-bold text-base text-lavender-ink">
                      Misconceptions: {classroom.analytics.concepts[selectedConceptIdx]?.concept}
                    </h4>
                    <ul className="space-y-2">
                      {classroom.analytics.concepts[selectedConceptIdx]?.misconceptions.map((m, i) => (
                        <li key={i} className="p-3 rounded-xl bg-rose-50 border border-rose-100 text-sm">
                          {m}
                        </li>
                      ))}
                    </ul>
                    <div className="pt-2 space-y-2">
                      <h4 ref={recentResponsesHeading} tabIndex={-1} className="text-xs font-bold uppercase text-lavender-muted">
                        Recent Student Responses
                      </h4>
                      {classroom.analytics.recent_interactions.map((item, i) => (
                        <div key={i} className="p-3 rounded-xl border border-lavender-line bg-lavender-field text-xs flex justify-between gap-2">
                          <div>
                            <strong>{item.student}</strong> ({item.language}): “{item.question}”
                          </div>
                          <span className="font-semibold text-lavender-strong shrink-0">{item.evaluation}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {teacherTab === 'report' && (
              <div className="bg-lavender-surface rounded-2xl p-6 border border-lavender-line flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-lg text-lavender-ink">Export Classroom Report</h3>
                  <p className="text-xs text-lavender-muted">Downloads summary of student understanding and misconceptions.</p>
                </div>
                <button
                  onClick={exportClassroomReport}
                  className="px-4 py-2.5 rounded-xl bg-lavender-primary hover:bg-lavender-strong text-white text-xs font-semibold flex items-center gap-2"
                >
                  <Download className="w-4 h-4" /> Export .TXT
                </button>
              </div>
            )}
          </div>
        )}

        {/* ==================== STUDENT TUTOR & TWINQUEST SPRINT ==================== */}
        {view === 'student' && classroom && (
          <div className="grid lg:grid-cols-3 gap-6">
            <div className="bg-lavender-surface rounded-2xl p-6 border border-lavender-line space-y-5 h-fit">
              <div className="space-y-2">
                <label className="block text-xs font-bold text-lavender-muted flex items-center gap-1.5">
                  <BookOpen className="w-4 h-4 text-lavender-primary" /> Classroom Code
                </label>
                <div className="flex gap-2">
                  <input
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-xl border border-lavender-outline bg-lavender-field font-mono text-sm uppercase"
                  />
                  <button
                    onClick={handleJoinClassroom}
                    className="px-4 py-2 rounded-xl bg-lavender-primary text-white text-xs font-semibold"
                  >
                    Join
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-lavender-muted mb-1">Student Name</label>
                <input
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-lavender-outline bg-lavender-field text-sm"
                />
              </div>

              {/* Streak & XP Pill */}
              <div className="p-3.5 rounded-xl bg-lavender-soft border border-lavender-line flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-bold text-lavender-strong">
                  <Flame className="w-4 h-4 text-amber-500" />
                  Streak: {sprintStreak}
                </div>
                <div className="flex items-center gap-1.5 text-xs font-bold text-lavender-strong">
                  <Trophy className="w-4 h-4 text-lavender-primary" />
                  {sprintXp} XP
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-lavender-muted mb-2">Language</label>
                <div className="grid grid-cols-2 gap-2">
                  {LANGUAGES.map((l) => (
                    <button
                      key={l.name}
                      onClick={() => setStudentLang(l.name)}
                      className={`px-3 py-2 rounded-xl border text-left text-xs font-semibold transition ${
                        studentLang === l.name
                          ? 'bg-lavender-primary text-white border-lavender-primary'
                          : 'bg-lavender-field text-lavender-muted border-lavender-line'
                      }`}
                    >
                      <div>{l.name}</div>
                      <div className="opacity-80 font-normal">{l.native}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-lavender-muted mb-2">Level</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['beginner', 'intermediate', 'advanced'] as AssistantLevel[]).map((lvl) => (
                    <button
                      key={lvl}
                      onClick={() => setStudentLevel(lvl)}
                      className={`py-2 rounded-lg text-xs font-semibold capitalize border ${
                        studentLevel === lvl
                          ? 'bg-lavender-strong text-white border-lavender-strong'
                          : 'bg-lavender-field text-lavender-muted border-lavender-line'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="lg:col-span-2 space-y-6">
              {/* Mode Switcher: Voice Doubt vs TwinQuest Concept Sprint */}
              <div className="flex gap-2 bg-lavender-surface p-1.5 rounded-2xl border border-lavender-line w-fit">
                <button
                  onClick={() => setStudentTab('doubt')}
                  className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-1.5 ${
                    studentTab === 'doubt'
                      ? 'bg-lavender-primary text-white'
                      : 'text-lavender-muted hover:text-lavender-ink'
                  }`}
                >
                  <Globe className="w-4 h-4" /> Voice Doubt & Check
                </button>
                <button
                  onClick={() => setStudentTab('sprint')}
                  className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-1.5 ${
                    studentTab === 'sprint'
                      ? 'bg-lavender-primary text-white'
                      : 'text-lavender-muted hover:text-lavender-ink'
                  }`}
                >
                  <Trophy className="w-4 h-4" /> TwinQuest Sprint
                </button>
              </div>

              {studentTab === 'doubt' && (
                <>
                  <div className="bg-lavender-surface rounded-2xl p-6 border border-lavender-line space-y-5">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-xs font-bold uppercase text-lavender-primary">{studentLang} Voice Tutor</span>
                        <h3 className="text-lg font-bold text-lavender-ink">Ask Your Question</h3>
                      </div>
                      {studentVoice.isSpeaking && (
                        <button
                          onClick={studentVoice.stopSpeaking}
                          className="px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold flex items-center gap-1"
                        >
                          <Square className="w-3 h-3" /> Stop
                        </button>
                      )}
                    </div>

                    <div className="rounded-2xl bg-lavender-soft border border-lavender-line p-5 flex items-center gap-5">
                      <div className="relative">
                        {studentVoice.isListening && (
                          <span className="absolute inset-0 rounded-full bg-rose-400 mic-pulse" />
                        )}
                        <button
                          onClick={() =>
                            studentVoice.isListening
                              ? studentVoice.stopListening()
                              : studentVoice.startListening((spoken) => handleAskDoubt(spoken))
                          }
                          className={`relative z-10 w-14 h-14 rounded-full flex items-center justify-center text-white shadow-sm ${
                            studentVoice.isListening
                              ? 'bg-rose-600 hover:bg-rose-500'
                              : 'bg-lavender-primary hover:bg-lavender-strong'
                          }`}
                        >
                          {studentVoice.isListening ? (
                            <MicOff className="w-6 h-6" />
                          ) : (
                            <Mic className="w-6 h-6" />
                          )}
                        </button>
                      </div>
                      <div className="text-xs sm:text-sm">
                        <div className="font-bold text-lavender-ink">
                          {studentVoice.isListening
                            ? `Listening in ${studentLang}...`
                            : 'Speak with Mic or Dictate via Wispr Flow'}
                        </div>
                        <p className="text-lavender-muted mt-0.5">
                          {studentVoice.voiceError || 'Ask in Kannada, English, or any supported language.'}
                        </p>
                      </div>
                    </div>

                    <div className="flex gap-2">
                      <input
                        value={studentQuestion}
                        onChange={(e) => setStudentQuestion(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleAskDoubt()}
                        placeholder={`Speak with Wispr Flow or type your question in ${studentLang}...`}
                        className="flex-1 px-3.5 py-2.5 rounded-xl border border-lavender-outline bg-lavender-field text-sm"
                      />
                      <button
                        onClick={() => handleAskDoubt()}
                        disabled={loading}
                        className="px-4 py-2.5 rounded-xl bg-lavender-primary hover:bg-lavender-strong text-white text-sm font-semibold flex items-center gap-1.5"
                      >
                        <Send className="w-4 h-4" />
                        {loading ? 'Thinking...' : 'Ask'}
                      </button>
                    </div>
                  </div>

                  {tutorReply && (
                    <div className="bg-lavender-surface rounded-2xl p-6 border border-lavender-outline space-y-5">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <span className="text-xs font-bold uppercase text-lavender-primary">
                            Response ({studentLang})
                          </span>
                          <p className="text-base text-lavender-ink leading-relaxed mt-2 font-medium">
                            {tutorReply.answer_text}
                          </p>
                          <p className="text-xs text-lavender-muted mt-2 italic">{tutorReply.transliteration}</p>
                        </div>
                        <button
                          onClick={() => studentVoice.speak(tutorReply.answer_text, studentLang)}
                          className="px-3 py-2 rounded-xl bg-lavender-soft text-lavender-strong border border-lavender-outline text-xs font-semibold flex items-center gap-1.5 shrink-0"
                        >
                          <Volume2 className="w-4 h-4" /> Replay
                        </button>
                      </div>

                      <div className="rounded-2xl bg-lavender-soft border border-lavender-line p-5 space-y-3">
                        <div className="text-xs font-bold uppercase text-lavender-strong">Understanding Check</div>
                        <p className="text-sm font-semibold text-lavender-ink">{tutorReply.followup_question}</p>
                        {tutorReply.language !== 'English' &&
                          tutorReply.followup_english.trim().toLowerCase() !==
                            tutorReply.followup_question.trim().toLowerCase() && (
                            <p className="text-xs text-lavender-muted" lang="en">
                              {tutorReply.followup_english}
                            </p>
                          )}

                        <div className="flex gap-2 pt-2">
                          <button
                            onClick={() =>
                              studentVoice.startListening((spoken) => handleSubmitComprehensionAnswer(spoken))
                            }
                            className="px-3.5 py-2 rounded-xl bg-lavender-primary hover:bg-lavender-strong text-white text-xs font-semibold flex items-center gap-1.5"
                          >
                            <Mic className="w-3.5 h-3.5" /> Speak Answer
                          </button>
                          <input
                            value={studentCheckAnswer}
                            onChange={(e) => setStudentCheckAnswer(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && handleSubmitComprehensionAnswer()}
                            placeholder="Speak with Wispr Flow or type your answer..."
                            className="flex-1 px-3 py-2 rounded-xl bg-lavender-surface border border-lavender-outline text-sm"
                          />
                          <button
                            onClick={() => handleSubmitComprehensionAnswer()}
                            disabled={loading || !studentCheckAnswer.trim()}
                            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                          >
                            {loading ? 'Evaluating…' : 'Evaluate'}
                          </button>
                        </div>
                      </div>

                      {checkEvaluation && (
                        <div className="p-4 rounded-xl bg-lavender-soft border border-lavender-outline text-lavender-ink space-y-1">
                          <div className="flex items-center justify-between font-bold text-sm">
                            <span>{checkEvaluation.understanding_level}</span>
                            <button
                              onClick={() => {
                                focusRecentResponses.current = true;
                                setView('teacher');
                                setTeacherTab('intelligence');
                              }}
                              className="text-xs underline text-lavender-strong"
                            >
                              See in Teacher Dashboard →
                            </button>
                          </div>
                          <p className="text-sm">{checkEvaluation.feedback_local}</p>
                          <p className="text-xs text-lavender-muted">{checkEvaluation.feedback_english}</p>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              {studentTab === 'sprint' && (
                <div className="bg-lavender-surface rounded-2xl p-6 border border-lavender-line space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span className="text-xs font-bold uppercase text-lavender-primary">
                        Interactive Game Mode • {studentLang}
                      </span>
                      <h3 className="text-lg font-bold text-lavender-ink">TwinQuest Concept Sprint</h3>
                    </div>
                    <button
                      onClick={handleNextSprintChallenge}
                      disabled={loading}
                      className="px-4 py-2 rounded-xl bg-lavender-primary hover:bg-lavender-strong text-white text-xs font-semibold flex items-center gap-1.5"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      {loading ? 'Generating...' : sprintChallenge ? 'Next Challenge' : 'Start Sprint'}
                    </button>
                  </div>

                  {!sprintChallenge ? (
                    <div className="p-6 rounded-2xl bg-lavender-field border border-lavender-line text-sm text-lavender-muted">
                      Tap <strong>Start Sprint</strong> to get a fast LLM-generated question in{' '}
                      <strong>{studentLang}</strong> on <strong>{classroom.lesson?.topic ?? 'your teacher’s next lesson'}</strong>, earn XP, build
                      streaks, and update the classroom understanding dashboard.
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="p-5 rounded-2xl bg-lavender-soft border border-lavender-line space-y-2">
                        <div className="flex items-center justify-between text-xs font-bold text-lavender-strong">
                          <span>Concept: {sprintChallenge.concept}</span>
                        </div>
                        <p className="text-base font-bold text-lavender-ink">{sprintChallenge.question}</p>
                      </div>

                      <div className="flex gap-2">
                        <button
                          onClick={() =>
                            studentVoice.startListening((spoken) => handleSubmitSprintAnswer(spoken))
                          }
                          disabled={loading || !!sprintResult}
                          className="px-3.5 py-2.5 rounded-xl bg-lavender-soft hover:bg-lavender-glow text-lavender-strong border border-lavender-outline text-xs font-semibold flex items-center gap-1.5"
                        >
                          <Mic className="w-4 h-4" /> Speak
                        </button>
                        <input
                          value={sprintAnswer}
                          disabled={loading || !!sprintResult}
                          onChange={(e) => setSprintAnswer(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && handleSubmitSprintAnswer()}
                          placeholder="Speak with Wispr Flow or type your sprint answer..."
                          className="flex-1 px-3.5 py-2.5 rounded-xl border border-lavender-outline bg-lavender-field text-sm"
                        />
                        <button
                          onClick={() => handleSubmitSprintAnswer()}
                          disabled={loading || !!sprintResult}
                          className="px-4 py-2.5 rounded-xl bg-lavender-primary hover:bg-lavender-strong text-white text-xs font-semibold"
                        >
                          Submit
                        </button>
                      </div>

                      {sprintResult && (
                        <div className="p-4 rounded-xl bg-lavender-field border border-lavender-outline space-y-2 text-sm">
                          <div className="flex items-center justify-between font-bold">
                            <span>
                              {sprintResult.correct ? 'Correct!' : 'Keep Going!'} (+{sprintResult.xp_awarded} XP)
                            </span>
                            <span className="text-lavender-primary">
                              Streak: {sprintResult.streak} | Total XP: {sprintResult.total_xp}
                            </span>
                          </div>
                          <p>{sprintResult.feedback_local}</p>
                          <p className="text-xs text-lavender-muted">{sprintResult.explanation_local}</p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
