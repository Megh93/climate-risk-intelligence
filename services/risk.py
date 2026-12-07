def _clean(values):
    return [v for v in (values or []) if v is not None]


def _scale(value, low, high):
    if value is None:
        return 0
    score = (value - low) / (high - low) * 100
    return round(max(0, min(100, score)))


def _level(score):
    if score < 25:
        return "Low"
    if score < 50:
        return "Moderate"
    if score < 75:
        return "High"
    return "Extreme"


def compute_risk(forecast, air):
    daily = forecast.get("daily", {})
    current = forecast.get("current", {})

    tmax = _clean(daily.get("temperature_2m_max"))
    rain = _clean(daily.get("precipitation_sum"))
    gusts = _clean(daily.get("wind_gusts_10m_max"))

    peak_temp = max(tmax + [current.get("apparent_temperature") or 0], default=0)
    heat = _scale(peak_temp, 30, 45)

    max_rain = max(rain, default=0)
    total_rain = sum(rain)
    flood = round(0.6 * _scale(max_rain, 0, 100) + 0.4 * _scale(total_rain, 0, 250))

    storm = _scale(max(gusts, default=0), 30, 120)

    aqi = None
    pm25 = None
    if air and air.get("current"):
        aqi = air["current"].get("us_aqi")
        pm25 = air["current"].get("pm2_5")
    pollution = _scale(aqi, 0, 300)

    scores = {"heat": heat, "flood": flood, "storm": storm, "pollution": pollution}
    values = list(scores.values())
    overall = round(0.5 * max(values) + 0.5 * (sum(values) / len(values)))

    return {
        "overall": overall,
        "level": _level(overall),
        "scores": scores,
        "levels": {k: _level(v) for k, v in scores.items()},
        "details": {
            "peak_temp_c": round(peak_temp, 1),
            "max_daily_rain_mm": round(max_rain, 1),
            "total_rain_7d_mm": round(total_rain, 1),
            "max_gust_kmh": round(max(gusts, default=0), 1),
            "aqi": aqi,
            "pm2_5": pm25,
        },
        "current": {
            "temperature": current.get("temperature_2m"),
            "feels_like": current.get("apparent_temperature"),
            "humidity": current.get("relative_humidity_2m"),
            "wind_speed": current.get("wind_speed_10m"),
            "precipitation": current.get("precipitation"),
        },
        "daily": {
            "dates": daily.get("time", []),
            "temp_max": daily.get("temperature_2m_max", []),
            "temp_min": daily.get("temperature_2m_min", []),
            "rain": daily.get("precipitation_sum", []),
        },
    }