"""Automated tests for SmogShield AI backend services and FastAPI routes."""

from __future__ import annotations

from pathlib import Path
from fastapi.testclient import TestClient

from backend.app.aqi_service import categorize_aqi, compute_cpcb_aqi
from backend.app.community_store import CommunityStore
from backend.app.main import app
from backend.app.rag import rag_engine
from backend.app.schemas import CommunityReportCreate

client = TestClient(app)


def test_cpcb_aqi_breakpoints_and_categories() -> None:
    aqi_poor, dom = compute_cpcb_aqi(pm25=114.0, pm10=165.0, no2=48.0)
    assert 201 <= aqi_poor <= 300
    assert dom == "PM2.5"
    assert categorize_aqi(aqi_poor) == "Poor"

    aqi_good, _ = compute_cpcb_aqi(pm25=18.0, pm10=32.0, no2=14.0)
    assert aqi_good <= 50
    assert categorize_aqi(aqi_good) == "Good"


def test_rag_loads_verified_knowledge_base() -> None:
    assert len(rag_engine.chunks) >= 6
    results = rag_engine.retrieve("Bhopal motorbike N95 indoor HEPA damp cleaning", top_k=3)
    assert len(results) == 3
    assert results[0].relevance_score > 0.0


def test_health_and_personalize_bhopal_student() -> None:
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    resp = client.post(
        "/api/personalize",
        json={
            "city": "Bhopal",
            "age_group": "college_student",
            "schedule_type": "school_college",
            "commute_mode": "motorbike",
            "daily_commute_km": 14,
            "budget_tier": "zero",
            "household_triggers": ["dry_sweeping"],
            "custom_query": "I'm a college student living in Bhopal. I travel by bike every day and have a limited budget. How can I reduce my exposure to winter smog?",
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["aqi_context"]["city"] == "Bhopal"
    assert len(data["morning_plan"]) >= 3
    assert len(data["travel_plan"]) >= 3
    assert len(data["home_plan"]) >= 3
    assert len(data["habit_comparison_table"]) >= 4
    assert "exposure_distinction_note" in data["impact_summary"]
    assert len(data["rag_citations"]) >= 1


def test_indoor_optimizer_and_emissions_endpoints() -> None:
    indoor = client.post(
        "/api/indoor-optimize",
        json={
            "city": "Delhi",
            "budget_tier": "low_2k_5k",
            "room_size_sqft": 200,
            "has_incense_or_smoking": True,
            "cooking_fuel": "lpg_png",
            "has_kitchen_exhaust": False,
            "uses_dry_sweeping": True,
        },
    )
    assert indoor.status_code == 200
    indoor_data = indoor.json()
    assert indoor_data["recommended_cadr_m3h"] > 100
    assert any("DIY" in a["title"] or "Box-Fan" in a["title"] for a in indoor_data["actions"])

    em = client.post(
        "/api/emissions-calculate",
        json={
            "current_mode": "car_solo",
            "alternative_mode": "public_transit",
            "one_way_distance_km": 12,
            "days_per_week": 5,
            "combine_errands": True,
            "avoid_waste_burning": True,
            "city_aqi": 280,
        },
    )
    assert em.status_code == 200
    assert em.json()["monthly_co2_avoided_kg"] > 40


def test_community_store_isolation(tmp_path: Path) -> None:
    store = CommunityStore(db_path=tmp_path / "test_community.db")
    initial = store.list_reports("Bhopal")
    assert len(initial) >= 2

    created = store.create_report(
        CommunityReportCreate(
            city="Bhopal",
            area_name="Shahpura Lake Road",
            category="waste_burning",
            severity="high",
            description="Dry leaves burned near park entrance at dusk.",
            lat=23.204,
            lon=77.428,
            reporter_name="Test Citizen",
        )
    )
    assert created.id > 0
    upvoted = store.upvote_report(created.id)
    assert upvoted is not None and upvoted.upvotes == 2
