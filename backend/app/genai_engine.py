"""GenAI + RAG Personalization Engine with Gemini / OpenAI support and grounded fallback."""

from __future__ import annotations

import json
from typing import Any

import httpx

from .config import settings
from .impact_engine import build_deterministic_plan
from .rag import rag_engine
from .schemas import (
    PersonalizedPlanResponse,
    RagCitation,
    SmartAQIResponse,
    UserLifestyleProfile,
)


def _build_llm_prompt(
    profile: UserLifestyleProfile,
    aqi_data: SmartAQIResponse,
    citations: list[RagCitation],
) -> str:
    rag_context = "\n\n".join(
        f"[{c.source_title}] (score {c.relevance_score}): {c.excerpt}" for c in citations
    )
    return f"""You are SmogShield AI, a cautious, practical clean-air advisor for urban Indian households.
STRICT GROUNDING RULES:
1. NEVER invent AQI readings, pollutant numbers, or medical claims. Use ONLY the measured/modeled environmental values below.
2. Clearly distinguish personal exposure reduction (masks, indoor filtration, workout timing) from ambient emissions reduction (public transit, carpooling, avoiding waste burning).
3. Tailor every step to the user's budget ({profile.budget_tier}), commute ({profile.commute_mode}), age group ({profile.age_group}), and query.

VERIFIED ENVIRONMENTAL CONTEXT FOR {aqi_data.city.upper()}:
- AQI: {aqi_data.aqi} ({aqi_data.category}), Dominant Pollutant: {aqi_data.dominant_pollutant}
- PM2.5: {aqi_data.pollutants.pm25} µg/m³, PM10: {aqi_data.pollutants.pm10} µg/m³, NO2: {aqi_data.pollutants.no2} µg/m³
- Weather: {aqi_data.weather.temperature_c}°C, Humidity {aqi_data.weather.humidity_pct}%, Wind {aqi_data.weather.wind_speed_kmh} km/h ({aqi_data.weather.boundary_layer_risk})
- Best Ventilation Window: {aqi_data.best_ventilation_window}
- Data Provenance: {aqi_data.source_label}

USER QUERY:
"{profile.custom_query}"

RETRIEVED VERIFIED GUIDANCE (RAG):
{rag_context}

Return ONLY valid JSON with keys:
- "headline": string
- "morning_plan": array of 3-4 concise strings
- "travel_plan": array of 3-4 concise strings
- "home_plan": array of 3-4 concise strings
- "sustainability_plan": array of 2-3 concise strings
"""


async def _try_gemini_synthesis(prompt: str, api_key: str) -> dict[str, Any] | None:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{settings.gemini_model}:generateContent"
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.3},
    }
    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.post(url, params={"key": api_key}, json=payload)
            if resp.status_code == 200:
                data = resp.json()
                text = data["candidates"][0]["content"]["parts"][0]["text"]
                return json.loads(text)
    except Exception:
        return None
    return None


async def _try_openai_synthesis(prompt: str, api_key: str) -> dict[str, Any] | None:
    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.post(
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {api_key}"},
                json={
                    "model": settings.openai_model,
                    "response_format": {"type": "json_object"},
                    "temperature": 0.3,
                    "messages": [{"role": "user", "content": prompt}],
                },
            )
            if resp.status_code == 200:
                text = resp.json()["choices"][0]["message"]["content"]
                return json.loads(text)
    except Exception:
        return None
    return None


async def generate_personalized_plan(
    profile: UserLifestyleProfile,
    aqi_data: SmartAQIResponse,
    override_gemini_key: str | None = None,
    override_openai_key: str | None = None,
) -> PersonalizedPlanResponse:
    """Retrieve verified WHO/CPCB/EPA snippets and synthesize a personalized clean-air plan."""
    rag_query = (
        f"{profile.city} {profile.age_group} {profile.commute_mode} {profile.budget_tier} "
        f"{' '.join(profile.household_triggers)} AQI {aqi_data.aqi} {aqi_data.dominant_pollutant} {profile.custom_query}"
    )
    citations = rag_engine.retrieve(rag_query, top_k=4)

    (
        headline,
        morning_plan,
        travel_plan,
        home_plan,
        sustainability_plan,
        habit_table,
        impact_summary,
    ) = build_deterministic_plan(profile, aqi_data)

    generation_mode = "deterministic_rag"
    gemini_key = (override_gemini_key or settings.gemini_api_key).strip()
    openai_key = (override_openai_key or settings.openai_api_key).strip()

    llm_data: dict[str, Any] | None = None
    if gemini_key:
        llm_data = await _try_gemini_synthesis(_build_llm_prompt(profile, aqi_data, citations), gemini_key)
        if llm_data:
            generation_mode = "gemini_rag"
    elif openai_key:
        llm_data = await _try_openai_synthesis(_build_llm_prompt(profile, aqi_data, citations), openai_key)
        if llm_data:
            generation_mode = "openai_rag"

    if llm_data:
        headline = str(llm_data.get("headline") or headline)
        if isinstance(llm_data.get("morning_plan"), list) and llm_data["morning_plan"]:
            morning_plan = [str(x) for x in llm_data["morning_plan"][:4]]
        if isinstance(llm_data.get("travel_plan"), list) and llm_data["travel_plan"]:
            travel_plan = [str(x) for x in llm_data["travel_plan"][:4]]
        if isinstance(llm_data.get("home_plan"), list) and llm_data["home_plan"]:
            home_plan = [str(x) for x in llm_data["home_plan"][:4]]
        if isinstance(llm_data.get("sustainability_plan"), list) and llm_data["sustainability_plan"]:
            sustainability_plan = [str(x) for x in llm_data["sustainability_plan"][:4]]

    return PersonalizedPlanResponse(
        headline=headline,
        aqi_context=aqi_data,
        morning_plan=morning_plan,
        travel_plan=travel_plan,
        home_plan=home_plan,
        sustainability_plan=sustainability_plan,
        habit_comparison_table=habit_table,
        impact_summary=impact_summary,
        rag_citations=citations,
        uncertainty_disclosure=(
            f"{aqi_data.uncertainty_note} Recommendations adapt WHO/CPCB/EPA guidance and are informational, not medical advice."
        ),
        generation_mode=generation_mode,  # type: ignore[arg-type]
    )
