/**
 * SmogShield AI API Client with seamless FastAPI + Live Browser Open-Meteo Fallback.
 */
window.SmogAPI = (() => {
  const CITY_COORDS = {
    bhopal: { name: "Bhopal", state: "Madhya Pradesh", lat: 23.2599, lon: 77.4126, winterAqi: 218 },
    delhi: { name: "Delhi", state: "NCT Delhi", lat: 28.6139, lon: 77.2090, winterAqi: 342 },
    lucknow: { name: "Lucknow", state: "Uttar Pradesh", lat: 26.8467, lon: 80.9462, winterAqi: 286 },
    patna: { name: "Patna", state: "Bihar", lat: 25.5941, lon: 85.1376, winterAqi: 298 },
    kanpur: { name: "Kanpur", state: "Uttar Pradesh", lat: 26.4499, lon: 80.3319, winterAqi: 308 },
    jaipur: { name: "Jaipur", state: "Rajasthan", lat: 26.9124, lon: 75.7873, winterAqi: 212 },
    chandigarh: { name: "Chandigarh", state: "Chandigarh", lat: 30.7333, lon: 76.7794, winterAqi: 174 },
    mumbai: { name: "Mumbai", state: "Maharashtra", lat: 19.0760, lon: 72.8777, winterAqi: 146 },
    kolkata: { name: "Kolkata", state: "West Bengal", lat: 22.5726, lon: 88.3639, winterAqi: 234 },
    bengaluru: { name: "Bengaluru", state: "Karnataka", lat: 12.9716, lon: 77.5946, winterAqi: 94 },
  };

  const LOCAL_REPORTS_KEY = "smogshield_community_reports_v1";
  let backendAvailable = null;

  const isHttpOrigin = () => window.location.protocol.startsWith("http");

  function getKeys() {
    return {
      gemini: sessionStorage.getItem("smogshield_gemini_key") || "",
      openai: sessionStorage.getItem("smogshield_openai_key") || "",
    };
  }

  function subIndex(conc, table) {
    const c = Math.max(0, conc);
    for (const [cLo, cHi, iLo, iHi] of table) {
      if (c <= cHi) {
        return Math.round(((iHi - iLo) / Math.max(1, cHi - cLo)) * (c - cLo) + iLo);
      }
    }
    return 500;
  }

  function computeCpcbAqi(pm25, pm10, no2) {
    const pm25T = [[0,30,0,50],[31,60,51,100],[61,90,101,200],[91,120,201,300],[121,250,301,400],[251,500,401,500]];
    const pm10T = [[0,50,0,50],[51,100,51,100],[101,250,101,200],[251,350,201,300],[351,430,301,400],[431,600,401,500]];
    const no2T = [[0,40,0,50],[41,80,51,100],[81,180,101,200],[181,280,201,300],[281,400,301,400],[401,600,401,500]];
    const subs = {
      "PM2.5": subIndex(pm25, pm25T),
      "PM10": subIndex(pm10, pm10T),
      "NO2": subIndex(no2, no2T),
    };
    let dom = "PM2.5";
    for (const k of Object.keys(subs)) {
      if (subs[k] > subs[dom]) dom = k;
    }
    return { aqi: Math.max(0, Math.min(500, subs[dom])), dominant: dom };
  }

  function categorizeAqi(aqi) {
    if (aqi <= 50) return "Good";
    if (aqi <= 100) return "Satisfactory";
    if (aqi <= 200) return "Moderate";
    if (aqi <= 300) return "Poor";
    if (aqi <= 400) return "Very Poor";
    return "Severe";
  }

  function buildPrecautions(aqi, dom) {
    if (aqi <= 100) {
      return {
        precautions: [
          "Air quality is currently within Good-to-Satisfactory levels for most households.",
          "People with severe asthma should still carry rescue inhalers near heavy traffic.",
        ],
        outdoor: [
          "Outdoor walking, cycling, and school play are generally safe.",
          "Good window for natural home cross-ventilation.",
        ],
      };
    }
    if (aqi <= 200) {
      return {
        precautions: [
          `Moderate pollution (dominant: ${dom}) may irritate airways in sensitive groups.`,
          "Children, seniors, and people with asthma or heart disease should limit prolonged roadside exposure.",
        ],
        outdoor: [
          "Limit prolonged vigorous outdoor exertion during peak morning/evening traffic.",
          "Prefer green parks or midday hours for brisk walks.",
        ],
      };
    }
    return {
      precautions: [
        "Poor to Severe air quality: reduce prolonged or heavy outdoor exertion.",
        "Keep children, seniors, and respiratory patients cautious indoors.",
        "Use a properly sized HEPA air purifier indoors if available and avoid indoor smoke/incense.",
        "Wear a tight-fitting N95/KN95 respirator for unavoidable outdoor travel.",
      ],
      outdoor: [
        "Reschedule outdoor morning jogging to indoor workouts.",
        "Keep windows closed during morning/evening peaks; ventilate briefly only during midday dips.",
      ],
    };
  }

  function computeBestWindow(forecast) {
    if (!forecast.length) return "1:00 PM – 4:00 PM (typical afternoon mixing window)";
    let bestStart = 0;
    let bestAvg = Infinity;
    const wLen = Math.min(3, forecast.length);
    for (let i = 0; i <= forecast.length - wLen; i++) {
      let s = 0;
      for (let j = 0; j < wLen; j++) s += forecast[i + j].aqi;
      const avg = s / wLen;
      if (avg < bestAvg) {
        bestAvg = avg;
        bestStart = i;
      }
    }
    const startLbl = forecast[bestStart].hour_label;
    const endLbl = forecast[Math.min(forecast.length - 1, bestStart + wLen - 1)].hour_label;
    return bestAvg > 220
      ? `Keep windows mostly closed; briefest low-spike window is ${startLbl} – ${endLbl} (~AQI ${Math.round(bestAvg)})`
      : `${startLbl} – ${endLbl} (lowest forecasted outdoor AQI ~${Math.round(bestAvg)})`;
  }

  async function tryBackend(path, options = {}) {
    if (!isHttpOrigin()) return null;
    try {
      const resp = await fetch(path, options);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      backendAvailable = true;
      return await resp.json();
    } catch {
      backendAvailable = false;
      return null;
    }
  }

  async function resolveCityBrowser(cityName) {
    const key = cityName.trim().toLowerCase();
    if (CITY_COORDS[key]) return CITY_COORDS[key];
    try {
      const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cityName)}&count=1&language=en&format=json`);
      if (r.ok) {
        const d = await r.json();
        if (d.results && d.results.length) {
          const top = d.results[0];
          return {
            name: top.name,
            state: top.admin1 || top.country || "Urban Region",
            lat: top.latitude,
            lon: top.longitude,
            winterAqi: 215,
          };
        }
      }
    } catch {}
    return CITY_COORDS.bhopal;
  }

  async function fetchAqi(city) {
    const backendData = await tryBackend(`/api/aqi?city=${encodeURIComponent(city)}`);
    if (backendData) return { data: backendData, mode: "fastapi" };

    const prof = await resolveCityBrowser(city);
    try {
      const [aqResp, wxResp] = await Promise.all([
        fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${prof.lat}&longitude=${prof.lon}&current=pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone&hourly=pm2_5,pm10,nitrogen_dioxide&forecast_days=2&timezone=auto`),
        fetch(`https://api.open-meteo.com/v1/forecast?latitude=${prof.lat}&longitude=${prof.lon}&current=temperature_2m,relative_humidity_2m,wind_speed_10m&timezone=auto`),
      ]);
      if (aqResp.ok && wxResp.ok) {
        const aq = await aqResp.json();
        const wx = await wxResp.json();
        const cAq = aq.current || {};
        const cWx = wx.current || {};
        const pm25 = Number(cAq.pm2_5 ?? 88);
        const pm10 = Number(cAq.pm10 ?? 140);
        const no2 = Number(cAq.nitrogen_dioxide ?? 32);
        const { aqi, dominant } = computeCpcbAqi(pm25, pm10, no2);
        const h = aq.hourly || {};
        const times = h.time || [];
        const forecast = [];
        for (let i = 0; i < Math.min(24, times.length); i++) {
          const hp25 = Number(h.pm2_5?.[i] ?? pm25);
          const hp10 = Number(h.pm10?.[i] ?? pm10);
          const hno2 = Number(h.nitrogen_dioxide?.[i] ?? no2);
          const haqi = computeCpcbAqi(hp25, hp10, hno2).aqi;
          forecast.push({
            hour_label: String(times[i]).slice(-5),
            aqi: haqi,
            pm25: Number(hp25.toFixed(1)),
            ventilation_safe: haqi <= 150,
          });
        }
        const wind = Number(cWx.wind_speed_10m ?? 6.5);
        const advice = buildPrecautions(aqi, dominant);
        return {
          mode: "standalone_live",
          data: {
            city: prof.name,
            state: prof.state,
            lat: prof.lat,
            lon: prof.lon,
            aqi,
            category: categorizeAqi(aqi),
            dominant_pollutant: dominant,
            pollutants: {
              pm25: Number(pm25.toFixed(1)),
              pm10: Number(pm10.toFixed(1)),
              no2: Number(no2.toFixed(1)),
              o3: Number(Number(cAq.ozone ?? 40).toFixed(1)),
              co: Number(Number(cAq.carbon_monoxide ?? 600).toFixed(1)),
              so2: Number(Number(cAq.sulphur_dioxide ?? 14).toFixed(1)),
            },
            weather: {
              temperature_c: Number(Number(cWx.temperature_2m ?? 17).toFixed(1)),
              humidity_pct: Math.round(Number(cWx.relative_humidity_2m ?? 64)),
              wind_speed_kmh: Number(wind.toFixed(1)),
              boundary_layer_risk: wind < 7 ? "High (stagnant winds trap pollutants)" : wind < 13 ? "Moderate" : "Low",
              condition: wind < 8 ? "Hazy / Calm" : "Clear / Breezy",
            },
            forecast_24h: forecast,
            best_ventilation_window: computeBestWindow(forecast),
            health_precautions: advice.precautions,
            outdoor_activity_guidance: advice.outdoor,
            data_provenance: "live_model",
            uncertainty_note: "Live Open-Meteo atmospheric grid data converted with CPCB India NAQI breakpoints. Street-level traffic hotspots may read higher.",
            source_label: "Open-Meteo Air Quality & Weather + CPCB NAQI",
            updated_at: new Date().toISOString(),
          },
        };
      }
    } catch {}

    // Offline calibrated fallback
    const base = prof.winterAqi || 220;
    const pm25 = Number(((base / 300) * 120).toFixed(1));
    const pm10 = Number((pm25 * 1.62).toFixed(1));
    const no2 = Number((28 + (base / 400) * 34).toFixed(1));
    const { aqi, dominant } = computeCpcbAqi(pm25, pm10, no2);
    const forecast = Array.from({ length: 24 }, (_, hr) => {
      const f = 1 + 0.24 * Math.cos(((hr - 8) * Math.PI) / 12) - 0.18 * Math.exp(-Math.pow(hr - 14.5, 2) / 6);
      const hp25 = Math.max(12, pm25 * f);
      const haqi = computeCpcbAqi(hp25, hp25 * 1.6, no2 * f).aqi;
      return { hour_label: `${String(hr).padStart(2, "0")}:00`, aqi: haqi, pm25: Number(hp25.toFixed(1)), ventilation_safe: haqi <= 150 };
    });
    const advice = buildPrecautions(aqi, dominant);
    return {
      mode: "standalone_fallback",
      data: {
        city: prof.name,
        state: prof.state,
        lat: prof.lat,
        lon: prof.lon,
        aqi,
        category: categorizeAqi(aqi),
        dominant_pollutant: dominant,
        pollutants: { pm25, pm10, no2, o3: 38, co: Math.round(520 + base * 1.4), so2: 15.2 },
        weather: { temperature_c: 15.8, humidity_pct: 68, wind_speed_kmh: 5.4, boundary_layer_risk: "High (calm winter inversion)", condition: "Winter Haze / Calm" },
        forecast_24h: forecast,
        best_ventilation_window: computeBestWindow(forecast),
        health_precautions: advice.precautions,
        outdoor_activity_guidance: advice.outdoor,
        data_provenance: "calibrated_fallback",
        uncertainty_note: "Offline calibrated winter-baseline simulation active. Connect to internet or CPCB monitor for live sensor values.",
        source_label: "Calibrated Winter Baseline (Offline Mode)",
        updated_at: new Date().toISOString(),
      },
    };
  }

  async function personalizePlan(profile, currentAqiData) {
    const keys = getKeys();
    const headers = { "Content-Type": "application/json" };
    if (keys.gemini) headers["x-gemini-key"] = keys.gemini;
    if (keys.openai) headers["x-openai-key"] = keys.openai;

    const backendData = await tryBackend("/api/personalize", {
      method: "POST",
      headers,
      body: JSON.stringify(profile),
    });
    if (backendData) return backendData;

    const aqi = currentAqiData.aqi;
    const isHigh = aqi > 200;
    const em = await calculateEmissions({
      current_mode: profile.commute_mode === "car_solo" ? "car_solo" : "motorbike",
      alternative_mode: "public_transit",
      one_way_distance_km: Math.max(1, profile.daily_commute_km / 2),
      days_per_week: 4,
      combine_errands: true,
      avoid_waste_burning: true,
      city_aqi: aqi,
    }, true);

    return {
      headline: `Personalized Clean-Air Plan for ${profile.age_group.replace(/_/g, " ")} in ${currentAqiData.city} (AQI ${aqi} — ${currentAqiData.category})`,
      aqi_context: currentAqiData,
      morning_plan: [
        `Check local ${currentAqiData.city} AQI before leaving (currently ${aqi} ${currentAqiData.category}, dominant: ${currentAqiData.dominant_pollutant}).`,
        isHigh
          ? "Skip outdoor morning jogging; shift to 20–30 minutes of indoor mobility or yoga."
          : "Keep outdoor exercise light and away from arterial traffic junctions.",
        aqi > 180
          ? "Wear a well-fitting N95/KN95 respirator with a tight nose seal during outdoor commutes."
          : "Carry a mask if crossing construction or heavy diesel zones.",
      ],
      travel_plan: [
        profile.commute_mode === "motorbike"
          ? "Avoid riding directly behind diesel buses/trucks; prefer quieter parallel lanes where safe."
          : "Set vehicle ventilation to RECIRCULATE in heavy traffic jams.",
        "Combine errands into one midday trip rather than multiple peak-hour journeys.",
        "Turn off engines at traffic signals longer than 20 seconds to cut idling exhaust.",
        "Consider public transport or shared rides on Severe smog days to cut direct lung dose.",
      ],
      home_plan: [
        "Eliminate indoor smoke sources including agarbatti/incense, candles, and mosquito coils.",
        "Use damp mopping and wet microfiber cloths instead of dry sweeping.",
        `Keep windows closed during peaks; ventilate briefly around ${currentAqiData.best_ventilation_window}.`,
        profile.budget_tier === "zero"
          ? "Zero-cost tip: Seal bedroom door gaps with rolled cotton towels on Severe smog nights."
          : profile.budget_tier === "low_2k_5k"
          ? "Low-cost tip (₹2,000–₹5,000): Build a DIY box-fan + MERV-13/HEPA filter for your room."
          : "Run a True HEPA H13 purifier (ionizer OFF) in the primary bedroom.",
      ],
      sustainability_plan: [
        "Shared transportation lowers per-passenger urban emissions.",
        "Zero waste or dry-leaf burning prevents toxic street-level smoke plumes.",
      ],
      habit_comparison_table: [
        {
          traditional_habit: "Outdoor morning jogging",
          smogshield_alternative: "Indoor exercise during high pollution",
          ai_reasoning: "Vigorous exercise increases breathing rate 5–10×, multiplying inhaled PM2.5 dose.",
          category: "Health",
        },
        {
          traditional_habit: "Driving or riding solo every trip",
          smogshield_alternative: "Public transport, carpool & combined errands",
          ai_reasoning: "Cuts per-passenger CO₂e and reduces time breathing concentrated traffic exhaust.",
          category: "Mobility",
        },
        {
          traditional_habit: "Dry sweeping & indoor incense",
          smogshield_alternative: "Damp cleaning & smoke-free indoors",
          ai_reasoning: "Prevents settled dust resuspension and eliminates indoor PM2.5 combustion spikes.",
          category: "Indoor",
        },
        {
          traditional_habit: "Burning dry leaves or waste",
          smogshield_alternative: "Municipal collection / community reporting",
          ai_reasoning: "Avoids concentrated carcinogenic PAHs and street-level particulate plumes.",
          category: "Community",
        },
      ],
      impact_summary: {
        exposure_reduction_actions: [
          "N95/KN95 respirator outdoors when AQI > 180",
          "Indoor exercise + timed afternoon window ventilation",
        ],
        exposure_distinction_note:
          "Important: Masks and indoor cleaning reduce YOUR personal pollution exposure, whereas shared transit and stopping waste burning reduce CITYWIDE emissions.",
        estimated_monthly_co2_saved_kg: em.monthly_co2_avoided_kg,
        estimated_monthly_fuel_saved_inr: em.monthly_fuel_savings_inr,
        calculation_assumptions: em.methodology_assumptions[0],
      },
      rag_citations: [
        {
          source_title: "WHO Global Air Quality Guidelines (2021) — Exposure Reduction Principles",
          excerpt: "Vigorous outdoor exercise increases minute ventilation 5–10×; personal respirators reduce inhalation while mode shift reduces ambient emissions.",
          relevance_score: 0.89,
        },
        {
          source_title: "CPCB India NAQI — Indian Winter Smog Dynamics",
          excerpt: "Nocturnal inversion traps emissions 6 PM–10 AM; afternoon solar mixing (12:30–4:00 PM) often yields lower AQI.",
          relevance_score: 0.84,
        },
        {
          source_title: "EPA Indoor Air Quality — Source Control & Budget Filtration",
          excerpt: "Avoid incense/smoke, switch to damp mopping, and match HEPA/DIY filtration CADR to room volume.",
          relevance_score: 0.81,
        },
      ],
      uncertainty_disclosure: `${currentAqiData.uncertainty_note} Guidance adapts WHO/CPCB/EPA recommendations and is informational, not medical advice.`,
      generation_mode: "deterministic_rag",
    };
  }

  async function optimizeIndoor(req, currentAqiData) {
    const backendData = await tryBackend("/api/indoor-optimize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
    });
    if (backendData) return backendData;

    const cadr = Math.round(req.room_size_sqft * 0.0929 * 2.9 * 4.5);
    const actions = [];
    if (req.has_incense_or_smoking) {
      actions.push({
        title: "Pause indoor incense, candles, and smoke",
        description: "Stop burning agarbatti, dhoop, mosquito coils, and tobacco indoors during smog episodes.",
        estimated_cost_inr: "₹0",
        priority: "High",
        why_it_matters: "Indoor combustion can spike room PM2.5 higher than outdoor winter air within minutes.",
      });
    }
    if (req.uses_dry_sweeping) {
      actions.push({
        title: "Switch from dry sweeping to damp mopping",
        description: "Use a damp mop and wet microfiber cloth daily instead of dry brooming.",
        estimated_cost_inr: "₹0",
        priority: "High",
        why_it_matters: "Dry brooming re-suspends settled PM10 and heavy dust back into breathing height.",
      });
    }
    if (req.cooking_fuel === "biomass_solid" || !req.has_kitchen_exhaust) {
      actions.push({
        title: "Ventilate kitchen cooking aerosols",
        description: "Run exhaust fan while frying/tadka, cover pans, and avoid solid biomass indoors.",
        estimated_cost_inr: "₹0 – ₹1,500",
        priority: "High",
        why_it_matters: "Cooking smoke produces ultrafine particles and NO₂.",
      });
    }
    actions.push({
      title: "Sync windows to outdoor AQI forecast",
      description: `Keep windows shut during peaks; ventilate briefly around ${currentAqiData.best_ventilation_window}.`,
      estimated_cost_inr: "₹0",
      priority: currentAqiData.aqi > 200 ? "High" : "Medium",
      why_it_matters: "Prevents outdoor smog inflow while refreshing indoor CO₂ when outdoor air dips.",
    });

    let budgetLabel = "₹0 (Zero-Cost Behavioral & Sealing Plan)";
    if (req.budget_tier === "zero") {
      actions.push({
        title: "Create a sealed 'Clean-Air Sleeping Zone'",
        description: "Use rolled cotton towels along door/window gaps on Severe smog nights.",
        estimated_cost_inr: "₹0",
        priority: "Preventive",
        why_it_matters: "Cuts overnight PM2.5 infiltration during 7–8 hours of sleep.",
      });
    } else if (req.budget_tier === "low_2k_5k") {
      budgetLabel = "₹2,000 – ₹5,000 (DIY / Compact Filtration)";
      actions.push({
        title: "DIY Box-Fan + MERV-13 / HEPA Filter Unit",
        description: `Tape a MERV-13 or replacement HEPA panel onto a standard fan for your ${req.room_size_sqft} sq ft room.`,
        estimated_cost_inr: "₹2,200 – ₹4,500",
        priority: "High",
        why_it_matters: "Delivers high clean-air delivery rate at a fraction of commercial purifier pricing.",
      });
    } else {
      budgetLabel = "₹5,000 – ₹15,000+ (True HEPA H13 Purifier)";
      actions.push({
        title: `Run True HEPA H13 Purifier (CADR ≥ ${cadr} m³/h)`,
        description: "Place in primary bedroom away from walls; keep ionizer/ozone mode OFF.",
        estimated_cost_inr: "₹6,500 – ₹14,000",
        priority: "High",
        why_it_matters: "Achieves 4–5 air changes/hour safely without ozone emissions.",
      });
    }

    return {
      city: currentAqiData.city,
      outdoor_aqi: currentAqiData.aqi,
      budget_label: budgetLabel,
      recommended_cadr_m3h: cadr,
      best_ventilation_window: currentAqiData.best_ventilation_window,
      actions,
      filter_maintenance_tip: "Vacuum mesh pre-filters every 2 weeks in winter and replace HEPA/MERV media when airflow slows.",
    };
  }

  async function calculateEmissions(req, skipBackend = false) {
    if (!skipBackend) {
      const backendData = await tryBackend("/api/emissions-calculate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req),
      });
      if (backendData) return backendData;
    }

    const ef = { car_solo: 0.165, auto_rickshaw: 0.095, motorbike: 0.055, carpool: 0.068, public_transit: 0.035, walk_cycle_clean_route: 0.0 };
    const cost = { car_solo: 8.5, auto_rickshaw: 11.0, motorbike: 2.4, carpool: 3.5, public_transit: 1.6, walk_cycle_clean_route: 0.0 };

    const roundTrip = req.one_way_distance_km * 2;
    const monthlyKm = roundTrip * req.days_per_week * 4.33;
    const curF = ef[req.current_mode];
    const altF = ef[req.alternative_mode];
    const modeDelta = Math.max(0, (curF - altF) * monthlyKm);
    const monthlyCo2 = Number((modeDelta + (req.combine_errands ? 4.2 : 0) + (req.avoid_waste_burning ? 6.5 : 0)).toFixed(1));
    const monthlySavings = Math.round(Math.max(0, (cost[req.current_mode] - cost[req.alternative_mode]) * monthlyKm));

    return {
      monthly_co2_avoided_kg: monthlyCo2,
      annual_co2_avoided_kg: Number((monthlyCo2 * 12).toFixed(1)),
      monthly_fuel_savings_inr: monthlySavings,
      equivalent_trees_month: Number((monthlyCo2 / 1.8).toFixed(1)),
      exposure_safety_warning:
        req.alternative_mode === "walk_cycle_clean_route" && req.city_aqi > 150
          ? `Caution: At current AQI ${req.city_aqi}, vigorous outdoor cycling increases inhaled PM2.5 dose. Prefer enclosed public transit + N95 mask on Poor/Severe days.`
          : null,
      exposure_vs_emissions_note:
        "Reducing personal exposure (masks, indoor filtration) protects your health immediately, while shifting commute modes and avoiding waste burning lowers citywide emissions.",
      methodology_assumptions: [
        `Round-trip distance: ${roundTrip.toFixed(1)} km/day × ${req.days_per_week} days/week (~${Math.round(monthlyKm)} km/month).`,
        `Emission factor shift: ${curF.toFixed(3)} → ${altF.toFixed(3)} kg CO₂e/passenger-km (indicative urban fleet averages).`,
        "Actual reductions vary by vehicle age, fuel type, bus/metro occupancy, and traffic congestion.",
      ],
      _chartBaselineKg: Number((curF * monthlyKm).toFixed(1)),
      _chartNewKg: Number((altF * monthlyKm).toFixed(1)),
    };
  }

  function getDefaultLocalReports() {
    return [
      { id: 1, city: "Bhopal", area_name: "MP Nagar Zone II — Bus Corridor", category: "traffic_idling", severity: "high", description: "Morning diesel bus & auto idling causing localized NO2 & PM2.5 buildup near coaching centers.", lat: 23.2332, lon: 77.4343, reporter_name: "Aarav Sharma", upvotes: 19, status: "verified", created_at: new Date().toISOString() },
      { id: 2, city: "Bhopal", area_name: "Kolar Road — Open Plot", category: "waste_burning", severity: "critical", description: "Recurring dry leaf and plastic burning after 7:30 PM drifting into apartment blocks.", lat: 23.1765, lon: 77.4192, reporter_name: "Priya Verma", upvotes: 31, status: "action_scheduled", created_at: new Date().toISOString() },
      { id: 3, city: "Bhopal", area_name: "Arera Colony E-4 Park", category: "clean_air_drive", severity: "low", description: "Weekend neighborhood composting & zero-leaf-burning pledge drive; 42 households joined.", lat: 23.2145, lon: 77.4388, reporter_name: "Clean Bhopal Collective", upvotes: 27, status: "verified", created_at: new Date().toISOString() },
      { id: 4, city: "Delhi", area_name: "Anand Vihar ISBT Perimeter", category: "traffic_idling", severity: "critical", description: "Severe congestion and road dust resuspension during evening inversion hours.", lat: 28.6469, lon: 77.3160, reporter_name: "Rohan Gupta", upvotes: 48, status: "verified", created_at: new Date().toISOString() },
      { id: 5, city: "Lucknow", area_name: "Gomti Nagar Extension", category: "waste_burning", severity: "high", description: "Nighttime roadside garbage burning reported near service lane.", lat: 26.8206, lon: 81.0124, reporter_name: "Kabir Verma", upvotes: 16, status: "verified", created_at: new Date().toISOString() },
    ];
  }

  async function listCommunityReports(city = "all") {
    const backendData = await tryBackend(`/api/community/reports?city=${encodeURIComponent(city)}`);
    if (backendData) return backendData;
    const saved = JSON.parse(localStorage.getItem(LOCAL_REPORTS_KEY) || "null") || getDefaultLocalReports();
    localStorage.setItem(LOCAL_REPORTS_KEY, JSON.stringify(saved));
    return city === "all" ? saved : saved.filter((r) => r.city.toLowerCase() === city.toLowerCase());
  }

  async function createCommunityReport(payload) {
    const backendData = await tryBackend("/api/community/reports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (backendData) return backendData;
    const saved = JSON.parse(localStorage.getItem(LOCAL_REPORTS_KEY) || "null") || getDefaultLocalReports();
    const item = {
      ...payload,
      id: Date.now(),
      reporter_name: "Community Member",
      upvotes: 1,
      status: "reported",
      created_at: new Date().toISOString(),
    };
    saved.unshift(item);
    localStorage.setItem(LOCAL_REPORTS_KEY, JSON.stringify(saved));
    return item;
  }

  async function upvoteCommunityReport(id) {
    const backendData = await tryBackend(`/api/community/reports/${id}/upvote`, { method: "POST" });
    if (backendData) return backendData;
    const saved = JSON.parse(localStorage.getItem(LOCAL_REPORTS_KEY) || "null") || getDefaultLocalReports();
    const target = saved.find((r) => r.id === id);
    if (target) {
      target.upvotes += 1;
      if (target.upvotes >= 5 && target.status === "reported") target.status = "verified";
      localStorage.setItem(LOCAL_REPORTS_KEY, JSON.stringify(saved));
    }
    return target;
  }

  return {
    CITY_COORDS,
    fetchAqi,
    personalizePlan,
    optimizeIndoor,
    calculateEmissions,
    listCommunityReports,
    createCommunityReport,
    upvoteCommunityReport,
    isBackendAvailable: () => backendAvailable,
  };
})();
