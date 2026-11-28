import { useEffect, useState } from 'react';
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
import type { AssistantLevel, Classroom, SupportedLanguage } from './types.ts';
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

interface SprintChallenge {
  challenge_id: string;
  concept: string;
  question: string;
  hint: string;
  xp_reward: number;
}

interface SprintResult {
  is_correct: boolean;
  understanding_level: string;
  xp_earned: number;
  streak: number;
  total_xp: number;
  feedback_local: string;
  feedback_english: string;
  misconception_detected: string | null;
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
  const [studentTab, setStudentTab] = useState<StudentModeTab>('doubt');
  const [mode, setMode] = useState<string>('awaiting_api_key');
  const [modelName, setModelName] = useState<string>('gemini-3.8-flash');
  const [classroom, setClassroom] = useState<Classroom | null>(null);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  // Teacher State
  const [newClassName, setNewClassName] = useState('AI Fundamentals');
  const [lessonLang, setLessonLang] = useState<SupportedLanguage>('English');
  const [lessonDraft, setLessonDraft] = useState(
    'Today I am teaching Binary Search. It is an algorithm used to find an element in a sorted array by repeatedly dividing the search space into two halves.'
  );
  const [activeAssistantTab, setActiveAssistantTab] = useState<AssistantLevel>('beginner');
  const [selectedConceptIdx, setSelectedConceptIdx] = useState<number>(0);

  // Student State
  const [joinCode, setJoinCode] = useState('AI-101');
  const [studentName, setStudentName] = useState('Rohan K.');
  const [studentLang, setStudentLang] = useState<SupportedLanguage>('Kannada');
  const [studentLevel, setStudentLevel] = useState<AssistantLevel>('beginner');
  const [studentQuestion, setStudentQuestion] = useState('');
  const [tutorReply, setTutorReply] = useState<{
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
  const [showSprintHint, setShowSprintHint] = useState(false);
  const [sprintAnswer, setSprintAnswer] = useState('');
  const [sprintStreak, setSprintStreak] = useState(0);
  const [sprintXp, setSprintXp] = useState(0);
  const [sprintResult, setSprintResult] = useState<SprintResult | null>(null);

  const teacherVoice = useVoice(lessonLang);
  const studentVoice = useVoice(studentLang);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const hRes = await fetch('/api/health');
        if (hRes.ok && !cancelled) {
          const h = await safeParseJson(hRes);
          if (typeof h.llm_configured === 'boolean') {
            setMode(h.llm_configured ? 'live_llm' : 'awaiting_api_key');
          } else if (h.mode) {
            setMode(h.mode);
          }
          if (h.model) setModelName(h.model);
        }

        const cRes = await fetch('/api/classrooms/AI-101');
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
      const res = await fetch('/api/classrooms', {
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
      const res = await fetch('/api/lessons/process', {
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
      const res = await fetch(`/api/classrooms/${joinCode.trim().toUpperCase()}`);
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
      const res = await fetch('/api/student/ask', {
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
      const res = await fetch('/api/student/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classroom_code: classroom.code,
          student_name: studentName,
          language: studentLang,
          question_asked: tutorReply.followup_english,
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
    setSprintResult(null);
    setSprintAnswer('');
    setShowSprintHint(false);
    setLoading(true);
    try {
      const res = await fetch('/api/student/sprint/next', {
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
      const data = await safeParseJson(res);
      setSprintChallenge(data);
      studentVoice.speak(data.question, studentLang);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Failed to load sprint challenge');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitSprintAnswer = async (overrideAns?: string) => {
    const ans = (overrideAns ?? sprintAnswer).trim();
    if (!classroom || !sprintChallenge || !ans) return;
    setSprintAnswer(ans);
    setApiError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/student/sprint/answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classroom_code: classroom.code,
          student_name: studentName,
          language: studentLang,
          level: studentLevel,
          challenge_id: sprintChallenge.challenge_id,
          concept: sprintChallenge.concept,
          question: sprintChallenge.question,
          answer: ans,
          current_streak: sprintStreak,
          current_xp: sprintXp,
        }),
      });
      if (!res.ok) {
        setApiError(await parseError(res));
        return;
      }
      const data = await safeParseJson(res);
      setSprintResult(data);
      if (typeof data.streak === 'number') setSprintStreak(data.streak);
      if (typeof data.total_xp === 'number') setSprintXp(data.total_xp);
      if (data.updated_analytics) {
        setClassroom({ ...classroom, analytics: data.updated_analytics });
      }
      studentVoice.speak(data.feedback_local, studentLang);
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
      `Lesson Topic: ${lesson.topic}`,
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
    <div className="min-h-screen flex flex-col bg-[#FAF8FF] text-[#24163A]">
      {/* Bright Lavender-White Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#E6DDFB]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            onClick={() => setView('landing')}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="w-9 h-9 rounded-xl bg-[#F3EEFF] border border-[#D8C7FA] flex items-center justify-center text-[#5B21B6]">
              <BrainCircuit className="w-5 h-5" />
            </div>
            <div>
              <span className="font-bold text-lg tracking-tight text-[#24163A]">
                Teacher<span className="text-[#6D28D9]">Twin</span>
              </span>
              <span className="hidden sm:inline-block ml-2 text-xs font-medium px-2 py-0.5 rounded-full bg-[#F3EEFF] text-[#5B21B6] border border-[#DDD0FA]">
                Wispr Flow + LLM
              </span>
            </div>
          </button>

          {/* Role Switcher */}
          <div className="flex items-center gap-1.5 bg-[#F3EEFF] p-1 rounded-xl border border-[#E2D6FC]">
            <button
              onClick={() => setView('landing')}
              className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition ${
                view === 'landing'
                  ? 'bg-white text-[#3B1673] shadow-sm border border-[#E2D6FC]'
                  : 'text-[#5B4B78] hover:text-[#24163A]'
              }`}
            >
              Overview
            </button>
            <button
              onClick={() => setView('teacher')}
              className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition flex items-center gap-1.5 ${
                view === 'teacher'
                  ? 'bg-[#6D28D9] text-white shadow-sm'
                  : 'text-[#5B4B78] hover:text-[#24163A]'
              }`}
            >
              <GraduationCap className="w-4 h-4" />
              Teacher Studio
            </button>
            <button
              onClick={() => setView('student')}
              className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition flex items-center gap-1.5 ${
                view === 'student'
                  ? 'bg-[#7C3AED] text-white shadow-sm'
                  : 'text-[#5B4B78] hover:text-[#24163A]'
              }`}
            >
              <Mic className="w-4 h-4" />
              Student Tutor & Sprint
            </button>
          </div>

          {/* LLM Status Pill */}
          <div className="hidden md:flex items-center gap-2">
            {mode === 'live_llm' ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                LLM Active ({modelName})
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-amber-50 text-amber-900 border border-amber-200">
                <KeyRound className="w-3.5 h-3.5" />
                Set LLM_API_KEY in .env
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
            <div className="rounded-3xl bg-gradient-to-br from-white via-[#F6F1FF] to-[#EDE4FF] p-8 sm:p-12 border border-[#DECFFC] shadow-sm">
              <div className="max-w-3xl space-y-5">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white text-[#5B21B6] text-xs font-semibold border border-[#DDD0FA]">
                  <Sparkles className="w-3.5 h-3.5" />
                  Kannada, Hindi, Tamil, Telugu, Malayalam & English • Wispr Flow Compatible
                </div>
                <h1 className="text-3xl sm:text-5xl font-bold tracking-tight leading-tight text-[#24163A]">
                  One Teacher. <span className="text-[#6D28D9]">Multiple Multilingual</span> Learning Assistants.
                </h1>
                <p className="text-[#4C3B69] text-base sm:text-lg leading-relaxed">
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
                    className="px-5 py-3 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white font-semibold text-sm flex items-center gap-2 shadow-sm transition"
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
                    className="px-5 py-3 rounded-xl bg-white hover:bg-[#F3EEFF] text-[#4C1D95] font-semibold text-sm flex items-center gap-2 border border-[#D5C3FA] transition"
                  >
                    <Trophy className="w-4 h-4 text-[#6D28D9]" />
                    Step 2: Student Tutor & TwinQuest Sprint
                  </button>
                </div>
              </div>
            </div>

            <div className="grid md:grid-cols-3 gap-6">
              <div className="bg-white rounded-2xl p-6 border border-[#E6DDFB] shadow-sm space-y-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#F3EEFF] text-[#6D28D9] flex items-center justify-center">
                  <Mic className="w-5 h-5" />
                </div>
                <h3 className="font-bold text-base text-[#24163A]">1. Voice Lesson to 3 Levels</h3>
                <p className="text-sm text-[#5B4B78] leading-relaxed">
                  Record or dictate lessons with Wispr Flow and generate Beginner, Intermediate, and Advanced
                  assistants grounded in your lecture.
                </p>
              </div>

              <div className="bg-white rounded-2xl p-6 border border-[#E6DDFB] shadow-sm space-y-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#F3EEFF] text-[#6D28D9] flex items-center justify-center">
                  <Flame className="w-5 h-5" />
                </div>
                <h3 className="font-bold text-base text-[#24163A]">2. Multilingual Voice + TwinQuest</h3>
                <p className="text-sm text-[#5B4B78] leading-relaxed">
                  Students switch to Kannada or other Indian languages, ask doubts by voice, and play fast XP & streak
                  Concept Sprints.
                </p>
              </div>

              <div className="bg-white rounded-2xl p-6 border border-[#E6DDFB] shadow-sm space-y-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#F3EEFF] text-[#6D28D9] flex items-center justify-center">
                  <BrainCircuit className="w-5 h-5" />
                </div>
                <h3 className="font-bold text-base text-[#24163A]">3. Live Understanding Intelligence</h3>
                <p className="text-sm text-[#5B4B78] leading-relaxed">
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
            <div className="bg-white rounded-2xl p-5 border border-[#E6DDFB] shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className="text-xl font-bold text-[#24163A]">{classroom.name}</h2>
                  <span className="font-mono text-sm font-bold px-3 py-0.5 rounded-lg bg-[#F3EEFF] text-[#5B21B6] border border-[#D8C7FA]">
                    Code: {classroom.code}
                  </span>
                </div>
                <p className="text-xs text-[#5B4B78] mt-1">
                  Teacher: {classroom.teacher_name} • Active Lesson: <strong>{classroom.lesson.topic}</strong>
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
                          ? 'bg-[#6D28D9] text-white shadow-sm'
                          : 'bg-[#F6F1FF] text-[#4C3B69] hover:bg-[#EDE4FF]'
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
                <div className="bg-white rounded-2xl p-6 border border-[#E6DDFB] shadow-sm space-y-4">
                  <h3 className="font-bold text-base text-[#24163A] flex items-center gap-2">
                    <PlusCircle className="w-4 h-4 text-[#6D28D9]" />
                    Classroom Setup
                  </h3>
                  <div>
                    <label className="block text-xs font-semibold text-[#5B4B78] mb-1">Classroom Name</label>
                    <input
                      value={newClassName}
                      onChange={(e) => setNewClassName(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl border border-[#D8C7FA] bg-[#FAF8FF] text-sm"
                    />
                  </div>
                  <button
                    onClick={handleCreateClassroom}
                    disabled={loading}
                    className="w-full py-2.5 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-sm font-semibold transition"
                  >
                    Create / Activate Classroom
                  </button>
                </div>

                <div className="lg:col-span-2 bg-white rounded-2xl p-6 border border-[#E6DDFB] shadow-sm space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="font-bold text-lg text-[#24163A]">Speak or Dictate Lesson</h3>
                      <p className="text-xs text-[#5B4B78]">
                        Use the microphone or dictate directly with Wispr Flow into the lesson box.
                      </p>
                    </div>
                    <select
                      value={lessonLang}
                      onChange={(e) => setLessonLang(e.target.value as SupportedLanguage)}
                      className="px-3 py-2 rounded-xl border border-[#D8C7FA] text-xs font-semibold bg-[#FAF8FF]"
                    >
                      {LANGUAGES.map((l) => (
                        <option key={l.name} value={l.name}>
                          {l.name} ({l.native})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="rounded-2xl bg-[#F3EEFF] border border-[#DECFFC] p-5 flex items-center gap-5">
                    <div className="relative">
                      {teacherVoice.isListening && (
                        <span className="absolute inset-0 rounded-full bg-rose-400 mic-pulse" />
                      )}
                      <button
                        onClick={() =>
                          teacherVoice.isListening
                            ? teacherVoice.stopListening()
                            : teacherVoice.startListening((spoken) => setLessonDraft(spoken))
                        }
                        className={`relative z-10 w-14 h-14 rounded-full flex items-center justify-center text-white shadow-sm transition ${
                          teacherVoice.isListening
                            ? 'bg-rose-600 hover:bg-rose-500'
                            : 'bg-[#6D28D9] hover:bg-[#5B21B6]'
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
                      <div className="font-bold text-[#24163A]">
                        {teacherVoice.isListening ? 'Listening...' : 'Click Mic or Dictate with Wispr Flow'}
                      </div>
                      <p className="text-[#5B4B78] mt-0.5">
                        {teacherVoice.voiceError || 'Focus the transcript box below and speak naturally.'}
                      </p>
                    </div>
                  </div>

                  <textarea
                    rows={4}
                    value={teacherVoice.isListening && teacherVoice.transcript ? teacherVoice.transcript : lessonDraft}
                    onChange={(e) => setLessonDraft(e.target.value)}
                    className="w-full p-3.5 rounded-xl border border-[#D8C7FA] bg-[#FAF8FF] text-sm leading-relaxed"
                  />

                  <div className="flex justify-end">
                    <button
                      onClick={handleProcessLesson}
                      disabled={loading}
                      className="px-6 py-3 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white font-semibold text-sm flex items-center gap-2"
                    >
                      <Sparkles className="w-4 h-4" />
                      {loading ? 'Calling LLM...' : 'Generate 3 Assistants via LLM'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {teacherTab === 'assistants' && (
              <div className="bg-white rounded-2xl p-6 border border-[#E6DDFB] shadow-sm space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFE8FE] pb-4">
                  <div>
                    <h3 className="text-xl font-bold text-[#24163A]">{classroom.lesson.topic}</h3>
                    <p className="text-xs text-[#5B4B78] mt-0.5">{classroom.lesson.raw_transcript}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {classroom.lesson.key_concepts.map((kc, idx) => (
                      <span
                        key={idx}
                        className="text-xs font-medium px-3 py-1 rounded-full bg-[#F3EEFF] text-[#5B21B6] border border-[#DECFFC]"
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
                          ? 'border-[#6D28D9] bg-[#F3EEFF] text-[#3B1673]'
                          : 'border-[#E6DDFB] bg-white text-[#5B4B78]'
                      }`}
                    >
                      {lvl} Assistant
                    </button>
                  ))}
                </div>

                {(() => {
                  const active = classroom.lesson.assistants[activeAssistantTab];
                  return (
                    <div className="rounded-2xl bg-[#FAF8FF] border border-[#E6DDFB] p-6 space-y-4">
                      <div className="flex items-center justify-between">
                        <h4 className="font-bold text-base text-[#24163A]">{active.title}</h4>
                        <button
                          onClick={() => teacherVoice.speak(active.explanation, 'English')}
                          className="px-3 py-1.5 rounded-lg bg-white border border-[#D8C7FA] text-xs font-semibold flex items-center gap-1.5 text-[#4C1D95]"
                        >
                          <Volume2 className="w-3.5 h-3.5 text-[#6D28D9]" />
                          Speak Aloud
                        </button>
                      </div>
                      <p className="text-sm text-[#24163A] leading-relaxed">{active.explanation}</p>
                      <div className="p-4 rounded-xl bg-white border border-[#E6DDFB] text-sm">
                        <strong>Example:</strong> {active.example}
                      </div>
                      <div className="p-4 rounded-xl bg-[#F3EEFF] border border-[#D8C7FA] text-sm text-[#24163A]">
                        <strong className="text-[#5B21B6]">Check Question:</strong> {active.check_question}
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

            {teacherTab === 'intelligence' && (
              <div className="space-y-6">
                <div className="grid sm:grid-cols-4 gap-4">
                  <div className="bg-white rounded-2xl p-5 border border-[#E6DDFB]">
                    <div className="text-xs font-semibold text-[#5B4B78] flex items-center gap-1.5">
                      <Users className="w-4 h-4 text-[#6D28D9]" /> Total Evaluated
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
                  <div className="lg:col-span-2 bg-white rounded-2xl p-6 border border-[#E6DDFB] space-y-3">
                    <h3 className="font-bold text-base text-[#24163A]">Concepts (Click to Inspect)</h3>
                    {classroom.analytics.concepts.map((c, idx) => (
                      <button
                        key={idx}
                        onClick={() => setSelectedConceptIdx(idx)}
                        className={`w-full text-left p-4 rounded-xl border transition ${
                          selectedConceptIdx === idx
                            ? 'border-[#6D28D9] bg-[#F3EEFF]'
                            : 'border-[#E6DDFB] bg-white'
                        }`}
                      >
                        <div className="flex justify-between text-sm font-bold">
                          <span>{c.concept}</span>
                          <span>{c.mastery_pct}%</span>
                        </div>
                        <div className="w-full h-2 bg-[#EFE8FE] rounded-full overflow-hidden my-2">
                          <div
                            className="h-full bg-[#6D28D9]"
                            style={{ width: `${c.mastery_pct}%` }}
                          />
                        </div>
                        <span className="text-xs text-[#5B4B78]">{c.status}</span>
                      </button>
                    ))}
                  </div>

                  <div className="lg:col-span-3 bg-white rounded-2xl p-6 border border-[#E6DDFB] space-y-4">
                    <h4 className="font-bold text-base text-[#24163A]">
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
                      <div className="text-xs font-bold uppercase text-[#5B4B78]">Recent Student Responses</div>
                      {classroom.analytics.recent_interactions.map((item, i) => (
                        <div key={i} className="p-3 rounded-xl border border-[#E6DDFB] bg-[#FAF8FF] text-xs flex justify-between gap-2">
                          <div>
                            <strong>{item.student}</strong> ({item.language}): “{item.question}”
                          </div>
                          <span className="font-semibold text-[#5B21B6] shrink-0">{item.evaluation}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {teacherTab === 'report' && (
              <div className="bg-white rounded-2xl p-6 border border-[#E6DDFB] flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-lg text-[#24163A]">Export Classroom Report</h3>
                  <p className="text-xs text-[#5B4B78]">Downloads summary of student understanding and misconceptions.</p>
                </div>
                <button
                  onClick={exportClassroomReport}
                  className="px-4 py-2.5 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-xs font-semibold flex items-center gap-2"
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
            <div className="bg-white rounded-2xl p-6 border border-[#E6DDFB] space-y-5 h-fit">
              <div className="space-y-2">
                <label className="block text-xs font-bold text-[#5B4B78] flex items-center gap-1.5">
                  <BookOpen className="w-4 h-4 text-[#6D28D9]" /> Classroom Code
                </label>
                <div className="flex gap-2">
                  <input
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-xl border border-[#D8C7FA] bg-[#FAF8FF] font-mono text-sm uppercase"
                  />
                  <button
                    onClick={handleJoinClassroom}
                    className="px-4 py-2 rounded-xl bg-[#6D28D9] text-white text-xs font-semibold"
                  >
                    Join
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#5B4B78] mb-1">Student Name</label>
                <input
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#D8C7FA] bg-[#FAF8FF] text-sm"
                />
              </div>

              {/* Streak & XP Pill */}
              <div className="p-3.5 rounded-xl bg-[#F3EEFF] border border-[#DECFFC] flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#4C1D95]">
                  <Flame className="w-4 h-4 text-amber-500" />
                  Streak: {sprintStreak}
                </div>
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#4C1D95]">
                  <Trophy className="w-4 h-4 text-[#6D28D9]" />
                  {sprintXp} XP
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#5B4B78] mb-2">Language</label>
                <div className="grid grid-cols-2 gap-2">
                  {LANGUAGES.map((l) => (
                    <button
                      key={l.name}
                      onClick={() => setStudentLang(l.name)}
                      className={`px-3 py-2 rounded-xl border text-left text-xs font-semibold transition ${
                        studentLang === l.name
                          ? 'bg-[#6D28D9] text-white border-[#6D28D9]'
                          : 'bg-[#FAF8FF] text-[#4C3B69] border-[#E6DDFB]'
                      }`}
                    >
                      <div>{l.name}</div>
                      <div className="opacity-80 font-normal">{l.native}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#5B4B78] mb-2">Level</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['beginner', 'intermediate', 'advanced'] as AssistantLevel[]).map((lvl) => (
                    <button
                      key={lvl}
                      onClick={() => setStudentLevel(lvl)}
                      className={`py-2 rounded-lg text-xs font-semibold capitalize border ${
                        studentLevel === lvl
                          ? 'bg-[#5B21B6] text-white border-[#5B21B6]'
                          : 'bg-[#FAF8FF] text-[#4C3B69] border-[#E6DDFB]'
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
              <div className="flex gap-2 bg-white p-1.5 rounded-2xl border border-[#E6DDFB] w-fit">
                <button
                  onClick={() => setStudentTab('doubt')}
                  className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-1.5 ${
                    studentTab === 'doubt'
                      ? 'bg-[#6D28D9] text-white'
                      : 'text-[#5B4B78] hover:text-[#24163A]'
                  }`}
                >
                  <Globe className="w-4 h-4" /> Voice Doubt & Check
                </button>
                <button
                  onClick={() => setStudentTab('sprint')}
                  className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-1.5 ${
                    studentTab === 'sprint'
                      ? 'bg-[#6D28D9] text-white'
                      : 'text-[#5B4B78] hover:text-[#24163A]'
                  }`}
                >
                  <Trophy className="w-4 h-4" /> TwinQuest Sprint
                </button>
              </div>

              {studentTab === 'doubt' && (
                <>
                  <div className="bg-white rounded-2xl p-6 border border-[#E6DDFB] space-y-5">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-xs font-bold uppercase text-[#6D28D9]">{studentLang} Voice Tutor</span>
                        <h3 className="text-lg font-bold text-[#24163A]">Ask Your Question</h3>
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

                    <div className="rounded-2xl bg-[#F3EEFF] border border-[#DECFFC] p-5 flex items-center gap-5">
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
                              : 'bg-[#6D28D9] hover:bg-[#5B21B6]'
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
                        <div className="font-bold text-[#24163A]">
                          {studentVoice.isListening
                            ? `Listening in ${studentLang}...`
                            : 'Speak with Mic or Dictate via Wispr Flow'}
                        </div>
                        <p className="text-[#5B4B78] mt-0.5">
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
                        className="flex-1 px-3.5 py-2.5 rounded-xl border border-[#D8C7FA] bg-[#FAF8FF] text-sm"
                      />
                      <button
                        onClick={() => handleAskDoubt()}
                        disabled={loading}
                        className="px-4 py-2.5 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-sm font-semibold flex items-center gap-1.5"
                      >
                        <Send className="w-4 h-4" />
                        {loading ? 'Thinking...' : 'Ask'}
                      </button>
                    </div>
                  </div>

                  {tutorReply && (
                    <div className="bg-white rounded-2xl p-6 border border-[#D8C7FA] space-y-5">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <span className="text-xs font-bold uppercase text-[#6D28D9]">
                            Response ({studentLang})
                          </span>
                          <p className="text-base text-[#24163A] leading-relaxed mt-2 font-medium">
                            {tutorReply.answer_text}
                          </p>
                          <p className="text-xs text-[#5B4B78] mt-2 italic">{tutorReply.transliteration}</p>
                        </div>
                        <button
                          onClick={() => studentVoice.speak(tutorReply.answer_text, studentLang)}
                          className="px-3 py-2 rounded-xl bg-[#F3EEFF] text-[#5B21B6] border border-[#D8C7FA] text-xs font-semibold flex items-center gap-1.5 shrink-0"
                        >
                          <Volume2 className="w-4 h-4" /> Replay
                        </button>
                      </div>

                      <div className="rounded-2xl bg-[#F3EEFF] border border-[#DECFFC] p-5 space-y-3">
                        <div className="text-xs font-bold uppercase text-[#5B21B6]">Understanding Check</div>
                        <p className="text-sm font-semibold text-[#24163A]">{tutorReply.followup_question}</p>
                        <p className="text-xs text-[#5B4B78]">{tutorReply.followup_english}</p>

                        <div className="flex gap-2 pt-2">
                          <button
                            onClick={() =>
                              studentVoice.startListening((spoken) => handleSubmitComprehensionAnswer(spoken))
                            }
                            className="px-3.5 py-2 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-xs font-semibold flex items-center gap-1.5"
                          >
                            <Mic className="w-3.5 h-3.5" /> Speak Answer
                          </button>
                          <input
                            value={studentCheckAnswer}
                            onChange={(e) => setStudentCheckAnswer(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && handleSubmitComprehensionAnswer()}
                            placeholder="Speak with Wispr Flow or type your answer..."
                            className="flex-1 px-3 py-2 rounded-xl bg-white border border-[#D8C7FA] text-sm"
                          />
                          <button
                            onClick={() => handleSubmitComprehensionAnswer()}
                            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                          >
                            Evaluate
                          </button>
                        </div>
                      </div>

                      {checkEvaluation && (
                        <div className="p-4 rounded-xl bg-[#F3EEFF] border border-[#D8C7FA] text-[#24163A] space-y-1">
                          <div className="flex items-center justify-between font-bold text-sm">
                            <span>{checkEvaluation.understanding_level}</span>
                            <button
                              onClick={() => {
                                setView('teacher');
                                setTeacherTab('intelligence');
                              }}
                              className="text-xs underline text-[#5B21B6]"
                            >
                              See in Teacher Dashboard →
                            </button>
                          </div>
                          <p className="text-sm">{checkEvaluation.feedback_local}</p>
                          <p className="text-xs text-[#5B4B78]">{checkEvaluation.feedback_english}</p>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              {studentTab === 'sprint' && (
                <div className="bg-white rounded-2xl p-6 border border-[#E6DDFB] space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span className="text-xs font-bold uppercase text-[#6D28D9]">
                        Interactive Game Mode • {studentLang}
                      </span>
                      <h3 className="text-lg font-bold text-[#24163A]">TwinQuest Concept Sprint</h3>
                    </div>
                    <button
                      onClick={handleNextSprintChallenge}
                      disabled={loading}
                      className="px-4 py-2 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-xs font-semibold flex items-center gap-1.5"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      {loading ? 'Generating...' : sprintChallenge ? 'Next Challenge' : 'Start Sprint'}
                    </button>
                  </div>

                  {!sprintChallenge ? (
                    <div className="p-6 rounded-2xl bg-[#FAF8FF] border border-[#E6DDFB] text-sm text-[#5B4B78]">
                      Tap <strong>Start Sprint</strong> to get a fast LLM-generated question in{' '}
                      <strong>{studentLang}</strong> on <strong>{classroom.lesson.topic}</strong>, earn XP, build
                      streaks, and update the classroom understanding dashboard.
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="p-5 rounded-2xl bg-[#F3EEFF] border border-[#DECFFC] space-y-2">
                        <div className="flex items-center justify-between text-xs font-bold text-[#5B21B6]">
                          <span>Concept: {sprintChallenge.concept}</span>
                          <span>+{sprintChallenge.xp_reward} XP</span>
                        </div>
                        <p className="text-base font-bold text-[#24163A]">{sprintChallenge.question}</p>
                        <button
                          onClick={() => setShowSprintHint((s) => !s)}
                          className="text-xs font-semibold text-[#6D28D9] underline"
                        >
                          {showSprintHint ? 'Hide Hint' : 'Need a Hint?'}
                        </button>
                        {showSprintHint && (
                          <p className="text-xs text-[#4C3B69] bg-white p-3 rounded-xl border border-[#E6DDFB]">
                            {sprintChallenge.hint}
                          </p>
                        )}
                      </div>

                      <div className="flex gap-2">
                        <button
                          onClick={() =>
                            studentVoice.startListening((spoken) => handleSubmitSprintAnswer(spoken))
                          }
                          className="px-3.5 py-2.5 rounded-xl bg-[#F3EEFF] hover:bg-[#E8DEFF] text-[#5B21B6] border border-[#D8C7FA] text-xs font-semibold flex items-center gap-1.5"
                        >
                          <Mic className="w-4 h-4" /> Speak
                        </button>
                        <input
                          value={sprintAnswer}
                          onChange={(e) => setSprintAnswer(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && handleSubmitSprintAnswer()}
                          placeholder="Speak with Wispr Flow or type your sprint answer..."
                          className="flex-1 px-3.5 py-2.5 rounded-xl border border-[#D8C7FA] bg-[#FAF8FF] text-sm"
                        />
                        <button
                          onClick={() => handleSubmitSprintAnswer()}
                          disabled={loading}
                          className="px-4 py-2.5 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-xs font-semibold"
                        >
                          Submit
                        </button>
                      </div>

                      {sprintResult && (
                        <div className="p-4 rounded-xl bg-[#FAF8FF] border border-[#D8C7FA] space-y-2 text-sm">
                          <div className="flex items-center justify-between font-bold">
                            <span>
                              {sprintResult.is_correct ? 'Correct!' : 'Keep Going!'} —{' '}
                              {sprintResult.understanding_level}
                            </span>
                            <span className="text-[#6D28D9]">
                              Streak: {sprintResult.streak} | Total XP: {sprintResult.total_xp}
                            </span>
                          </div>
                          <p>{sprintResult.feedback_local}</p>
                          <p className="text-xs text-[#5B4B78]">{sprintResult.feedback_english}</p>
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