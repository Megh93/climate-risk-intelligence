const searchInput = document.getElementById("search");
const suggestions = document.getElementById("suggestions");
const statusBox = document.getElementById("status");
const resultBox = document.getElementById("result");
const saveBtn = document.getElementById("save-btn");
const savedList = document.getElementById("saved-list");

const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
const AIR_URL = "https://air-quality-api.open-meteo.com/v1/air-quality";

const COLORS = {
  Low: "#10b981",
  Moderate: "#f59e0b",
  High: "#f97316",
  Extreme: "#ef4444",
};

const RISKS = [
  { key: "heat", label: "Heatwave", icon: "🌡️", detail: (d) => `Peak ${d.peak_temp_c}°C` },
  { key: "flood", label: "Flood", icon: "🌊", detail: (d) => `Max ${d.max_daily_rain_mm} mm/day` },
  { key: "storm", label: "Storm", icon: "🌪️", detail: (d) => `Gusts ${d.max_gust_kmh} km/h` },
  { key: "pollution", label: "Air pollution", icon: "🏭", detail: (d) => `AQI ${d.aqi ?? "n/a"}` },
];

let tempChart = null;
let rainChart = null;
let debounceTimer = null;
let currentPlace = null;
let savedItems = [];

Chart.defaults.color = "#8fa0c4";
Chart.defaults.borderColor = "rgba(255,255,255,0.08)";

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text ?? "";
  return div.innerHTML;
}

function setStatus(message, isError = false) {
  statusBox.textContent = message;
  statusBox.className = "status" + (isError ? " status-error" : "");
}

function fmt(value, unit) {
  return value === null || value === undefined ? "-" : `${value}${unit}`;
}

async function fetchForecast(lat, lon) {
  const params = new URLSearchParams({
    latitude: lat,
    longitude: lon,
    current: "temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,wind_speed_10m,wind_gusts_10m,weather_code",
    daily: "temperature_2m_max,temperature_2m_min,precipitation_sum,wind_gusts_10m_max",
    forecast_days: "7",
    timezone: "auto",
  });
  const response = await fetch(`${FORECAST_URL}?${params}`);
  if (!response.ok) throw new Error("forecast failed");
  return response.json();
}

async function fetchAir(lat, lon) {
  try {
    const params = new URLSearchParams({
      latitude: lat,
      longitude: lon,
      current: "us_aqi,pm2_5,pm10",
      timezone: "auto",
    });
    const response = await fetch(`${AIR_URL}?${params}`);
    if (!response.ok) return null;
    return await response.json();
  } catch (error) {
    return null;
  }
}

searchInput.addEventListener("input", () => {
  clearTimeout(debounceTimer);
  const query = searchInput.value.trim();
  if (query.length < 2) {
    suggestions.innerHTML = "";
    return;
  }
  debounceTimer = setTimeout(() => searchCities(query), 350);
});

document.addEventListener("click", (event) => {
  if (!event.target.closest(".search-box")) {
    suggestions.innerHTML = "";
  }
});

async function searchCities(query) {
  try {
    const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
    const places = await response.json();
    renderSuggestions(Array.isArray(places) ? places : []);
  } catch (error) {
    suggestions.innerHTML = "";
  }
}

function renderSuggestions(places) {
  if (!places.length) {
    suggestions.innerHTML = '<li class="empty">No cities found</li>';
    return;
  }
  suggestions.innerHTML = places
    .map((p, i) => {
      const where = [p.region, p.country].filter(Boolean).join(", ");
      return `<li data-index="${i}"><strong>${escapeHtml(p.name)}</strong><span>${escapeHtml(where)}</span></li>`;
    })
    .join("");

  suggestions.querySelectorAll("li[data-index]").forEach((item) => {
    item.addEventListener("click", () => {
      const place = places[Number(item.dataset.index)];
      searchInput.value = place.name;
      suggestions.innerHTML = "";
      loadRisk(place);
    });
  });
}

async function loadRisk(place) {
  setStatus("Loading climate data...");
  resultBox.classList.add("hidden");
  try {
    const [forecast, air] = await Promise.all([
      fetchForecast(place.lat, place.lon),
      fetchAir(place.lat, place.lon),
    ]);
    const response = await fetch("/api/risk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: place.name,
        lat: place.lat,
        lon: place.lon,
        forecast,
        air,
      }),
    });
    const data = await response.json();
    if (!response.ok) {
      setStatus(data.error || "Something went wrong.", true);
      return;
    }
    currentPlace = place;
    updateSaveButton();
    const where = [place.name, place.region, place.country].filter(Boolean).join(", ");
    renderResult(data, where);
    setStatus("");
  } catch (error) {
    setStatus("Could not fetch climate data. Please try again.", true);
  }
}

function renderResult(data, title) {
  document.getElementById("place-title").textContent = title;

  const color = COLORS[data.level];
  const gauge = document.getElementById("gauge");
  gauge.style.background = `conic-gradient(${color} ${data.overall * 3.6}deg, rgba(255,255,255,0.08) 0deg)`;
  document.getElementById("gauge-score").textContent = data.overall;
  const levelEl = document.getElementById("overall-level");
  levelEl.textContent = data.level;
  levelEl.style.color = color;

  document.getElementById("c-temp").textContent = fmt(data.current.temperature, "°C");
  document.getElementById("c-feels").textContent = fmt(data.current.feels_like, "°C");
  document.getElementById("c-hum").textContent = fmt(data.current.humidity, "%");
  document.getElementById("c-wind").textContent = fmt(data.current.wind_speed, " km/h");
  document.getElementById("c-aqi").textContent = fmt(data.details.aqi, "");
  document.getElementById("c-pm").textContent = fmt(data.details.pm2_5, "");

  document.getElementById("risk-grid").innerHTML = RISKS.map((r) => {
    const score = data.scores[r.key];
    const level = data.levels[r.key];
    const c = COLORS[level];
    return `
      <div class="risk-card">
        <div class="risk-top"><span class="risk-icon">${r.icon}</span><span class="risk-badge" style="color:${c};border-color:${c}">${level}</span></div>
        <h4>${r.label}</h4>
        <div class="risk-score">${score}<small>/100</small></div>
        <div class="bar"><div class="bar-fill" style="width:${score}%;background:${c}"></div></div>
        <p class="muted">${r.detail(data.details)}</p>
      </div>`;
  }).join("");

  drawCharts(data.daily);
  resultBox.classList.remove("hidden");
}

function drawCharts(daily) {
  const labels = daily.dates.map((d) =>
    new Date(d).toLocaleDateString("en", { weekday: "short", day: "numeric" })
  );

  if (tempChart) tempChart.destroy();
  if (rainChart) rainChart.destroy();

  tempChart = new Chart(document.getElementById("tempChart"), {
    type: "line",
    data: {
      labels,
      datasets: [
        { label: "Max", data: daily.temp_max, borderColor: "#f97316", backgroundColor: "rgba(249,115,22,0.15)", fill: true, tension: 0.35 },
        { label: "Min", data: daily.temp_min, borderColor: "#22d3ee", backgroundColor: "rgba(34,211,238,0.12)", fill: true, tension: 0.35 },
      ],
    },
    options: { responsive: true, plugins: { legend: { position: "bottom" } } },
  });

  rainChart = new Chart(document.getElementById("rainChart"), {
    type: "bar",
    data: {
      labels,
      datasets: [{ label: "Rain (mm)", data: daily.rain, backgroundColor: "#3b82f6", borderRadius: 6 }],
    },
    options: { responsive: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } },
  });
}

function updateSaveButton() {
  if (!currentPlace) return;
  const already = savedItems.some(
    (s) => s.name === currentPlace.name &&
      Math.abs(s.lat - currentPlace.lat) < 0.01 &&
      Math.abs(s.lon - currentPlace.lon) < 0.01
  );
  saveBtn.textContent = already ? "★ Saved" : "☆ Save location";
  saveBtn.disabled = already;
}

async function loadSaved() {
  try {
    const response = await fetch("/api/locations");
    savedItems = response.ok ? await response.json() : [];
  } catch (error) {
    savedItems = [];
  }
  renderSaved();
  updateSaveButton();
}

function renderSaved() {
  if (!savedItems.length) {
    savedList.innerHTML = '<p class="muted">No saved locations yet. Search a city and click Save.</p>';
    return;
  }
  savedList.innerHTML = savedItems
    .map((s) => `
      <div class="chip" data-id="${s.id}">
        <button class="chip-name" data-id="${s.id}">${escapeHtml(s.name)}${s.country ? ", " + escapeHtml(s.country) : ""}</button>
        <button class="chip-del" data-id="${s.id}" title="Remove">×</button>
      </div>`)
    .join("");

  savedList.querySelectorAll(".chip-name").forEach((btn) => {
    btn.addEventListener("click", () => {
      const item = savedItems.find((s) => s.id === Number(btn.dataset.id));
      if (item) {
        searchInput.value = item.name;
        loadRisk({ name: item.name, country: item.country, lat: item.lat, lon: item.lon });
      }
    });
  });

  savedList.querySelectorAll(".chip-del").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await fetch(`/api/locations/${btn.dataset.id}`, { method: "DELETE" });
      loadSaved();
    });
  });
}

saveBtn.addEventListener("click", async () => {
  if (!currentPlace) return;
  const response = await fetch("/api/locations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: currentPlace.name,
      country: currentPlace.country || "",
      lat: currentPlace.lat,
      lon: currentPlace.lon,
    }),
  });
  if (response.ok || response.status === 409) {
    loadSaved();
  } else {
    setStatus("Could not save location.", true);
  }
});

loadSaved();
loadRisk({ name: "Dhaka", region: "Dhaka Division", country: "Bangladesh", lat: 23.7104, lon: 90.40744 });