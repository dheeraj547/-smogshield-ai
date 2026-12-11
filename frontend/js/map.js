/**
 * Leaflet + OpenStreetMap Community Hotspot Map Controller.
 */
window.SmogMap = (() => {
  let mapInstance = null;
  let markersLayer = null;

  const CATEGORY_COLORS = {
    waste_burning: "#dc2626",
    construction_dust: "#d97706",
    traffic_idling: "#ea580c",
    industrial_smoke: "#7c3aed",
    clean_air_drive: "#15803d",
  };

  function initMap(onCoordinatePick) {
    const el = document.getElementById("communityMap");
    if (!el || typeof L === "undefined" || mapInstance) return;

    mapInstance = L.map("communityMap").setView([23.2599, 77.4126], 11);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 18,
    }).addTo(mapInstance);

    markersLayer = L.layerGroup().addTo(mapInstance);

    mapInstance.on("click", (e) => {
      if (typeof onCoordinatePick === "function") {
        onCoordinatePick(Number(e.latlng.lat.toFixed(4)), Number(e.latlng.lng.toFixed(4)));
      }
    });
  }

  function renderReports(reports, centerLat = null, centerLon = null) {
    if (!mapInstance || !markersLayer) return;
    markersLayer.clearLayers();

    if (centerLat !== null && centerLon !== null) {
      mapInstance.setView([centerLat, centerLon], 11);
    }

    reports.forEach((r) => {
      const color = CATEGORY_COLORS[r.category] || "#0f5e4e";
      const marker = L.circleMarker([r.lat, r.lon], {
        radius: 9,
        fillColor: color,
        color: "#ffffff",
        weight: 2,
        opacity: 1,
        fillOpacity: 0.9,
      });

      marker.bindPopup(`
        <div style="min-width:190px;font-family:inherit;">
          <strong>${r.area_name}</strong><br/>
          <span style="font-size:11px;color:#4a5d56;text-transform:uppercase;">${r.category.replace(/_/g, " ")} • ${r.severity}</span>
          <p style="margin:6px 0;font-size:12px;">${r.description}</p>
          <span style="font-size:11px;font-weight:700;color:#0f5e4e;">👍 ${r.upvotes} verifications (${r.status})</span>
        </div>
      `);
      marker.addTo(markersLayer);
    });

    setTimeout(() => mapInstance.invalidateSize(), 120);
  }

  function invalidate() {
    if (mapInstance) setTimeout(() => mapInstance.invalidateSize(), 120);
  }

  return {
    initMap,
    renderReports,
    invalidate,
  };
})();
