"""Domain engines for Daily Routine Generation, Indoor Optimization, and Sustainable Impact."""

from __future__ import annotations

from .schemas import (
    EmissionsRequest,
    EmissionsResponse,
    HabitSwapItem,
    ImpactSummary,
    IndoorActionItem,
    IndoorOptimizeRequest,
    IndoorOptimizeResponse,
    SmartAQIResponse,
    UserLifestyleProfile,
)

# Conservative indicative emission factors (kg CO2e per passenger-km)
_EMISSION_FACTORS_KG_PER_KM = {
    "car_solo": 0.165,
    "auto_rickshaw": 0.095,
    "motorbike": 0.055,
    "carpool": 0.068,
    "public_transit": 0.035,
    "walk_cycle_clean_route": 0.0,
}

# Approximate fuel cost in INR per km for India urban commute
_FUEL_COST_INR_PER_KM = {
    "car_solo": 8.5,
    "auto_rickshaw": 11.0,
    "motorbike": 2.4,
    "carpool": 3.5,
    "public_transit": 1.6,
    "walk_cycle_clean_route": 0.0,
}


def calculate_emissions(req: EmissionsRequest) -> EmissionsResponse:
    """Calculate estimated commute emission reductions and flag personal exposure risks."""
    round_trip_km = req.one_way_distance_km * 2.0
    trips_per_month = req.days_per_week * 4.33
    monthly_km = round_trip_km * trips_per_month

    cur_factor = _EMISSION_FACTORS_KG_PER_KM[req.current_mode]
    alt_factor = _EMISSION_FACTORS_KG_PER_KM[req.alternative_mode]
    mode_delta_kg = max(0.0, (cur_factor - alt_factor) * monthly_km)

    errand_bonus_kg = 4.2 if req.combine_errands else 0.0
    waste_bonus_kg = 6.5 if req.avoid_waste_burning else 0.0

    monthly_co2 = round(mode_delta_kg + errand_bonus_kg + waste_bonus_kg, 1)
    annual_co2 = round(monthly_co2 * 12.0, 1)

    cur_cost = _FUEL_COST_INR_PER_KM[req.current_mode]
    alt_cost = _FUEL_COST_INR_PER_KM[req.alternative_mode]
    monthly_savings = round(max(0.0, (cur_cost - alt_cost) * monthly_km), 0)

    # ~1.8 kg CO2 absorbed per mature urban tree per month (indicative)
    trees_eq = round(monthly_co2 / 1.8, 1)

    exposure_warning = None
    if req.alternative_mode == "walk_cycle_clean_route" and req.city_aqi > 150:
        exposure_warning = (
            f"Caution: At current AQI {req.city_aqi}, vigorous outdoor cycling increases your inhaled PM2.5 dose. "
            "Use enclosed public transit with a well-fitting N95 mask on Poor/Severe days, and cycle only on cleaner days (AQI ≤ 150)."
        )

    return EmissionsResponse(
        monthly_co2_avoided_kg=monthly_co2,
        annual_co2_avoided_kg=annual_co2,
        monthly_fuel_savings_inr=monthly_savings,
        equivalent_trees_month=trees_eq,
        exposure_safety_warning=exposure_warning,
        exposure_vs_emissions_note=(
            "Reducing personal exposure (masks, indoor filtration, timing workouts) protects your lungs today, "
            "whereas switching commute modes and stopping waste burning reduces citywide emissions. Both matter, via different mechanisms."
        ),
        methodology_assumptions=[
            f"Round-trip distance: {round_trip_km:.1f} km/day × {req.days_per_week} days/week (~{monthly_km:.0f} km/month).",
            f"Emission factor shift: {cur_factor:.3f} → {alt_factor:.3f} kg CO₂e/passenger-km (indicative urban Indian fleet averages).",
            "Actual reductions vary by vehicle age, fuel type, bus/metro occupancy, and local traffic congestion.",
        ],
    )


def optimize_indoor_air(req: IndoorOptimizeRequest, aqi_data: SmartAQIResponse) -> IndoorOptimizeResponse:
    """Generate budget-tiered indoor air quality optimization steps."""
    # Room volume assuming 9.5 ft ceiling (~2.9 m); convert sqft to m² (* 0.0929)
    room_m3 = req.room_size_sqft * 0.0929 * 2.9
    recommended_cadr = round(room_m3 * 4.5)

    actions: list[IndoorActionItem] = []

    if req.has_incense_or_smoking:
        actions.append(
            IndoorActionItem(
                title="Pause indoor incense, candles, and smoke",
                description="Stop burning agarbatti, dhoop, mosquito coils, and tobacco indoors during high-AQI days.",
                estimated_cost_inr="₹0",
                priority="High",
                why_it_matters="Indoor combustion can spike room PM2.5 above outdoor levels within minutes.",
            )
        )

    if req.uses_dry_sweeping:
        actions.append(
            IndoorActionItem(
                title="Switch from dry sweeping to damp mopping",
                description="Use a wet mop and damp microfiber cloth on floors, desks, and window sills daily.",
                estimated_cost_inr="₹0",
                priority="High",
                why_it_matters="Dry brooming re-aerosolizes settled toxic dust into children's and adults' breathing zones.",
            )
        )

    if req.cooking_fuel == "biomass_solid" or not req.has_kitchen_exhaust:
        actions.append(
            IndoorActionItem(
                title="Control cooking smoke & kitchen ventilation",
                description="Run an exhaust fan while frying/tadka, keep lids on pans, and avoid solid biomass fuels indoors.",
                estimated_cost_inr="₹0 – ₹1,500",
                priority="High",
                why_it_matters="Cooking oils and biomass combustion generate ultrafine particulates and NO₂.",
            )
        )

    actions.append(
        IndoorActionItem(
            title="Sync window opening to the outdoor AQI curve",
            description=f"Keep windows closed during morning/evening peaks; ventilate briefly only around {aqi_data.best_ventilation_window}.",
            estimated_cost_inr="₹0",
            priority="High" if aqi_data.aqi > 200 else "Medium",
            why_it_matters="Prevents outdoor winter smog from flooding bedrooms while refreshing indoor CO₂ when air is cleaner.",
        )
    )

    if req.budget_tier == "zero":
        budget_label = "₹0 (Zero-Cost Behavioral & Sealing Plan)"
        actions.append(
            IndoorActionItem(
                title="Create a sealed 'Clean-Air Sleeping Zone'",
                description="Tuck rolled cotton towels or weatherstripping along bedroom door/window gaps on Severe smog nights.",
                estimated_cost_inr="₹0",
                priority="Preventive",
                why_it_matters="Reduces infiltration of outdoor PM2.5 during the 7–8 hours you sleep.",
            )
        )
    elif req.budget_tier == "low_2k_5k":
        budget_label = "₹2,000 – ₹5,000 (DIY / Compact Filtration)"
        actions.append(
            IndoorActionItem(
                title="Build a DIY Box-Fan + MERV-13 / HEPA Panel Filter",
                description=f"Pair a standard box/pedestal fan with a taped MERV-13 or replacement HEPA filter sized for your {req.room_size_sqft} sq ft room.",
                estimated_cost_inr="₹2,200 – ₹4,500",
                priority="High",
                why_it_matters="Delivers high clean-air airflow at a fraction of commercial purifier pricing when doors/windows stay closed.",
            )
        )
    else:
        budget_label = "₹5,000 – ₹15,000+ (True HEPA H13 Purifier)"
        actions.append(
            IndoorActionItem(
                title=f"Run a True HEPA H13 purifier (CADR ≥ {recommended_cadr} m³/h)",
                description="Place in the primary bedroom away from walls; keep ionizer/ozone modes turned OFF.",
                estimated_cost_inr="₹6,500 – ₹14,000",
                priority="High",
                why_it_matters="Achieves ~4–5 air changes per hour without generating lung-irritating ozone.",
            )
        )

    return IndoorOptimizeResponse(
        city=aqi_data.city,
        outdoor_aqi=aqi_data.aqi,
        budget_label=budget_label,
        recommended_cadr_m3h=recommended_cadr,
        best_ventilation_window=aqi_data.best_ventilation_window,
        actions=actions,
        filter_maintenance_tip=(
            "Vacuum outer mesh pre-filters every 2 weeks during winter smog months and replace HEPA/MERV media "
            "when airflow drops or grey saturation deepens."
        ),
    )


def build_deterministic_plan(
    profile: UserLifestyleProfile,
    aqi_data: SmartAQIResponse,
) -> tuple[str, list[str], list[str], list[str], list[str], list[HabitSwapItem], ImpactSummary]:
    """Build structured, evidence-grounded personalized clean-air routine and impact breakdown."""
    aqi = aqi_data.aqi
    is_high = aqi > 200
    is_moderate = 100 < aqi <= 200

    headline = (
        f"Personalized Clean-Air Plan for {profile.age_group.replace('_', ' ').title()} in {aqi_data.city} "
        f"(AQI {aqi} — {aqi_data.category})"
    )

    morning_plan = [
        f"Check live {aqi_data.city} AQI before leaving (currently {aqi} {aqi_data.category}, dominant: {aqi_data.dominant_pollutant}).",
        (
            "Skip outdoor morning jogging or brisk workouts today; do 20–30 min bodyweight/yoga indoors instead."
            if is_high
            else "Keep morning outdoor exercise light and away from busy traffic junctions."
            if is_moderate
            else "Outdoor morning walk or light exercise is safe today."
        ),
        (
            "Carry a well-fitting N95/KN95 respirator (check nose-clip seal) for unavoidable outdoor commutes."
            if aqi > 180
            else "Keep a clean mask handy if passing construction or heavy diesel corridors."
        ),
    ]
    if profile.age_group in {"child", "senior", "respiratory_sensitive"}:
        morning_plan.append("Ensure prescribed inhalers/medications are packed and delay departure until after peak morning inversion if feasible.")

    if profile.commute_mode == "motorbike":
        travel_plan = [
            "Avoid riding in tailpipe wakes behind buses/trucks; use side streets with lower traffic density where safe.",
            "Combine campus/work errands into one midday trip instead of multiple peak-hour rides.",
            "Turn off your bike engine at red lights longer than 20 seconds to cut idling exhaust.",
            "On Severe/Very Poor days (AQI > 250), switch to public transit or shared rides with an N95 mask to cut direct lung dose.",
        ]
    elif profile.commute_mode == "car_solo":
        travel_plan = [
            "Set car AC to RECIRCULATE mode in congested traffic to block exterior exhaust plumes.",
            "Replace solo drives 2–3 days/week with Metro, bus, or carpooling to cut per-passenger emissions.",
            "Combine evening errands into one chained trip while the engine is already warm.",
        ]
    else:
        travel_plan = [
            "Time essential travel closer to the midday mixing window when possible.",
            "Wait slightly back from main road curbs while boarding buses/autos to avoid concentrated exhaust puffs.",
            "Avoid unnecessary idling or short motorized hops when walking on low-AQI corridors is safe.",
        ]

    home_plan = [
        "Keep indoor combustion (incense/agarbatti, candles, smoking) near zero during winter smog episodes.",
        "Use damp mopping and wet cloths instead of dry brooming so settled dust doesn't re-enter the air.",
        f"Keep windows closed during morning/night peaks; open briefly only around {aqi_data.best_ventilation_window}.",
    ]
    if profile.budget_tier == "zero":
        home_plan.append("Zero-cost tip: Seal bedroom door/window gaps with rolled towels at night and run kitchen exhaust while cooking.")
    elif profile.budget_tier == "low_2k_5k":
        home_plan.append("Low-cost upgrade (₹2,000–₹5,000): Set up a DIY box-fan + MERV-13/HEPA filter in your study/sleeping room.")
    else:
        home_plan.append("Run a True HEPA H13 purifier (no ionizer mode) in your main bedroom and clean pre-filters biweekly.")

    sustainability_plan = [
        "Choose shared rides or public transport where practical to reduce per-passenger urban emissions.",
        "Never burn dry leaves, packaging, or household waste—use municipal collection or report neighborhood burning in the Community tab.",
        "Practice trip-chaining and zero idling to lower neighborhood NO₂ and PM2.5 spikes.",
    ]

    habit_table = [
        HabitSwapItem(
            traditional_habit="Outdoor morning jogging",
            smogshield_alternative="Indoor bodyweight/yoga workout during high AQI",
            ai_reasoning="Vigorous exercise multiplies breathing rate 5–10×; shifting indoors prevents deep lung deposition of PM2.5.",
            category="Health & Routine",
        ),
        HabitSwapItem(
            traditional_habit="Solo motorized commute in peak smog" if profile.commute_mode in {"car_solo", "motorbike"} else "Frequent separate short trips",
            smogshield_alternative="Public transport / carpool + combined errands",
            ai_reasoning="Cuts per-passenger CO₂e and tailpipe NOx while reducing time spent breathing concentrated traffic plumes.",
            category="Mobility",
        ),
        HabitSwapItem(
            traditional_habit="Dry brooming & burning incense indoors",
            smogshield_alternative="Damp mopping & smoke-free indoor routine",
            ai_reasoning="Prevents coarse/fine settled dust resuspension and avoids adding indoor combustion PM2.5 on top of outdoor smog.",
            category="Indoor Air",
        ),
        HabitSwapItem(
            traditional_habit="Burning dry waste or leaves",
            smogshield_alternative="Segregated waste collection / community reporting",
            ai_reasoning="Eliminates toxic street-level smoke plumes containing fine particulates and polycyclic aromatic hydrocarbons.",
            category="Community",
        ),
    ]

    # Calculate illustrative emission savings if shifting half of solo trips to transit/carpool
    shift_from = "car_solo" if profile.commute_mode == "car_solo" else "motorbike"
    em = calculate_emissions(
        EmissionsRequest(
            current_mode=shift_from if shift_from in {"car_solo", "motorbike"} else "motorbike",
            alternative_mode="public_transit",
            one_way_distance_km=max(1.0, profile.daily_commute_km / 2.0),
            days_per_week=4,
            combine_errands=True,
            avoid_waste_burning=True,
            city_aqi=aqi,
        )
    )

    impact = ImpactSummary(
        exposure_reduction_actions=[
            "Wearing a tight-fitting N95/KN95 respirator outdoors when AQI > 180",
            "Shifting vigorous exercise indoors & syncing window ventilation to midday dips",
            "Damp cleaning & eliminating indoor incense/smoke",
        ],
        exposure_distinction_note=(
            "Important distinction: Masks, indoor filtration, and rescheduling workouts reduce YOUR personal pollutant "
            "inhalation, whereas shared transit, zero idling, and stopping waste burning reduce CITYWIDE emissions."
        ),
        estimated_monthly_co2_saved_kg=em.monthly_co2_avoided_kg,
        estimated_monthly_fuel_saved_inr=em.monthly_fuel_savings_inr,
        calculation_assumptions=f"Estimated if shifting ~4 days/week of {profile.daily_commute_km:.0f} km/day travel to public transit + combining errands. Actual savings depend on distance, vehicle efficiency, and occupancy.",
    )

    return headline, morning_plan, travel_plan, home_plan, sustainability_plan, habit_table, impact
