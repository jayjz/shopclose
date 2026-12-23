"""
TL;DR: FastAPI entrypoint for ShopClose HVAC Invoice Gatekeeper.
Serves the static closeout ledger UI at GET/HEAD / and /static,
while preserving GET /health, POST /review, POST /review-packet, and Swagger /docs.
"""

from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.closeout_packet import closeout_packet
from app.gatekeeper import Job, review_job

STATIC_DIR = Path(__file__).resolve().parent / "static"

app = FastAPI(title="HVAC Invoice Gatekeeper", version="0.1.0")
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/review")
def review(job: Job):
    return review_job(job)


@app.post("/review-packet")
def review_packet(job: Job):
    return closeout_packet(job)


# Serve the zero-framework ShopClose triage UI at root for both GET and HEAD probes.
@app.api_route("/", methods=["GET", "HEAD"], include_in_schema=False)
def root():
    return FileResponse(STATIC_DIR / "index.html", media_type="text/html; charset=utf-8")
