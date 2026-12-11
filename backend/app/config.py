"""Configuration and curated city metadata for SmogShield AI."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BASE_DIR.parent
KNOWLEDGE_BASE_DIR = BASE_DIR / "knowledge_base"
DATA_DIR = BASE_DIR / "data"
FRONTEND_DIR = PROJECT_ROOT / "frontend"

load_dotenv(PROJECT_ROOT / ".env")
load_dotenv(BASE_DIR / ".env")


@dataclass(frozen=True)
class CityProfile:
    """Geographic and seasonal baseline metadata for supported cities."""

    name: str
    state: str
    lat: float
    lon: float
    typical_winter_aqi: int
    dominant_pollutant: str
    winter_inversion_risk: str


CITY_REGISTRY: dict[str, CityProfile] = {
    "bhopal": CityProfile("Bhopal", "Madhya Pradesh", 23.2599, 77.4126, 218, "PM2.5", "Moderate-High"),
    "delhi": CityProfile("Delhi", "NCT Delhi", 28.6139, 77.2090, 342, "PM2.5", "Severe"),
    "lucknow": CityProfile("Lucknow", "Uttar Pradesh", 26.8467, 80.9462, 286, "PM2.5", "High"),
    "patna": CityProfile("Patna", "Bihar", 25.5941, 85.1376, 298, "PM2.5", "High"),
    "kanpur": CityProfile("Kanpur", "Uttar Pradesh", 26.4499, 80.3319, 308, "PM2.5", "Severe"),
    "jaipur": CityProfile("Jaipur", "Rajasthan", 26.9124, 75.7873, 212, "PM10", "Moderate"),
    "chandigarh": CityProfile("Chandigarh", "Chandigarh", 30.7333, 76.7794, 174, "PM2.5", "Moderate"),
    "mumbai": CityProfile("Mumbai", "Maharashtra", 19.0760, 72.8777, 146, "PM10", "Low-Moderate"),
    "kolkata": CityProfile("Kolkata", "West Bengal", 22.5726, 88.3639, 234, "PM2.5", "High"),
    "bengaluru": CityProfile("Bengaluru", "Karnataka", 12.9716, 77.5946, 94, "PM2.5", "Low"),
}


class Settings:
    """Runtime settings read from environment variables."""

    def __init__(self) -> None:
        self.gemini_api_key: str = os.getenv("GEMINI_API_KEY", "").strip()
        self.openai_api_key: str = os.getenv("OPENAI_API_KEY", "").strip()
        self.openaq_api_key: str = os.getenv("OPENAQ_API_KEY", "").strip()
        self.openweather_api_key: str = os.getenv("OPENWEATHER_API_KEY", "").strip()
        self.gemini_model: str = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip()
        self.openai_model: str = os.getenv("OPENAI_MODEL", "gpt-4o-mini").strip()
        self.db_path: Path = Path(os.getenv("SMOGSHIELD_DB_PATH", str(DATA_DIR / "community.db")))


settings = Settings()
