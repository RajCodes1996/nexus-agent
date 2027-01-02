import json, os, queue, threading, time

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from agent import run_research

load_dotenv()
app = FastAPI()
app.add_middleware(CORSMiddleware, allow_methods=["*"], allow_headers=["*"],
                   allow_origins=[os.getenv("ALLOWED_ORIGIN", "http://localhost:3000")])

# Render has no Ollama server.
PROVIDERS = ["gemini"] if os.getenv("RENDER") else ["ollama", "gemini"]
MINE = int(os.getenv("MAX_RUNS", 2))          # per visitor per day
TOTAL = int(os.getenv("MAX_TOTAL_RUNS", 15))  # all visitors per day
USAGE: dict = {}
LOCK = threading.Lock()


class Job(BaseModel):
    topic: str = Field(min_length=3, max_length=300)
    provider: str = "gemini"


def keys(request: Request):
    forwarded = request.headers.get("x-forwarded-for", "")
    visitor = forwarded.split(",")[0].strip() or request.client.host
    today = int(time.time() // 86400)
    return (today, visitor), (today, None)


def left(own, everyone):
    return max(min(MINE - USAGE.get(own, 0), TOTAL - USAGE.get(everyone, 0)), 0)


@app.get("/limits")
def limits(request: Request):
    return {"left": left(*keys(request)), "max": MINE, "providers": PROVIDERS}


@app.post("/research")
def research(job: Job, request: Request):
    if job.provider not in PROVIDERS or not job.topic.strip():
        raise HTTPException(400, "Invalid topic or model.")
    own, everyone = keys(request)
    with LOCK:
        if not left(own, everyone):
            raise HTTPException(429, "Demo limit reached for today. Try again tomorrow.")
        for key in (own, everyone):
            USAGE[key] = USAGE.get(key, 0) + 1

    events: queue.Queue = queue.Queue()

    def work():
        try:
            r = run_research(job.topic.strip(), job.provider,
                             on_stage=lambda stage: events.put({"stage": stage}))
            events.put({"result": {
                "topic": job.topic.strip(),
                "analysis": r["analysis"],
                "markdown": r["markdown_report"],
                "questions": r["plan"].research_questions,
                "sources": r["evidence"],
                "invalid": r["invalid_citations"],
                "timings": r["timings"],
            }})
        except Exception as exc:
            print("Research failed:", exc)
            events.put({"error": "Research failed. Please try again later."})
        events.put(None)

    threading.Thread(target=work, daemon=True).start()
    return StreamingResponse((json.dumps(e) + "\n" for e in iter(events.get, None)),
                             media_type="application/x-ndjson")
