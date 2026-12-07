import time
import logging
import requests

logger = logging.getLogger(__name__)

GEO_URL = "https://geocoding-api.open-meteo.com/v1/search"
FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
AIR_URL = "https://air-quality-api.open-meteo.com/v1/air-quality"

HEADERS = {"User-Agent": "ClimateRiskIntelligence/1.0 (portfolio project)"}

_cache = {}
CACHE_TTL = 600


def _get(url, params):
    key = (url, tuple(sorted(params.items())))
    now = time.time()
    if key in _cache and now - _cache[key][0] < CACHE_TTL:
        return _cache[key][1]

    last_error = None
    for attempt in range(3):
        try:
            response = requests.get(url, params=params, headers=HEADERS, timeout=20)
            response.raise_for_status()
            data = response.json()
            _cache[key] = (now, data)
            return data
        except requests.RequestException as error:
            last_error = error
            logger.error("Open-Meteo request failed (attempt %s) url=%s error=%r", attempt + 1, url, error)
            time.sleep(1.5 * (attempt + 1))
    raise last_error


def search_city(query, count=5):
    data = _get(GEO_URL, {
        "name": query, "count": count, "language": "en", "format": "json"
    })
    return [
        {
            "name": r.get("name"),
            "country": r.get("country", ""),
            "region": r.get("admin1", ""),
            "lat": r.get("latitude"),
            "lon": r.get("longitude"),
        }
        for r in data.get("results", [])
    ]


def get_forecast(lat, lon):
    return _get(FORECAST_URL, {
        "latitude": lat,
        "longitude": lon,
        "current": "temperature_2m,relative_humidity_2m,apparent_temperature,"
                   "precipitation,wind_speed_10m,wind_gusts_10m,weather_code",
        "daily": "temperature_2m_max,temperature_2m_min,precipitation_sum,"
                 "wind_gusts_10m_max",
        "forecast_days": 7,
        "timezone": "auto",
    })


def get_air_quality(lat, lon):
    try:
        return _get(AIR_URL, {
            "latitude": lat,
            "longitude": lon,
            "current": "us_aqi,pm2_5,pm10",
            "timezone": "auto",
        })
    except requests.RequestException:
        return None