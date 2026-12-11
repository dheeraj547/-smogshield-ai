"""Pydantic v2 data contracts for SmogShield AI."""

from __future__ import annotations

from typing import Literal, Optional
from pydantic import BaseModel, Field


AQICategory = Literal[
    "Good",
    "Satisfactory",
    "Moderate",
    "Poor",
    "Very Poor",
    "Severe",
]

DataProvenance = Literal["live_api", "live_model", "calibrated_fallback"]


class PollutantBreakdown(BaseModel):
    pm25: float = Field(..., description="PM2.5 concentration in µg/m³")
    pm10: float = Field(..., description="PM10 concentration in µg/m³")
    no2: float = Field(..., description="NO2 concentration in µg/m³")
    o3: float = Field(..., description="Ozone concentration in µg/m³")
    co: float = Field(..., description="CO concentration in µg/m³")
    so2: float = Field(..., description="SO2 concentration in µg/m³")


class WeatherSnapshot(BaseModel):
    temperature_c: float
    humidity_pct: float
    wind_speed_kmh: float
    boundary_layer_risk: str
    condition: str


class HourlyForecastPoint(BaseModel):
    hour_label: str
    aqi: int
    pm25: float
    ventilation_safe: bool


class SmartAQIResponse(BaseModel):
    city: str
    state: str
    lat: float
    lon: float
    aqi: int
    category: AQICategory
    dominant_pollutant: str
    pollutants: PollutantBreakdown
    weather: WeatherSnapshot
    forecast_24h: list[HourlyForecastPoint]
    best_ventilation_window: str
    health_precautions: list[str]
    outdoor_activity_guidance: list[str]
    data_provenance: DataProvenance
    uncertainty_note: str
    source_label: str
    updated_at: str


class UserLifestyleProfile(BaseModel):
    city: str = Field(default="Bhopal", min_length=1, max_length=80)
    age_group: Literal["child", "college_student", "adult", "senior", "respiratory_sensitive"] = "college_student"
    schedule_type: Literal["morning_commute", "work_from_home", "shift_worker", "school_college"] = "school_college"
    commute_mode: Literal["motorbike", "car_solo", "carpool", "public_transit", "walk_cycle"] = "motorbike"
    daily_commute_km: float = Field(default=14.0, ge=0.0, le=200.0)
    budget_tier: Literal["zero", "low_2k_5k", "standard_5k_plus"] = "zero"
    household_triggers: list[str] = Field(default_factory=lambda: ["dry_sweeping"])
    custom_query: str = Field(
        default="I'm a college student living in Bhopal. I travel by bike every day and have a limited budget. How can I reduce my exposure to winter smog?",
        max_length=1500,
    )


class HabitSwapItem(BaseModel):
    traditional_habit: str
    smogshield_alternative: str
    ai_reasoning: str
    category: str


class RagCitation(BaseModel):
    source_title: str
    excerpt: str
    relevance_score: float


class ImpactSummary(BaseModel):
    exposure_reduction_actions: list[str]
    exposure_distinction_note: str
    estimated_monthly_co2_saved_kg: float
    estimated_monthly_fuel_saved_inr: float
    calculation_assumptions: str


class PersonalizedPlanResponse(BaseModel):
    headline: str
    aqi_context: SmartAQIResponse
    morning_plan: list[str]
    travel_plan: list[str]
    home_plan: list[str]
    sustainability_plan: list[str]
    habit_comparison_table: list[HabitSwapItem]
    impact_summary: ImpactSummary
    rag_citations: list[RagCitation]
    uncertainty_disclosure: str
    generation_mode: Literal["gemini_rag", "openai_rag", "deterministic_rag"]


class IndoorOptimizeRequest(BaseModel):
    city: str = "Bhopal"
    budget_tier: Literal["zero", "low_2k_5k", "standard_5k_plus"] = "zero"
    room_size_sqft: int = Field(default=180, ge=50, le=2500)
    has_incense_or_smoking: bool = False
    cooking_fuel: Literal["lpg_png", "induction", "biomass_solid"] = "lpg_png"
    has_kitchen_exhaust: bool = True
    uses_dry_sweeping: bool = True


class IndoorActionItem(BaseModel):
    title: str
    description: str
    estimated_cost_inr: str
    priority: Literal["High", "Medium", "Preventive"]
    why_it_matters: str


class IndoorOptimizeResponse(BaseModel):
    city: str
    outdoor_aqi: int
    budget_label: str
    recommended_cadr_m3h: int
    best_ventilation_window: str
    actions: list[IndoorActionItem]
    filter_maintenance_tip: str


class EmissionsRequest(BaseModel):
    current_mode: Literal["car_solo", "motorbike", "auto_rickshaw"] = "car_solo"
    alternative_mode: Literal["public_transit", "carpool", "walk_cycle_clean_route"] = "public_transit"
    one_way_distance_km: float = Field(default=10.0, ge=0.5, le=120.0)
    days_per_week: int = Field(default=5, ge=1, le=7)
    combine_errands: bool = True
    avoid_waste_burning: bool = True
    city_aqi: int = Field(default=240, ge=0, le=600)


class EmissionsResponse(BaseModel):
    monthly_co2_avoided_kg: float
    annual_co2_avoided_kg: float
    monthly_fuel_savings_inr: float
    equivalent_trees_month: float
    exposure_safety_warning: Optional[str]
    exposure_vs_emissions_note: str
    methodology_assumptions: list[str]


class CommunityReportCreate(BaseModel):
    city: str = Field(..., min_length=2, max_length=60)
    area_name: str = Field(..., min_length=2, max_length=120)
    category: Literal["waste_burning", "construction_dust", "traffic_idling", "industrial_smoke", "clean_air_drive"]
    severity: Literal["low", "moderate", "high", "critical"] = "high"
    description: str = Field(..., min_length=8, max_length=500)
    lat: float = Field(..., ge=-90.0, le=90.0)
    lon: float = Field(..., ge=-180.0, le=180.0)
    reporter_name: str = Field(default="Community Member", max_length=60)


class CommunityReport(CommunityReportCreate):
    id: int
    upvotes: int
    status: Literal["reported", "verified", "action_scheduled"]
    created_at: str
