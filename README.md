# 🌍 Climate Risk Intelligence

> It's a full-stack climate risk web app that turns live weather and air-quality data into heatwave, flood, storm and pollution risk scores for any city.

![Python](https://img.shields.io/badge/Python-3.x-3776AB?logo=python&logoColor=white)
![Flask](https://img.shields.io/badge/Flask-3.x-000000?logo=flask&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-003B57?logo=sqlite&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=black)
![Chart.js](https://img.shields.io/badge/Chart.js-FF6384?logo=chartdotjs&logoColor=white)

**Live demo:** [https://climate-risk-intelligence.onrender.com](https://climate-risk-intelligence.onrender.com)

> Hosted on Render's free plan, so the first load may take 30 to 60 seconds while the server wakes up.

## Screenshots

| Dashboard | Compare |
|---|---|
| ![Dashboard](screenshots/dashboard.png) | ![Compare](screenshots/compare.png) |

## Why this project?

Ordinary weather apps tell you "it's 30°C today". Climate Risk Intelligence answers a more useful question: **how risky is this place right now?** It combines temperature, rainfall, wind and air quality into clear 0 to 100 risk scores, so people can quickly judge a city when choosing where to live, travel or work, or when they have health concerns such as asthma.

## Full-Stack Architecture

This project covers every layer of a web application, from the browser to the database and an external data source.

| Layer | What it does | Technology | Files |
|---|---|---|---|
| **Frontend** | Pages, responsive dark UI, interactive charts, live city search, client-side data fetching | HTML, CSS, JavaScript, Chart.js | `templates/`, `static/` |
| **Backend** | Routing, authentication, REST API, risk engine | Python, Flask, Flask-Login | `app.py`, `services/` |
| **Database** | Users and saved locations | SQLite, SQLAlchemy | `models.py` |
| **External API** | Live weather, forecast and air quality | Open-Meteo | `services/weather.py`, `static/js/` |
| **Hosting** | Production deployment with auto-deploy from GitHub | Render, Gunicorn | `requirements.txt` |

### How a request flows

1. The user searches a city (JavaScript calls `/api/search`, Flask proxies the Open-Meteo geocoding API).
2. The user picks a place. The browser fetches live forecast and air-quality data directly from Open-Meteo.
3. The browser sends that data to `POST /api/risk`.
4. The Flask risk engine computes the hazard scores and overall level.
5. The browser renders risk cards, a gauge and charts from the JSON response.

> Weather data is fetched client-side because Open-Meteo rate-limits shared server IPs on free hosting (HTTP 429). Scoring stays on the backend.

## Features

- **Secure authentication:** sign-up and login with hashed passwords and session management
- **Input validation:** email format checked in the browser and again on the server
- **Risk score engine:** separate scores for heatwave, flood, storm and air pollution, plus an overall level (Low, Moderate, High, Extreme)
- **Live conditions:** temperature, feels-like, humidity, wind, AQI and PM2.5
- **7-day trends:** interactive temperature and rainfall charts
- **City comparison:** put two locations side by side and see which has the lower risk
- **Saved locations:** save favourite cities to your account and reopen them in one click
- **Live search:** city autocomplete via the Open-Meteo geocoding API
- **Responsive design:** works on desktop and mobile

## How the risk score works

Each hazard is scaled to 0 to 100 from simple thresholds:

| Hazard | Input | Range (0 → 100) |
|---|---|---|
| Heatwave | Peak temperature (7 days) | 30°C → 45°C |
| Flood | Heaviest day (60%) and 7-day total (40%) of rainfall | 0 → 100 mm/day, 0 → 250 mm/week |
| Storm | Maximum wind gust | 30 → 120 km/h |
| Air pollution | US AQI | 0 → 300 |

The overall score weights the worst hazard at 50% and the average of all four at 50%, so one severe risk is never hidden by three mild ones.

> **Note:** this is an educational project built on a simplified model and a 7-day forecast. It is not a replacement for official disaster warnings.

## Getting Started

```bash
git clone https://github.com/Megh93/climate-risk-intelligence.git
cd climate-risk-intelligence
python -m venv venv
venv\Scripts\activate        # macOS/Linux: source venv/bin/activate
pip install -r requirements.txt
python app.py
```

Open `http://127.0.0.1:5000` in your browser.

For production, set a strong secret key as an environment variable:

```bash
SECRET_KEY=your-long-random-string
```

## Deployment

Deployed on [Render](https://render.com) as a Web Service.

- **Build command:** `pip install -r requirements.txt`
- **Start command:** `gunicorn app:app`
- **Environment variable:** `SECRET_KEY`

Every push to `main` triggers an automatic redeploy.

## Project Structure

```
climate-risk-intelligence/
├── app.py              # Flask app, routes, auth, API
├── models.py           # User and SavedLocation models
├── services/
│   ├── weather.py      # Open-Meteo geocoding client
│   └── risk.py         # Risk score engine
├── templates/          # HTML pages (Jinja2)
├── static/
│   ├── css/style.css
│   └── js/             # Dashboard and compare logic
└── screenshots/
```

## Future Improvements

- Email verification for new accounts
- PostgreSQL for persistent production storage (the free-tier SQLite file can reset on redeploy)
- Historical climate data and long-term trends
- Interactive map view
- Downloadable risk reports

## Data Source

Weather, forecast and air-quality data by [Open-Meteo](https://open-meteo.com/).

## Author

**Maria Ahmmad** · [GitHub](https://github.com/Megh93)