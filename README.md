# TeacherTwin — One Teacher, Multiple Multilingual Learning Assistants

**Theme:** Inclusive Education  
**Team:** Git Lucky (Bengaluru, Karnataka)

TeacherTwin is a voice-first multilingual AI teaching assistant built for Indian classrooms. A teacher speaks a lesson once; TeacherTwin generates Beginner, Intermediate, and Advanced voice assistants in Kannada, Hindi, Tamil, Telugu, Malayalam, and English, while turning student spoken answers into a real-time **Classroom Understanding Intelligence** dashboard.

## Quick Start

```bash
docker compose up --build
```

Open [http://localhost:3000](http://localhost:3000). Live lesson generation, tutoring, and TwinQuest sprints require a provider API key.

Copy `.env.example` to `.env` and set `GEMINI_API_KEY` for Gemini or `OPENAI_API_KEY` for OpenAI. TeacherTwin defaults to `gemini-3.1-flash-lite` for Gemini and `gpt-4.1-mini` for OpenAI. For another OpenAI-compatible provider, set `LLM_API_KEY`, `LLM_BASE_URL`, and `LLM_MODEL` together. Each AI call allows 12 seconds for the first attempt and up to 8 more seconds for one retry after a timeout or a temporary gateway error.

Recreate the Compose container with `docker compose up -d` after editing `.env`. If you run Uvicorn directly, restart it after editing the file.

The app and built frontend are served by FastAPI on port `3000`.
