import asyncio
import os
import json
import logging
import re
import uuid
from time import monotonic
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Any, Literal, Optional
from urllib.parse import urlsplit
import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel

try:
    from dotenv import load_dotenv
except ImportError:
    load_dotenv = None

LOGGER = logging.getLogger(__name__)
REPOSITORY_ROOT = Path(__file__).resolve().parent.parent
ENV_FILE = REPOSITORY_ROOT / ".env"
DEFAULT_LLM_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai/"
DEFAULT_LLM_MODEL = "gemini-3.8-flash"
OPENAI_BASE_URL = "https://api.openai.com/v1/"
OPENAI_MODEL = "gpt-4.1-mini"
LLM_TIMEOUT_FALLBACK_MODEL = "gemini-3.1-flash-lite"
LLM_RETRY_BACKOFF_SECONDS = 1.0


def _clean_env_value(value: Optional[str]) -> str:
    cleaned = (value or "").strip()
    if len(cleaned) >= 2 and cleaned[0] == cleaned[-1] and cleaned[0] in {"'", '"'}:
        cleaned = cleaned[1:-1].strip()
    return cleaned


def _load_env_file_fallback(path: Path) -> None:
    try:
        with path.open(encoding="utf-8-sig") as env_file:
            for line in env_file:
                entry = line.strip()
                if not entry or entry.startswith("#"):
                    continue
                if entry.startswith("export "):
                    entry = entry[len("export "):].strip()
                name, separator, value = entry.partition("=")
                name = name.strip()
                if not separator or not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", name):
                    continue
                os.environ[name] = _clean_env_value(value)
    except FileNotFoundError:
        return


def _load_root_env() -> None:
    if load_dotenv is not None:
        try:
            load_dotenv(dotenv_path=ENV_FILE, override=True)
            return
        except Exception as exc:
            LOGGER.warning(
                "python-dotenv could not load repository .env (%s); trying the fallback parser.",
                type(exc).__name__,
            )

    try:
        _load_env_file_fallback(ENV_FILE)
    except Exception as exc:
        LOGGER.warning(
            "Could not load repository .env with the fallback parser (%s); continuing with existing environment variables.",
            type(exc).__name__,
        )


_load_root_env()


app = FastAPI(title="TeacherTwin API", version="1.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def handle_unexpected_exception(request: Request, exc: Exception) -> JSONResponse:
    LOGGER.error(
        "Unhandled request exception for %s %s",
        request.method,
        request.url.path,
        exc_info=(type(exc), exc, exc.__traceback__),
    )
    return JSONResponse(
        status_code=500,
        content={"detail": "An unexpected server error occurred. Please try the request again."},
    )


def get_llm_config() -> Dict[str, str]:
    api_key = _clean_env_value(os.getenv("LLM_API_KEY"))
    gemini_key = _clean_env_value(os.getenv("GEMINI_API_KEY"))
    openai_key = _clean_env_value(os.getenv("OPENAI_API_KEY"))
    base_url = _clean_env_value(os.getenv("LLM_BASE_URL"))
    if not base_url:
        use_openai = (
            not has_valid_llm_api_key(api_key)
            and not has_valid_llm_api_key(gemini_key)
            and has_valid_llm_api_key(openai_key)
        )
        base_url = OPENAI_BASE_URL if use_openai else DEFAULT_LLM_BASE_URL
    else:
        use_openai = urlsplit(base_url).hostname == "api.openai.com"

    if not has_valid_llm_api_key(api_key):
        api_key = openai_key if use_openai else gemini_key

    default_model = OPENAI_MODEL if use_openai else DEFAULT_LLM_MODEL
    model = _clean_env_value(os.getenv("LLM_MODEL")) or default_model
    return {"api_key": api_key, "base_url": base_url, "model": model}


def has_valid_llm_api_key(api_key: str) -> bool:
    return bool(api_key and not api_key.casefold().startswith(("your_", "your-")))


class ClassroomCreate(BaseModel):
    name: str
    subject: str = "Computer Science"
    teacher_name: str = "Prof. Joshika"


class LessonCreate(BaseModel):
    classroom_code: str
    language: str = "English"
    transcript: str


class StudentAskRequest(BaseModel):
    classroom_code: str
    student_name: str = "Rohan K."
    language: str = "Kannada"
    level: str = "beginner"
    question: str


class StudentCheckRequest(BaseModel):
    classroom_code: str
    student_name: str = "Rohan K."
    language: str = "Kannada"
    question_asked: str
    student_answer: str


class SprintNextRequest(BaseModel):
    classroom_code: str
    student_name: str = "Rohan K."
    language: Literal["English", "Kannada", "Hindi", "Tamil", "Telugu", "Malayalam"] = "Kannada"
    level: Literal["beginner", "intermediate", "advanced"] = "beginner"
    concept: Optional[str] = None


class SprintAnswerRequest(BaseModel):
    classroom_code: str
    student_name: str = "Rohan K."
    language: Literal["English", "Kannada", "Hindi", "Tamil", "Telugu", "Malayalam"] = "Kannada"
    challenge_id: str
    student_answer: str


SEED_ANALYTICS: Dict[str, Any] = {
    "total_students": 40,
    "strong": 12,
    "partial": 18,
    "needs_support": 10,
    "concepts": [
        {
            "concept": "Sorted Array Precondition",
            "mastery_pct": 48,
            "status": "Needs Revision",
            "misconceptions": [
                "Students attempted binary search on unsorted arrays without sorting first.",
                "Confusion over whether binary search sorts the array in-place automatically.",
            ],
            "sample_doubts": [
                "Does binary search work if the list is not sorted?",
                "ಸಾರ್ಟ್ ಮಾಡದ ಅರೇಯಲ್ಲಿ ಬೈನರಿ ಸರ್ಚ್ ಕೆಲಸ ಮಾಡುತ್ತದೆಯೇ?",
            ],
        },
        {
            "concept": "Halving Search Space (low / mid / high)",
            "mastery_pct": 72,
            "status": "Partial Understanding",
            "misconceptions": [
                "Updating boundaries without shifting past mid can stall search loops.",
            ],
            "sample_doubts": [
                "Why do we move past mid instead of keeping mid in the next range?",
            ],
        },
        {
            "concept": "O(log n) Time Complexity",
            "mastery_pct": 81,
            "status": "Strong",
            "misconceptions": [
                "Conflating logarithmic halving with linear or n log n operations.",
            ],
            "sample_doubts": [
                "Why does halving each step scale logarithmically as input grows?",
            ],
        },
    ],
    "recent_interactions": [
        {
            "student": "Ananya R.",
            "language": "Kannada",
            "question": "ನಿಜ ಜೀವನದ ಉದಾಹರಣೆಯೊಂದಿಗೆ ಬೈನರಿ ಸರ್ಚ್ ವಿವರಿಸಿ.",
            "evaluation": "Strong Understanding",
            "misconception_detected": None,
            "timestamp": "10 mins ago",
        },
        {
            "student": "Karthik M.",
            "language": "English",
            "question": "Can we use binary search on a linked list efficiently?",
            "evaluation": "Partial Understanding",
            "misconception_detected": "Random-access assumption on linked structures",
            "timestamp": "6 mins ago",
        },
    ],
}

SEED_LESSON: Dict[str, Any] = {
    "id": "lesson-bin-search",
    "topic": "Binary Search Algorithm",
    "language": "English",
    "raw_transcript": (
        "Today I am teaching Binary Search. It is an algorithm used to find an element "
        "in a sorted array by repeatedly dividing the search space into two halves."
    ),
    "key_concepts": [
        "Sorted Array Precondition",
        "Halving the Search Space",
        "Midpoint Comparison & Pointer Shifts",
        "Logarithmic Time Complexity",
    ],
    "learning_objectives": [
        "Explain why Binary Search requires sorted order.",
        "Trace midpoint checks and half-space elimination.",
        "Evaluate when Binary Search outperforms linear scanning.",
    ],
    "assistants": {
        "beginner": {
            "title": "Beginner Assistant",
            "explanation": "Speak a lesson and click Generate to create a tailored Beginner explanation via LLM.",
            "example": "Finding a word in an alphabetically ordered dictionary by opening near the middle.",
            "check_question": "Why does order matter before eliminating half the items?",
        },
        "intermediate": {
            "title": "Intermediate Assistant",
            "explanation": "Speak a lesson and click Generate to create a tailored Intermediate explanation via LLM.",
            "example": "Tracking low, mid, and high bounds across sorted numeric arrays.",
            "check_question": "How do pointer updates change when the target is greater than the midpoint value?",
        },
        "advanced": {
            "title": "Advanced Assistant",
            "explanation": "Speak a lesson and click Generate to create a tailored Advanced explanation via LLM.",
            "example": "Applying monotonic search predicates beyond static indexed arrays.",
            "check_question": "What monotonic invariant must hold for binary search to remain valid?",
        },
    },
}

STATE: Dict[str, Any] = {
    "classrooms": {
        "AI-101": {
            "code": "AI-101",
            "name": "AI Fundamentals",
            "subject": "Algorithms & AI Foundations",
            "teacher_name": "Prof. Joshika",
            "created_at": datetime.now(timezone.utc).isoformat(),
            "lesson": json.loads(json.dumps(SEED_LESSON)),
            "analytics": json.loads(json.dumps(SEED_ANALYTICS)),
        }
    }
}

SPRINT_STATE: Dict[str, Dict[str, Any]] = {"challenges": {}, "players": {}, "history": {}}
SPRINT_HISTORY_LIMIT = 10


async def call_llm_json(system_prompt: str, user_prompt: str) -> Dict[str, Any]:
    cfg = get_llm_config()
    if not has_valid_llm_api_key(cfg["api_key"]):
        raise HTTPException(
            status_code=400,
            detail="No LLM API key is configured. Set GEMINI_API_KEY or OPENAI_API_KEY in .env and restart TeacherTwin.",
        )

    headers = {
        "Authorization": f"Bearer {cfg['api_key']}",
        "Content-Type": "application/json",
    }
    payload = {
        "model": cfg["model"],
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        "temperature": 0.4,
        "response_format": {"type": "json_object"},
    }

    try:
        async with httpx.AsyncClient(
            timeout=httpx.Timeout(timeout=90.0, connect=15.0, read=90.0)
        ) as client:
            endpoint = f"{cfg['base_url'].rstrip('/')}/chat/completions"

            async def post_with_retry(model: str, retries: int) -> httpx.Response:
                for attempt in range(retries + 1):
                    start = monotonic()
                    try:
                        response = await client.post(
                            endpoint,
                            headers=headers,
                            json={**payload, "model": model},
                        )
                    except httpx.TimeoutException:
                        LOGGER.warning("LLM %s attempt %d timed out after %.1fs", model, attempt + 1, monotonic() - start)
                        if attempt == retries:
                            raise
                        await asyncio.sleep(LLM_RETRY_BACKOFF_SECONDS)
                        continue

                    LOGGER.log(
                        logging.INFO if response.is_success else logging.WARNING,
                        "LLM %s attempt %d returned HTTP %d after %.1fs",
                        model, attempt + 1, response.status_code, monotonic() - start,
                    )
                    if response.status_code == 503 and attempt < retries:
                        await asyncio.sleep(LLM_RETRY_BACKOFF_SECONDS)
                        continue
                    response.raise_for_status()
                    return response
                raise RuntimeError("LLM request retry loop ended without a response.")

            try:
                resp = await post_with_retry(cfg["model"], retries=1)
            except (httpx.TimeoutException, httpx.HTTPStatusError) as exc:
                if urlsplit(cfg["base_url"]).hostname != "generativelanguage.googleapis.com":
                    raise
                if isinstance(exc, httpx.HTTPStatusError) and exc.response.status_code != 503:
                    raise
                fallback_model = (
                    DEFAULT_LLM_MODEL if cfg["model"] == LLM_TIMEOUT_FALLBACK_MODEL
                    else LLM_TIMEOUT_FALLBACK_MODEL
                )
                await asyncio.sleep(LLM_RETRY_BACKOFF_SECONDS)
                try:
                    resp = await post_with_retry(fallback_model, retries=0)
                except httpx.TimeoutException as fallback_timeout:
                    raise HTTPException(
                        status_code=502,
                        detail=(
                            f"LLM provider timed out using model '{cfg['model']}' and fallback model "
                            f"'{fallback_model}'. Check the provider and try again."
                        ),
                    ) from fallback_timeout
            data = resp.json()
            raw_content = data["choices"][0]["message"]["content"]
            if not isinstance(raw_content, str):
                raise HTTPException(status_code=502, detail="LLM provider returned an empty or non-text response.")
            content = raw_content.strip()
            fenced_content = re.fullmatch(
                r"```(?:json)?[ \t]*\r?\n?(.*?)\r?\n?```",
                content,
                flags=re.IGNORECASE | re.DOTALL,
            )
            if fenced_content:
                content = fenced_content.group(1).strip()
            try:
                result = json.loads(content)
            except json.JSONDecodeError as exc:
                raise HTTPException(
                    status_code=502,
                    detail=f"LLM provider returned invalid JSON: {exc.msg}",
                ) from exc
            if not isinstance(result, dict):
                raise HTTPException(status_code=502, detail="LLM provider response must be a JSON object.")
            return result
    except HTTPException:
        raise
    except httpx.HTTPStatusError as exc:
        status = exc.response.status_code
        if status in (401, 403):
            detail = "Check that the API key is valid and has access to the configured provider and model."
        elif status == 404:
            detail = "Check that LLM_BASE_URL and LLM_MODEL point to a model available to your API key."
        elif status == 429:
            detail = "The provider rate limit or quota was exceeded. Check your provider account and try again."
        else:
            detail = "The provider rejected the request. Check the provider configuration or try again."
        raise HTTPException(
            status_code=502,
            detail=f"LLM provider returned HTTP {status}. {detail}",
        ) from exc
    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=502,
            detail="LLM provider request timed out after retrying. Check the network connection and try again.",
        ) from exc
    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Could not reach the LLM provider: {exc}",
        ) from exc
    except json.JSONDecodeError as exc:
        raise HTTPException(
            status_code=502,
            detail="LLM provider returned a response that was not valid JSON.",
        ) from exc
    except (KeyError, IndexError, TypeError) as exc:
        raise HTTPException(
            status_code=502,
            detail="LLM provider returned an unexpected response structure.",
        ) from exc


@app.get("/api/health")
def health():
    cfg = get_llm_config()
    configured = has_valid_llm_api_key(cfg["api_key"])
    return {
        "status": "ok",
        "mode": "live_llm" if configured else "awaiting_api_key",
        "llm_configured": configured,
        "model": cfg["model"],
    }


@app.get("/api/classrooms/{code}")
def get_classroom(code: str):
    key = code.strip().upper()
    if key not in STATE["classrooms"]:
        raise HTTPException(status_code=404, detail=f"Classroom '{code}' not found. Try AI-101.")
    cfg = get_llm_config()
    return {
        "mode": "live_llm" if has_valid_llm_api_key(cfg["api_key"]) else "awaiting_api_key",
        "classroom": STATE["classrooms"][key],
    }


@app.post("/api/classrooms")
def create_classroom(payload: ClassroomCreate):
    cfg = get_llm_config()
    if payload.name.strip().lower() == "ai fundamentals":
        code = "AI-101"
        STATE["classrooms"][code]["teacher_name"] = payload.teacher_name
        return {
            "mode": "live_llm" if has_valid_llm_api_key(cfg["api_key"]) else "awaiting_api_key",
            "classroom": STATE["classrooms"][code],
        }

    prefix = "".join([c for c in payload.name.upper() if c.isalpha()])[:2] or "CL"
    code = f"{prefix}-{str(uuid.uuid4().int)[:3]}"
    STATE["classrooms"][code] = {
        "code": code,
        "name": payload.name.strip(),
        "subject": payload.subject,
        "teacher_name": payload.teacher_name,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "lesson": None,
        "analytics": {
            "total_students": 0,
            "strong": 0,
            "partial": 0,
            "needs_support": 0,
            "concepts": [],
            "recent_interactions": [],
        },
    }
    return {
        "mode": "live_llm" if has_valid_llm_api_key(cfg["api_key"]) else "awaiting_api_key",
        "classroom": STATE["classrooms"][code],
    }


@app.post("/api/lessons/process")
async def process_voice_lesson(payload: LessonCreate):
    key = payload.classroom_code.strip().upper()
    if key not in STATE["classrooms"]:
        raise HTTPException(status_code=404, detail="Classroom not found")

    transcript = payload.transcript.strip()
    if not transcript:
        raise HTTPException(status_code=400, detail="Lesson transcript cannot be empty")

    llm_result = await call_llm_json(
        "You are TeacherTwin AI for Indian classrooms. Analyze the teacher's lesson and return one JSON object with "
        "topic (string), key_concepts (array of concise strings), learning_objectives (array of strings), and assistants "
        "with beginner, intermediate, and advanced objects. Each assistant must have a distinct title, explanation, "
        "example (a real-world example), and check_question. Keep the beginner explanation simple and concrete; make the intermediate "
        "explanation cover how and why the process works; make the advanced explanation cover deeper reasoning, "
        "invariants, or complexity. Do not reuse the same explanation, example, or check question across levels. "
        "Do not include markdown or extra text.",
        f"Lesson Language: {payload.language}\n"
        f"Spoken Lesson Transcript:\n{transcript}\n\n"
        "Generate the topic, key concepts, objectives, and three level-specific assistants strictly from this lesson.",
    )

    topic = llm_result.get("topic")
    key_concepts = llm_result.get("key_concepts")
    learning_objectives = llm_result.get("learning_objectives")
    raw_assistants = llm_result.get("assistants")
    if not isinstance(topic, str) or not topic.strip():
        raise HTTPException(status_code=502, detail="LLM lesson response is missing a valid topic.")
    if (
        not isinstance(key_concepts, list)
        or not key_concepts
        or any(not isinstance(item, str) or not item.strip() for item in key_concepts)
    ):
        raise HTTPException(status_code=502, detail="LLM lesson response is missing valid key_concepts.")
    if (
        not isinstance(learning_objectives, list)
        or not learning_objectives
        or any(not isinstance(item, str) or not item.strip() for item in learning_objectives)
    ):
        raise HTTPException(status_code=502, detail="LLM lesson response is missing valid learning_objectives.")
    if not isinstance(raw_assistants, dict):
        raise HTTPException(status_code=502, detail="LLM lesson response is missing the assistants structure.")

    assistant_fields = ("title", "explanation", "example", "check_question")
    assistants: Dict[str, Dict[str, str]] = {}
    for level in ("beginner", "intermediate", "advanced"):
        details = raw_assistants.get(level)
        if not isinstance(details, dict):
            raise HTTPException(status_code=502, detail=f"LLM lesson response is missing the {level} assistant.")
        if any(not isinstance(details.get(field), str) or not details[field].strip() for field in assistant_fields):
            raise HTTPException(
                status_code=502,
                detail=f"LLM lesson response has incomplete {level} assistant details.",
            )
        assistants[level] = {field: details[field].strip() for field in assistant_fields}

    for field in ("explanation", "example", "check_question"):
        if len({assistants[level][field].casefold() for level in assistants}) != len(assistants):
            raise HTTPException(
                status_code=502,
                detail=f"LLM lesson response must provide distinct {field.replace('_', ' ')} values for all three levels.",
            )

    lesson_obj = {
        "id": f"lesson-{uuid.uuid4().hex[:6]}",
        "topic": topic.strip(),
        "language": payload.language,
        "raw_transcript": transcript,
        "key_concepts": [item.strip() for item in key_concepts],
        "learning_objectives": [item.strip() for item in learning_objectives],
        "assistants": assistants,
    }
    classroom = STATE["classrooms"][key]
    if classroom["lesson"] is None:
        classroom["analytics"]["concepts"] = [
            {
                "concept": concept,
                "mastery_pct": 0,
                "status": "New Concept",
                "misconceptions": [],
                "sample_doubts": [],
            }
            for concept in lesson_obj["key_concepts"]
        ]
    classroom["lesson"] = lesson_obj
    return {"mode": "live_llm", "lesson": lesson_obj}


@app.post("/api/student/ask")
async def student_ask_doubt(payload: StudentAskRequest):
    key = payload.classroom_code.strip().upper()
    if key not in STATE["classrooms"]:
        raise HTTPException(status_code=404, detail="Classroom not found")

    question = payload.question.strip()
    if not question:
        raise HTTPException(status_code=400, detail="Question cannot be empty")

    lesson = STATE["classrooms"][key]["lesson"]
    if lesson is None:
        raise HTTPException(status_code=409, detail="Ask your teacher to generate a lesson for this classroom first.")
    reply = await call_llm_json(
        f"You are TeacherTwin, a warm multilingual AI tutor helping a student in {payload.language} at the "
        f"{payload.level} level, strictly grounded in the teacher's lesson. Respond in {payload.language} with clear "
        "natural phrasing and a relatable Indian classroom example. Return strict JSON with keys: "
        f"answer_text (in {payload.language}), transliteration (short Romanized/English summary), "
        f"followup_question (a short check-for-understanding question in {payload.language}), and followup_english.",
        f"Topic: {lesson['topic']}\nLesson Transcript: {lesson['raw_transcript']}\n"
        f"Student ({payload.student_name}) Question: {question}",
    )

    return {
        "mode": "live_llm",
        "language": payload.language,
        "level": payload.level,
        **reply,
    }


@app.post("/api/student/check")
async def evaluate_student_answer(payload: StudentCheckRequest):
    key = payload.classroom_code.strip().upper()
    if key not in STATE["classrooms"]:
        raise HTTPException(status_code=404, detail="Classroom not found")

    answer = payload.student_answer.strip()
    if not answer:
        raise HTTPException(status_code=400, detail="Student answer cannot be empty")

    classroom = STATE["classrooms"][key]
    eval_data = await call_llm_json(
        "You are TeacherTwin's Classroom Understanding Intelligence evaluator. Evaluate a student's answer "
        "to a concept-check question. Return strict JSON with keys: "
        "understanding_level (exact string: 'Strong Understanding', 'Partial Understanding', or 'Needs Additional Support'), "
        "feedback_local (encouraging feedback in the student's selected language), "
        "feedback_english (clear English summary), and misconception_detected (concise string describing any misconception, or null if none).",
        f"Student Language: {payload.language}\nCheck Question: {payload.question_asked}\nStudent Answer: {answer}",
    )

    allowed_levels = {
        "Strong Understanding",
        "Partial Understanding",
        "Needs Additional Support",
    }
    level_str = eval_data.get("understanding_level")
    feedback_local = eval_data.get("feedback_local")
    feedback_english = eval_data.get("feedback_english")
    misconception = eval_data.get("misconception_detected")
    if (
        not isinstance(level_str, str)
        or level_str not in allowed_levels
        or not isinstance(feedback_local, str)
        or not feedback_local.strip()
        or not isinstance(feedback_english, str)
        or not feedback_english.strip()
        or (misconception is not None and not isinstance(misconception, str))
    ):
        raise HTTPException(status_code=502, detail="LLM response did not contain a valid answer evaluation.")

    analytics = classroom["analytics"]
    concepts = analytics["concepts"]
    analytics["total_students"] += 1
    if "Strong" in level_str:
        analytics["strong"] += 1
        if concepts:
            concepts[0]["mastery_pct"] = min(99, concepts[0]["mastery_pct"] + 2)
    elif "Partial" in level_str:
        analytics["partial"] += 1
    else:
        analytics["needs_support"] += 1
        if misconception and concepts:
            concepts[0]["misconceptions"].insert(
                0, f"{payload.student_name} ({payload.language}): {misconception}"
            )

    analytics["recent_interactions"].insert(
        0,
        {
            "student": payload.student_name,
            "language": payload.language,
            "question": answer,
            "evaluation": level_str,
            "misconception_detected": misconception,
            "timestamp": "Just now",
        },
    )

    return {
        "mode": "live_llm",
        "understanding_level": level_str,
        "feedback_local": feedback_local,
        "feedback_english": feedback_english,
        "misconception_detected": misconception,
        "updated_analytics": analytics,
    }


@app.post("/api/student/sprint/next")
async def next_sprint_challenge(payload: SprintNextRequest):
    key = payload.classroom_code.strip().upper()
    classroom = STATE["classrooms"].get(key)
    if classroom is None:
        raise HTTPException(status_code=404, detail="Classroom not found")

    lesson = classroom["lesson"]
    if lesson is None:
        raise HTTPException(status_code=409, detail="Ask your teacher to generate a lesson for this classroom first.")
    lesson_concepts = list(dict.fromkeys(lesson.get("key_concepts") or [lesson["topic"]]))
    player_key = f"{key}::{payload.student_name.casefold()}"
    history_key = f"{player_key}::{lesson['id']}"
    history = SPRINT_STATE["history"].setdefault(history_key, [])
    requested_concept = (payload.concept or "").strip()
    next_index = 0
    if history:
        next_index = (lesson_concepts.index(history[-1]["concept"]) + 1) % len(lesson_concepts)
    concept = requested_concept if requested_concept in lesson_concepts else lesson_concepts[next_index]
    for _ in range(2):
        generated = await call_llm_json(
            "You are TwinQuest, a friendly educational game host. Create one short, interactive concept-sprint "
            f"question grounded in the supplied lesson and focused on the selected concept. Write it in {payload.language}, "
            f"calibrated for a {payload.level} student. Test a different idea or use a different scenario from the "
            "recent questions. A paraphrase or translation of a recent question counts as a repeat. "
            "Return strict JSON with one key, 'question'. Do not include an answer or explanation.",
            f"Lesson topic: {lesson['topic']}\nLesson transcript: {lesson['raw_transcript']}\n"
            f"Learning objectives: {json.dumps(lesson.get('learning_objectives', []), ensure_ascii=False)}\n"
            f"Selected concept: {concept}\n"
            f"Recent questions: {json.dumps([item['question'] for item in history], ensure_ascii=False)}",
        )
        question = generated.get("question")
        if not isinstance(question, str) or not question.strip():
            raise HTTPException(status_code=502, detail="LLM response did not contain a valid sprint question")
        question = question.strip()
        signature = " ".join(re.findall(r"\w+", question.casefold()))
        if signature and all(item["signature"] != signature for item in history):
            break
    else:
        raise HTTPException(status_code=502, detail="TwinQuest could not generate a new question. Try Next Challenge again.")

    if classroom["lesson"] is not lesson:
        raise HTTPException(status_code=409, detail="The lesson changed. Request a new sprint challenge.")
    history.append({"concept": concept, "question": question, "signature": signature})
    del history[:-SPRINT_HISTORY_LIMIT]

    for existing_id, existing_challenge in list(SPRINT_STATE["challenges"].items()):
        if (
            existing_challenge["classroom_code"] == key
            and existing_challenge["student_name"] == payload.student_name
        ):
            del SPRINT_STATE["challenges"][existing_id]

    challenge_id = uuid.uuid4().hex
    SPRINT_STATE["challenges"][challenge_id] = {
        "classroom_code": key,
        "student_name": payload.student_name,
        "language": payload.language,
        "level": payload.level,
        "concept": concept,
        "question": question,
        "lesson_topic": lesson["topic"],
        "lesson_transcript": lesson["raw_transcript"],
    }
    player = SPRINT_STATE["players"].get(player_key, {"total_xp": 0, "streak": 0})
    return {
        "challenge_id": challenge_id,
        "concept": concept,
        "question": question,
        "language": payload.language,
        "level": payload.level,
        "total_xp": player["total_xp"],
        "streak": player["streak"],
    }


@app.post("/api/student/sprint/answer")
async def answer_sprint_challenge(payload: SprintAnswerRequest):
    key = payload.classroom_code.strip().upper()
    classroom = STATE["classrooms"].get(key)
    if classroom is None:
        raise HTTPException(status_code=404, detail="Classroom not found")

    answer = payload.student_answer.strip()
    if not answer:
        raise HTTPException(status_code=400, detail="Student answer cannot be empty")

    challenge = SPRINT_STATE["challenges"].get(payload.challenge_id)
    if challenge is None or challenge["classroom_code"] != key or challenge["student_name"] != payload.student_name:
        raise HTTPException(status_code=404, detail="Sprint challenge not found for this student")
    if challenge["language"] != payload.language:
        raise HTTPException(status_code=400, detail="Answer language must match the challenge language")

    evaluation = await call_llm_json(
        f"You are an encouraging {payload.language}-speaking tutor grading a short student answer. "
        "Grade based on the provided lesson and accept semantically correct answers. Return strict JSON with keys: "
        "is_correct (boolean), feedback_local (brief encouragement in the student's language), "
        "explanation_local (a concise teaching explanation in that language), and "
        "misconception_detected (a concise misconception string in English, or null if none).",
        f"Lesson topic: {challenge['lesson_topic']}\nLesson transcript: {challenge['lesson_transcript']}\n"
        f"Concept: {challenge['concept']}\nDifficulty: {challenge['level']}\n"
        f"Question ({challenge['language']}): {challenge['question']}\n"
        f"Student answer ({challenge['language']}): {answer}",
    )
    is_correct = evaluation.get("is_correct")
    feedback = evaluation.get("feedback_local")
    explanation = evaluation.get("explanation_local")
    misconception = evaluation.get("misconception_detected")
    if (
        not isinstance(is_correct, bool)
        or not isinstance(feedback, str)
        or not feedback.strip()
        or not isinstance(explanation, str)
        or not explanation.strip()
        or (misconception is not None and not isinstance(misconception, str))
    ):
        raise HTTPException(status_code=502, detail="LLM response did not contain a valid sprint evaluation")

    player_key = f"{key}::{payload.student_name.casefold()}"
    player = SPRINT_STATE["players"].setdefault(player_key, {"total_xp": 0, "streak": 0})
    if is_correct:
        player["streak"] += 1
        xp_awarded = 10
    else:
        player["streak"] = 0
        xp_awarded = 0
    player["total_xp"] += xp_awarded

    analytics = classroom["analytics"]
    analytics["total_students"] += 1
    concept_data = next(
        (item for item in analytics["concepts"] if item["concept"] == challenge["concept"]),
        None,
    )
    if concept_data is None:
        concept_data = {
            "concept": challenge["concept"],
            "mastery_pct": 0,
            "status": "New Concept",
            "misconceptions": [],
            "sample_doubts": [],
        }
        analytics["concepts"].append(concept_data)
    if is_correct:
        analytics["strong"] += 1
        if concept_data is not None:
            concept_data["mastery_pct"] = min(99, concept_data["mastery_pct"] + 2)
    else:
        analytics["needs_support"] += 1
    if misconception and concept_data is not None:
        concept_data["misconceptions"].insert(
            0, f"{payload.student_name} ({payload.language}): {misconception.strip()}"
        )

    analytics["recent_interactions"].insert(
        0,
        {
            "student": payload.student_name,
            "language": payload.language,
            "question": answer,
            "evaluation": "Strong Understanding" if is_correct else "Needs Additional Support",
            "misconception_detected": misconception,
            "timestamp": "Just now",
        },
    )
    del SPRINT_STATE["challenges"][payload.challenge_id]
    return {
        "correct": is_correct,
        "xp_awarded": xp_awarded,
        "total_xp": player["total_xp"],
        "streak": player["streak"],
        "feedback_local": feedback.strip(),
        "explanation_local": explanation.strip(),
        "misconception_detected": misconception,
        "updated_analytics": analytics,
    }


FRONTEND_DIST = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "frontend", "dist"))

if os.path.isdir(FRONTEND_DIST):
    assets_dir = os.path.join(FRONTEND_DIST, "assets")
    if os.path.isdir(assets_dir):
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        candidate = os.path.abspath(os.path.join(FRONTEND_DIST, full_path))
        if full_path and candidate.startswith(FRONTEND_DIST) and os.path.isfile(candidate):
            return FileResponse(candidate)
        return FileResponse(os.path.join(FRONTEND_DIST, "index.html"))
