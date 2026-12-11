/**
 * Chart.js visualizers for 24-hour AQI forecast and Sustainable Impact emissions savings.
 */
window.SmogCharts = (() => {
  let forecastChart = null;
  let emissionsChart = null;

  function renderForecastChart(forecastList) {
    const canvas = document.getElementById("aqiForecastChart");
    if (!canvas || typeof Chart === "undefined") return;

    const labels = forecastList.map((p) => p.hour_label);
    const values = forecastList.map((p) => p.aqi);
    const pointColors = forecastList.map((p) => (p.ventilation_safe ? "#10b981" : "#ea580c"));

    if (forecastChart) forecastChart.destroy();

    forecastChart = new Chart(canvas.getContext("2d"), {
      type: "line",
      data: {
        labels,
        datasets: [
          {
            label: "Forecasted CPCB AQI",
            data: values,
            borderColor: "#0f5e4e",
            backgroundColor: "rgba(13, 148, 136, 0.12)",
            borderWidth: 2.5,
            tension: 0.35,
            fill: true,
            pointBackgroundColor: pointColors,
            pointBorderColor: "#fff",
            pointRadius: 4,
            pointHoverRadius: 6,
          },
          {
            label: "Safer Outdoor / Ventilation Threshold (150)",
            data: labels.map(() => 150),
            borderColor: "#10b981",
            borderDash: [6, 5],
            borderWidth: 1.5,
            pointRadius: 0,
            fill: false,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: true, position: "bottom" },
          tooltip: {
            callbacks: {
              afterLabel(ctx) {
                if (ctx.datasetIndex !== 0) return "";
                const pt = forecastList[ctx.dataIndex];
                return pt?.ventilation_safe ? "Safer window for brief ventilation" : "High pollution — limit outdoor exertion";
              },
            },
          },
        },
        scales: {
          y: {
            beginAtZero: true,
            suggestedMax: 360,
            grid: { color: "rgba(16, 32, 27, 0.06)" },
            title: { display: true, text: "CPCB NAQI" },
          },
          x: {
            grid: { display: false },
          },
        },
      },
    });
  }

  function renderEmissionsChart(currentKg, newKg, avoidedKg) {
    const canvas = document.getElementById("emissionsImpactChart");
    if (!canvas || typeof Chart === "undefined") return;

    if (emissionsChart) emissionsChart.destroy();

    emissionsChart = new Chart(canvas.getContext("2d"), {
      type: "bar",
      data: {
        labels: ["Current Habit Footprint", "SmogShield Cleaner Choice", "Total Monthly CO₂e Avoided"],
        datasets: [
          {
            label: "kg CO₂e / Month",
            data: [currentKg, newKg, avoidedKg],
            backgroundColor: ["#ea580c", "#0d9488", "#15803d"],
            borderRadius: 8,
            barThickness: 44,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
        },
        scales: {
          y: {
            beginAtZero: true,
            grid: { color: "rgba(16, 32, 27, 0.06)" },
            title: { display: true, text: "kg CO₂e per Month" },
          },
          x: {
            grid: { display: false },
          },
        },
      },
    });
  }

  return {
    renderForecastChart,
    renderEmissionsChart,
  };
})();
