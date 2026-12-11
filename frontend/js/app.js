/**
 * SmogShield AI Main Application Controller.
 */
(() => {
  const state = {
    city: "Bhopal",
    aqiData: null,
    indoorBudget: "zero",
    lastPlan: null,
  };

  const PRESETS = {
    bhopal_student: {
      city: "Bhopal",
      age_group: "college_student",
      commute_mode: "motorbike",
      daily_commute_km: 14,
      budget_tier: "zero",
      custom_query:
        "I'm a college student living in Bhopal. I travel by bike every day and have a limited budget. How can I reduce my exposure to winter smog?",
    },
    delhi_family: {
      city: "Delhi",
      age_group: "child",
      commute_mode: "car_solo",
      daily_commute_km: 18,
      budget_tier: "low_2k_5k",
      custom_query:
        "We are a family in Delhi with school-going kids and grandparents. How do we protect indoor air on a ₹2,000–₹5,000 budget and plan daily routines?",
    },
    lucknow_asthma: {
      city: "Lucknow",
      age_group: "respiratory_sensitive",
      commute_mode: "public_transit",
      daily_commute_km: 12,
      budget_tier: "standard_5k_plus",
      custom_query:
        "I have mild asthma and commute by bus/metro in Lucknow during winter smog. What precautions, mask type, and home filtration should I use?",
    },
  };

  function showToast(msg) {
    const container = document.getElementById("toastContainer");
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }

  function aqiColorClass(category) {
    const map = {
      Good: ["aqi-good", "#15803d"],
      Satisfactory: ["aqi-satisfactory", "#65a30d"],
      Moderate: ["aqi-moderate", "#d97706"],
      Poor: ["aqi-poor", "#ea580c"],
      "Very Poor": ["aqi-verypoor", "#dc2626"],
      Severe: ["aqi-severe", "#881337"],
    };
    return map[category] || ["aqi-poor", "#ea580c"];
  }

  function renderList(elId, items) {
    const ul = document.getElementById(elId);
    if (!ul) return;
    ul.innerHTML = "";
    items.forEach((text) => {
      const li = document.createElement("li");
      li.textContent = text;
      ul.appendChild(li);
    });
  }

  function renderOverview(data, runtimeMode) {
    state.aqiData = data;
    const badge = document.getElementById("runtimeModeBadge");
    if (runtimeMode === "fastapi") {
      badge.textContent = "Backend: FastAPI + RAG";
      badge.className = "pill pill-live";
    } else if (runtimeMode === "standalone_live") {
      badge.textContent = "Live Open-Meteo + Local RAG";
      badge.className = "pill pill-live";
    } else {
      badge.textContent = "Offline Calibrated Mode";
      badge.className = "pill";
    }

    const provTag = document.getElementById("provenanceTag");
    provTag.textContent =
      data.data_provenance === "calibrated_fallback" ? "Calibrated Demo Baseline" : "Live Atmospheric Model + CPCB NAQI";
    provTag.className = data.data_provenance === "calibrated_fallback" ? "badge badge-warn" : "badge badge-info";
    document.getElementById("provenanceText").textContent = `${data.source_label} — ${data.uncertainty_note}`;
    document.getElementById("updatedTimestamp").textContent = `Updated ${new Date(data.updated_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;

    document.getElementById("overviewCityHeading").textContent = `${data.city}, ${data.state}`;
    document.getElementById("aqiValueDisplay").textContent = data.aqi;
    document.getElementById("dominantPollutantDisplay").textContent = data.dominant_pollutant;
    document.getElementById("bestWindowDisplay").textContent = data.best_ventilation_window;
    document.getElementById("weatherSummaryDisplay").textContent = `${data.weather.condition} • ${data.weather.boundary_layer_risk}`;

    const [cls, strokeHex] = aqiColorClass(data.category);
    const catBadge = document.getElementById("aqiCategoryBadge");
    catBadge.textContent = data.category;
    catBadge.className = `aqi-badge ${cls}`;

    // Circular gauge progress (max 500 AQI -> circumference 414.7)
    const ring = document.getElementById("aqiRingProgress");
    const pct = Math.min(1, Math.max(0.05, data.aqi / 500));
    ring.style.strokeDashoffset = String(414.7 * (1 - pct));
    ring.style.stroke = strokeHex;

    const p = data.pollutants;
    const pollutantsMeta = [
      ["PM2.5", p.pm25, "µg/m³", "WHO 24h: 15"],
      ["PM10", p.pm10, "µg/m³", "WHO 24h: 45"],
      ["NO₂", p.no2, "µg/m³", "WHO 24h: 25"],
      ["O₃", p.o3, "µg/m³", "8h peak: 100"],
      ["CO", p.co, "µg/m³", "Traffic gas"],
      ["SO₂", p.so2, "µg/m³", "Industrial"],
    ];
    const grid = document.getElementById("pollutantGrid");
    grid.innerHTML = pollutantsMeta
      .map(
        ([name, val, unit, ref]) => `
      <div class="pollutant-tile">
        <div class="pollutant-name">${name}</div>
        <div class="pollutant-val">${val} <span style="font-size:0.7rem;font-weight:500;">${unit}</span></div>
        <div class="pollutant-sub">${ref}</div>
      </div>`
      )
      .join("");

    renderList("healthPrecautionsList", data.health_precautions);
    renderList("outdoorGuidanceList", data.outdoor_activity_guidance);

    document.getElementById("weatherChips").innerHTML = `
      <span class="wx-chip">🌡 ${data.weather.temperature_c}°C</span>
      <span class="wx-chip">💧 Humidity ${data.weather.humidity_pct}%</span>
      <span class="wx-chip">💨 Wind ${data.weather.wind_speed_kmh} km/h</span>
    `;

    window.SmogCharts.renderForecastChart(data.forecast_24h);
  }

  async function loadCity(cityName) {
    state.city = cityName;
    const { data, mode } = await window.SmogAPI.fetchAqi(cityName);
    renderOverview(data, mode);

    // Sync forms across modules
    const repCity = document.getElementById("repCity");
    if (repCity) repCity.value = data.city;
    const repLat = document.getElementById("repLat");
    const repLon = document.getElementById("repLon");
    if (repLat && repLon) {
      repLat.value = data.lat.toFixed(4);
      repLon.value = data.lon.toFixed(4);
    }

    await Promise.all([runPersonalize(), runIndoorOptimize(), runEmissionsCalc(), refreshCommunity(data.city)]);
  }

  async function runPersonalize() {
    if (!state.aqiData) return;
    const btn = document.getElementById("generatePlanBtn");
    btn.disabled = true;
    btn.textContent = "Synthesizing Clean-Air Plan...";
    try {
      const payload = {
        city: state.city,
        age_group: document.getElementById("profAgeGroup").value,
        schedule_type: "school_college",
        commute_mode: document.getElementById("profCommute").value,
        daily_commute_km: Number(document.getElementById("profDistance").value || 10),
        budget_tier: document.getElementById("profBudget").value,
        household_triggers: ["dry_sweeping"],
        custom_query: document.getElementById("profQuery").value,
      };
      const plan = await window.SmogAPI.personalizePlan(payload, state.aqiData);
      state.lastPlan = plan;

      const modeMap = {
        gemini_rag: "Gemini + Verified RAG",
        openai_rag: "OpenAI + Verified RAG",
        deterministic_rag: "Grounded WHO/CPCB/EPA RAG",
      };
      document.getElementById("planModeBadge").textContent = modeMap[plan.generation_mode] || "Grounded RAG";
      document.getElementById("planHeadline").textContent = plan.headline;
      document.getElementById("planUncertaintyNote").textContent = plan.uncertainty_disclosure;

      renderList("morningPlanList", plan.morning_plan);
      renderList("travelPlanList", plan.travel_plan);
      renderList("homePlanList", plan.home_plan);
      renderList("sustainabilityPlanList", plan.sustainability_plan);

      document.getElementById("habitTableBody").innerHTML = plan.habit_comparison_table
        .map(
          (row) => `
        <tr>
          <td class="habit-old">${row.traditional_habit}</td>
          <td class="habit-new">${row.smogshield_alternative}</td>
          <td>${row.ai_reasoning}</td>
        </tr>`
        )
        .join("");

      document.getElementById("planCo2Saved").textContent = `${plan.impact_summary.estimated_monthly_co2_saved_kg} kg`;
      document.getElementById("planFuelSaved").textContent = `₹${plan.impact_summary.estimated_monthly_fuel_saved_inr}`;
      document.getElementById("planExposureDistinction").textContent = plan.impact_summary.exposure_distinction_note;
      document.getElementById("planAssumptions").textContent = plan.impact_summary.calculation_assumptions;

      document.getElementById("ragCitationsList").innerHTML = plan.rag_citations
        .map(
          (c) => `
        <div class="citation-item">
          <div class="citation-head">
            <span>${c.source_title}</span>
            <span class="mono">${Math.round(c.relevance_score * 100)}% match</span>
          </div>
          <p class="citation-excerpt">${c.excerpt}</p>
        </div>`
        )
        .join("");
    } finally {
      btn.disabled = false;
      btn.textContent = "✨ Generate Personalized Clean-Air Plan";
    }
  }

  async function runIndoorOptimize() {
    if (!state.aqiData) return;
    const req = {
      city: state.city,
      budget_tier: state.indoorBudget,
      room_size_sqft: Number(document.getElementById("roomSizeSlider").value),
      has_incense_or_smoking: document.getElementById("chkIncense").checked,
      cooking_fuel: document.getElementById("cookingFuelSelect").value,
      has_kitchen_exhaust: document.getElementById("chkExhaust").checked,
      uses_dry_sweeping: document.getElementById("chkDrySweep").checked,
    };
    const res = await window.SmogAPI.optimizeIndoor(req, state.aqiData);
    document.getElementById("indoorBudgetReadout").textContent = res.budget_label.split("(")[0].trim();
    document.getElementById("indoorCadrReadout").textContent = `${res.recommended_cadr_m3h} m³/h`;
    document.getElementById("indoorWindowReadout").textContent = res.best_ventilation_window;

    document.getElementById("indoorActionsGrid").innerHTML = res.actions
      .map(
        (a) => `
      <div class="indoor-action-card">
        <div class="indoor-action-top">
          <strong>${a.title}</strong>
          <span class="cost-tag">${a.estimated_cost_inr}</span>
        </div>
        <p style="margin:0 0 6px;font-size:0.86rem;">${a.description}</p>
        <p style="margin:0;font-size:0.78rem;color:var(--text-secondary);"><strong>Why it matters:</strong> ${a.why_it_matters}</p>
      </div>`
      )
      .join("");

    document.getElementById("indoorFilterTip").textContent = `Filter Maintenance Tip: ${res.filter_maintenance_tip}`;
  }

  async function runEmissionsCalc() {
    if (!state.aqiData) return;
    const currentMode = document.getElementById("emCurrentMode").value;
    const altMode = document.getElementById("emAltMode").value;
    const dist = Number(document.getElementById("emDistanceSlider").value);
    const days = Number(document.getElementById("emDaysSlider").value);
    const combine = document.getElementById("chkErrands").checked;
    const noBurn = document.getElementById("chkNoWasteBurn").checked;

    const res = await window.SmogAPI.calculateEmissions({
      current_mode: currentMode,
      alternative_mode: altMode,
      one_way_distance_km: dist,
      days_per_week: days,
      combine_errands: combine,
      avoid_waste_burning: noBurn,
      city_aqi: state.aqiData.aqi,
    });

    document.getElementById("emMonthlyCo2").textContent = `${res.monthly_co2_avoided_kg} kg`;
    document.getElementById("emAnnualCo2").textContent = `${res.annual_co2_avoided_kg} kg`;
    document.getElementById("emFuelSavings").textContent = `₹${res.monthly_fuel_savings_inr}`;
    document.getElementById("emTreeEqBadge").textContent = `≈ ${res.equivalent_trees_month} urban trees/mo`;
    document.getElementById("emDistinctionNote").textContent = res.exposure_vs_emissions_note;
    renderList("emAssumptionsList", res.methodology_assumptions);

    const warnBox = document.getElementById("exposureSafetyAlert");
    if (res.exposure_safety_warning) {
      warnBox.textContent = res.exposure_safety_warning;
      warnBox.classList.remove("hidden");
    } else {
      warnBox.classList.add("hidden");
    }

    // Recompute baseline & new footprint for visual bar clarity
    const ef = { car_solo: 0.165, auto_rickshaw: 0.095, motorbike: 0.055, carpool: 0.068, public_transit: 0.035, walk_cycle_clean_route: 0.0 };
    const monthlyKm = dist * 2 * days * 4.33;
    const curKg = Number((ef[currentMode] * monthlyKm).toFixed(1));
    const newKg = Number((ef[altMode] * monthlyKm).toFixed(1));
    window.SmogCharts.renderEmissionsChart(curKg, newKg, res.monthly_co2_avoided_kg);
  }

  async function refreshCommunity(cityFilter = null) {
    const filter = cityFilter ?? document.getElementById("mapCityFilter").value;
    const reports = await window.SmogAPI.listCommunityReports(filter);
    document.getElementById("commTotalReports").textContent = String(reports.length);
    document.getElementById("commVerifiedCount").textContent = String(
      reports.filter((r) => r.status === "verified" || r.status === "action_scheduled").length
    );
    document.getElementById("commTotalUpvotes").textContent = String(
      reports.reduce((acc, r) => acc + (r.upvotes || 0), 0)
    );

    const feed = document.getElementById("communityFeedList");
    feed.innerHTML = reports
      .map(
        (r) => `
      <div class="report-card">
        <div>
          <div class="report-meta">
            <span class="badge ${r.category === "clean_air_drive" ? "badge-teal" : "badge-warn"}">${r.category.replace(/_/g, " ")}</span>
            <span class="mono-muted">${r.city} • ${r.severity}</span>
          </div>
          <h4 style="margin:8px 0 4px;">${r.area_name}</h4>
          <p style="margin:0;font-size:0.84rem;color:var(--text-secondary);">${r.description}</p>
        </div>
        <div class="report-footer">
          <span>Status: <strong>${r.status.replace(/_/g, " ")}</strong></span>
          <button class="btn btn-outline btn-sm upvote-btn" data-id="${r.id}" type="button">👍 Verify (${r.upvotes})</button>
        </div>
      </div>`
      )
      .join("");

    feed.querySelectorAll(".upvote-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await window.SmogAPI.upvoteCommunityReport(Number(btn.dataset.id));
        showToast("Verification recorded — thank you!");
        refreshCommunity(document.getElementById("mapCityFilter").value);
      });
    });

    const cLat = state.aqiData?.lat ?? null;
    const cLon = state.aqiData?.lon ?? null;
    window.SmogMap.renderReports(reports, filter === "all" ? null : cLat, filter === "all" ? null : cLon);
  }

  function setupEvents() {
    // Tab switching
    document.querySelectorAll(".nav-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        document.querySelectorAll(".nav-tab").forEach((t) => t.classList.remove("active"));
        document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
        tab.classList.add("active");
        document.getElementById(`tab-${tab.dataset.tab}`).classList.add("active");
        if (tab.dataset.tab === "community") {
          window.SmogMap.invalidate();
        }
      });
    });

    document.getElementById("jumpToStudioBtn").addEventListener("click", () => {
      document.querySelector('.nav-tab[data-tab="assistant"]').click();
    });

    // City switching
    document.getElementById("citySelect").addEventListener("change", (e) => {
      loadCity(e.target.value);
    });
    document.getElementById("customCityBtn").addEventListener("click", () => {
      const val = document.getElementById("customCityInput").value.trim();
      if (val) loadCity(val);
    });

    // Persona presets
    document.querySelectorAll(".preset-chip").forEach((chip) => {
      chip.addEventListener("click", async () => {
        document.querySelectorAll(".preset-chip").forEach((c) => c.classList.remove("active"));
        chip.classList.add("active");
        const p = PRESETS[chip.dataset.preset];
        if (!p) return;
        document.getElementById("profAgeGroup").value = p.age_group;
        document.getElementById("profCommute").value = p.commute_mode;
        document.getElementById("profDistance").value = p.daily_commute_km;
        document.getElementById("profBudget").value = p.budget_tier;
        document.getElementById("profQuery").value = p.custom_query;
        document.getElementById("citySelect").value = p.city;
        await loadCity(p.city);
      });
    });

    document.getElementById("personalizeForm").addEventListener("submit", (e) => {
      e.preventDefault();
      runPersonalize();
    });

    document.getElementById("copyPlanBtn").addEventListener("click", () => {
      if (!state.lastPlan) return;
      const p = state.lastPlan;
      const text = `${p.headline}\n\nMorning:\n- ${p.morning_plan.join("\n- ")}\n\nTravel:\n- ${p.travel_plan.join("\n- ")}\n\nHome:\n- ${p.home_plan.join("\n- ")}\n\nSustainability:\n- ${p.sustainability_plan.join("\n- ")}`;
      navigator.clipboard?.writeText(text);
      showToast("Clean-air plan copied to clipboard!");
    });

    // Indoor Optimizer
    document.querySelectorAll("#indoorBudgetGroup .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#indoorBudgetGroup .seg-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.indoorBudget = btn.dataset.budget;
        runIndoorOptimize();
      });
    });
    document.getElementById("roomSizeSlider").addEventListener("input", (e) => {
      document.getElementById("roomSizeLabel").textContent = `${e.target.value} sq ft`;
    });
    document.getElementById("indoorForm").addEventListener("submit", (e) => {
      e.preventDefault();
      runIndoorOptimize();
    });

    // Emissions Calculator
    document.getElementById("emDistanceSlider").addEventListener("input", (e) => {
      document.getElementById("emDistanceLabel").textContent = `${e.target.value} km`;
    });
    document.getElementById("emDaysSlider").addEventListener("input", (e) => {
      document.getElementById("emDaysLabel").textContent = `${e.target.value} days`;
    });
    document.getElementById("emissionsForm").addEventListener("submit", (e) => {
      e.preventDefault();
      runEmissionsCalc();
    });

    // Community Map & Report Form
    window.SmogMap.initMap((lat, lon) => {
      document.getElementById("repLat").value = lat;
      document.getElementById("repLon").value = lon;
      showToast(`Selected coordinates: ${lat}, ${lon}`);
    });
    document.getElementById("mapCityFilter").addEventListener("change", (e) => {
      refreshCommunity(e.target.value);
    });
    document.getElementById("communityReportForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const payload = {
        city: document.getElementById("repCity").value,
        area_name: document.getElementById("repArea").value,
        category: document.getElementById("repCategory").value,
        severity: document.getElementById("repSeverity").value,
        lat: Number(document.getElementById("repLat").value),
        lon: Number(document.getElementById("repLon").value),
        description: document.getElementById("repDesc").value,
      };
      await window.SmogAPI.createCommunityReport(payload);
      document.getElementById("repArea").value = "";
      document.getElementById("repDesc").value = "";
      showToast("Hotspot report published to community map!");
      refreshCommunity(document.getElementById("mapCityFilter").value);
    });

    // GenAI Settings Modal
    const modal = document.getElementById("settingsModal");
    document.getElementById("openSettingsBtn").addEventListener("click", () => {
      document.getElementById("geminiKeyInput").value = sessionStorage.getItem("smogshield_gemini_key") || "";
      document.getElementById("openaiKeyInput").value = sessionStorage.getItem("smogshield_openai_key") || "";
      modal.classList.remove("hidden");
    });
    document.getElementById("closeSettingsBtn").addEventListener("click", () => modal.classList.add("hidden"));
    document.getElementById("saveKeysBtn").addEventListener("click", () => {
      sessionStorage.setItem("smogshield_gemini_key", document.getElementById("geminiKeyInput").value.trim());
      sessionStorage.setItem("smogshield_openai_key", document.getElementById("openaiKeyInput").value.trim());
      modal.classList.add("hidden");
      showToast("API key settings saved for this browser session.");
      runPersonalize();
    });
    document.getElementById("clearKeysBtn").addEventListener("click", () => {
      sessionStorage.removeItem("smogshield_gemini_key");
      sessionStorage.removeItem("smogshield_openai_key");
      document.getElementById("geminiKeyInput").value = "";
      document.getElementById("openaiKeyInput").value = "";
      modal.classList.add("hidden");
      showToast("Session API keys cleared.");
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    setupEvents();
    loadCity("Bhopal");
  });
})();
