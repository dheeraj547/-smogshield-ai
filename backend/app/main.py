"""FastAPI application entrypoint for SmogShield AI."""

from __future__ import annotations

from fastapi import FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .aqi_service import fetch_smart_aqi
from .community_store import community_store
from .config import CITY_REGISTRY, FRONTEND_DIR, settings
from .genai_engine import generate_personalized_plan
from .impact_engine import calculate_emissions, optimize_indoor_air
from .rag import rag_engine
from .schemas import (
    CommunityReport,
    CommunityReportCreate,
    EmissionsRequest,
    EmissionsResponse,
    IndoorOptimizeRequest,
    IndoorOptimizeResponse,
    PersonalizedPlanResponse,
    RagCitation,
    SmartAQIResponse,
    UserLifestyleProfile,
)

app = FastAPI(
    title="SmogShield AI API",
    description="GenAI + RAG Personal Clean-Air Assistant for winter smog & urban pollution.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
async def health_check() -> dict[str, object]:
    return {
        "status": "ok",
        "service": "SmogShield AI",
        "rag_chunks_loaded": len(rag_engine.chunks),
        "llm_provider": (
            "gemini" if settings.gemini_api_key else "openai" if settings.openai_api_key else "deterministic_rag"
        ),
        "supported_cities": [c.name for c in CITY_REGISTRY.values()],
    }


@app.get("/api/aqi", response_model=SmartAQIResponse)
async def get_smart_aqi(city: str = Query(default="Bhopal", min_length=1, max_length=80)) -> SmartAQIResponse:
    return await fetch_smart_aqi(city)


@app.post("/api/personalize", response_model=PersonalizedPlanResponse)
async def create_personalized_plan(
    profile: UserLifestyleProfile,
    x_gemini_key: str | None = Header(default=None),
    x_openai_key: str | None = Header(default=None),
) -> PersonalizedPlanResponse:
    aqi_data = await fetch_smart_aqi(profile.city)
    return await generate_personalized_plan(
        profile=profile,
        aqi_data=aqi_data,
        override_gemini_key=x_gemini_key,
        override_openai_key=x_openai_key,
    )


@app.post("/api/indoor-optimize", response_model=IndoorOptimizeResponse)
async def optimize_indoor(req: IndoorOptimizeRequest) -> IndoorOptimizeResponse:
    aqi_data = await fetch_smart_aqi(req.city)
    return optimize_indoor_air(req, aqi_data)


@app.post("/api/emissions-calculate", response_model=EmissionsResponse)
async def calculate_sustainable_impact(req: EmissionsRequest) -> EmissionsResponse:
    return calculate_emissions(req)


@app.get("/api/rag/sources", response_model=list[RagCitation])
async def search_rag_sources(q: str = Query(default="winter smog N95 indoor HEPA")) -> list[RagCitation]:
    return rag_engine.retrieve(q, top_k=5)


@app.get("/api/community/reports", response_model=list[CommunityReport])
async def list_community_reports(city: str = Query(default="all")) -> list[CommunityReport]:
    return community_store.list_reports(city)


@app.post("/api/community/reports", response_model=CommunityReport, status_code=201)
async def submit_community_report(payload: CommunityReportCreate) -> CommunityReport:
    return community_store.create_report(payload)


@app.post("/api/community/reports/{report_id}/upvote", response_model=CommunityReport)
async def upvote_community_report(report_id: int) -> CommunityReport:
    updated = community_store.upvote_report(report_id)
    if not updated:
        raise HTTPException(status_code=404, detail="Community report not found")
    return updated


if FRONTEND_DIR.exists():
    app.mount("/css", StaticFiles(directory=str(FRONTEND_DIR / "css")), name="css")
    app.mount("/js", StaticFiles(directory=str(FRONTEND_DIR / "js")), name="js")

    @app.get("/", include_in_schema=False)
    async def serve_spa() -> FileResponse:
        return FileResponse(str(FRONTEND_DIR / "index.html"))
