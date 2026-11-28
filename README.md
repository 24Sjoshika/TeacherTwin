# TeacherTwin — One Teacher, Multiple Multilingual Learning Assistants

**Theme:** Inclusive Education  
**Team:** Git Lucky (Bengaluru, Karnataka)

TeacherTwin is a voice-first multilingual AI teaching assistant built for Indian classrooms. A teacher speaks a lesson once; TeacherTwin generates Beginner, Intermediate, and Advanced voice assistants in Kannada, Hindi, Tamil, Telugu, Malayalam, and English, while turning student spoken answers into a real-time **Classroom Understanding Intelligence** dashboard.

## Quick Start

```bash
docker compose up --build
```

Open [http://localhost:3000](http://localhost:3000). Docker Compose starts without a `.env` file; live LLM features (lesson generation, tutoring, and TwinQuest sprints) require `LLM_API_KEY` and return a clear error until it is configured.

To enable live generation, copy `.env.example` to `.env` and set your LLM provider values:

```env
LLM_API_KEY=your-key
LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
LLM_MODEL=gemini-3.8-flash
```

The app and built frontend are served by FastAPI on port `3000`.