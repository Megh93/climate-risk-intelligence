const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
const AIR_URL = "https://air-quality-api.open-meteo.com/v1/air-quality";

const COLORS = {
  Low: "#10b981",
  Moderate: "#f59e0b",
  High: "#f97316",
  Extreme: "#ef4444",
};

const ROWS = [
  { key: "heat", label: "Heatwave", icon: "🌡️" },
  { key: "flood", label: "Flood", icon: "🌊" },
  { key: "storm", label: "Storm", icon: "🌪️" },
  { key: "pollution", label: "Air pollution", icon: "🏭" },
];

const picked = { a: null, b: null };
const data = { a: null, b: null };
const timers = {};
const statusBox = document.getElementById("cmp-status");
const resultBox = document.getElementById("cmp-result");

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text ?? "";
  return div.innerHTML;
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

function setupSearch(side) {
  const input = document.getElementById(`search-${side}`);
  const list = document.getElementById(`sug-${side}`);

  input.addEventListener("input", () => {
    clearTimeout(timers[side]);
    const q = input.value.trim();
    if (q.length < 2) {
      list.innerHTML = "";
      return;
    }
    timers[side] = setTimeout(async () => {
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
        const places = await response.json();
        renderList(side, input, list, Array.isArray(places) ? places : []);
      } catch (error) {
        list.innerHTML = "";
      }
    }, 350);
  });

  document.addEventListener("click", (event) => {
    if (!event.target.closest(".search-box")) list.innerHTML = "";
  });
}

function renderList(side, input, list, places) {
  if (!places.length) {
    list.innerHTML = '<li class="empty">No cities found</li>';
    return;
  }
  list.innerHTML = places
    .map((p, i) => {
      const where = [p.region, p.country].filter(Boolean).join(", ");
      return `<li data-index="${i}"><strong>${escapeHtml(p.name)}</strong><span>${escapeHtml(where)}</span></li>`;
    })
    .join("");

  list.querySelectorAll("li[data-index]").forEach((item) => {
    item.addEventListener("click", () => {
      const place = places[Number(item.dataset.index)];
      input.value = place.name;
      list.innerHTML = "";
      picked[side] = place;
      data[side] = null;
      loadSide(side);
    });
  });
}

async function loadSide(side) {
  const place = picked[side];
  statusBox.textContent = "Loading climate data...";
  statusBox.className = "status";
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
    const json = await response.json();
    if (!response.ok) {
      statusBox.textContent = json.error || "Something went wrong.";
      statusBox.className = "status status-error";
      return;
    }
    data[side] = json;
    statusBox.textContent = "";
    render();
  } catch (error) {
    statusBox.textContent = "Could not fetch climate data. Please try again.";
    statusBox.className = "status status-error";
  }
}

function title(side) {
  const p = picked[side];
  return [p.name, p.country].filter(Boolean).join(", ");
}

function cell(json, key) {
  const score = json.scores[key];
  const c = COLORS[json.levels[key]];
  return `
    <div class="cmp-cell">
      <div class="cmp-score" style="color:${c}">${score}<small>/100</small></div>
      <div class="bar"><div class="bar-fill" style="width:${score}%;background:${c}"></div></div>
      <span class="risk-badge" style="color:${c};border-color:${c}">${json.levels[key]}</span>
    </div>`;
}

function render() {
  if (!data.a || !data.b) {
    resultBox.classList.add("hidden");
    return;
  }
  const a = data.a;
  const b = data.b;
  let verdict;
  if (a.overall === b.overall) {
    verdict = "Both locations have the same overall risk.";
  } else {
    const safer = a.overall < b.overall ? "a" : "b";
    verdict = `${escapeHtml(title(safer))} has the lower overall climate risk.`;
  }

  const rows = ROWS.map((r) => `
    <div class="cmp-row">
      <div class="cmp-label">${r.icon} ${r.label}</div>
      ${cell(a, r.key)}
      ${cell(b, r.key)}
    </div>`).join("");

  resultBox.innerHTML = `
    <div class="panel verdict">${verdict}</div>
    <div class="panel cmp-table">
      <div class="cmp-row cmp-head">
        <div></div>
        <div><strong>${escapeHtml(title("a"))}</strong></div>
        <div><strong>${escapeHtml(title("b"))}</strong></div>
      </div>
      <div class="cmp-row">
        <div class="cmp-label">⚠️ Overall</div>
        ${cell({ scores: { o: a.overall }, levels: { o: a.level } }, "o")}
        ${cell({ scores: { o: b.overall }, levels: { o: b.level } }, "o")}
      </div>
      ${rows}
      <div class="cmp-row">
        <div class="cmp-label">🌡️ Now</div>
        <div>${a.current.temperature ?? "-"}°C, humidity ${a.current.humidity ?? "-"}%</div>
        <div>${b.current.temperature ?? "-"}°C, humidity ${b.current.humidity ?? "-"}%</div>
      </div>
      <div class="cmp-row">
        <div class="cmp-label">🏭 AQI</div>
        <div>${a.details.aqi ?? "n/a"}</div>
        <div>${b.details.aqi ?? "n/a"}</div>
      </div>
    </div>`;
  resultBox.classList.remove("hidden");
}

setupSearch("a");
setupSearch("b");