import json
import random
import sqlite3
import time
from datetime import datetime
from typing import Any, Dict, Tuple
from urllib.parse import urlencode

import requests
from flask import Flask, Response, jsonify, render_template, request

from config import AMAP_API_KEY, CACHE_TTL_SECONDS

DB_PATH = "weather.db"

app = Flask(__name__)

_cache: Dict[str, Tuple[float, Dict[str, Any]]] = {}
_history: list[Dict[str, Any]] = []
_random_cities = ["北京", "上海", "广州", "深圳", "杭州","成都", "重庆", "武汉", "西安", "南京", "天津", "苏州", "长沙", "郑州", "青岛", "大连", "厦门", "福州", "沈阳", "哈尔滨", "济南", "合肥", "昆明", "南宁", "贵阳", "兰州", "乌鲁木齐", "拉萨", "海口", "呼和浩特", "银川", "石家庄", "太原", "长春","南昌","台北","香港","澳门"]


def _get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def _init_db():
    conn = _get_db()
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS weather_records (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            city TEXT NOT NULL,
            fetched_at INTEGER NOT NULL,
            fetched_date TEXT NOT NULL,
            payload TEXT NOT NULL
        )
        """
    )
    conn.commit()
    conn.close()


def _build_cache_key(city: str) -> str:
    return city.strip().lower()


def _geocode_city(city: str) -> Dict[str, float]:
    """使用高德地理编码获取经纬度。"""
    if not AMAP_API_KEY:
        raise RuntimeError("缺少 AMAP_API_KEY 环境变量")

    geo_url = "https://restapi.amap.com/v3/geocode/geo"
    resp = requests.get(
        geo_url,
        params={"key": AMAP_API_KEY, "address": city},
        timeout=8,
    )
    resp.raise_for_status()
    data = resp.json()
    if data.get("status") != "1" or not data.get("geocodes"):
        raise RuntimeError("无法定位该城市，请检查名称是否正确")
    location = data["geocodes"][0].get("location")
    if not location:
        raise RuntimeError("未获取到城市坐标")
    lng_str, lat_str = location.split(",")
    return {"lng": float(lng_str), "lat": float(lat_str)}


def _fetch_weather(city: str) -> Dict[str, Any]:
    if not AMAP_API_KEY:
        raise RuntimeError("缺少 AMAP_API_KEY 环境变量")

    city = city.strip()
    if not city:
        raise RuntimeError("city 参数必填")

    cache_key = _build_cache_key(city)
    now = time.time()

    cached = _cache.get(cache_key)
    if cached and now - cached[0] < CACHE_TTL_SECONDS:
        data = cached[1].copy()
        data["cached"] = True
        return data

    location = _geocode_city(city)

    base_url = "https://restapi.amap.com/v3/weather/weatherInfo"
    common_params = {"key": AMAP_API_KEY, "city": city, "output": "JSON"}

    # Live weather
    live_resp = requests.get(
        base_url,
        params={**common_params, "extensions": "base"},
        timeout=8,
    )
    live_resp.raise_for_status()
    live_data = live_resp.json()
    if live_data.get("status") != "1":
        info = live_data.get("info", "unknown error")
        raise RuntimeError(f"实时天气查询失败: {info}")

    # Forecast
    forecast_resp = requests.get(
        base_url,
        params={**common_params, "extensions": "all"},
        timeout=8,
    )
    forecast_resp.raise_for_status()
    forecast_data = forecast_resp.json()
    if forecast_data.get("status") != "1":
        info = forecast_data.get("info", "unknown error")
        raise RuntimeError(f"预报查询失败: {info}")

    live_weathers = live_data.get("lives") or []
    live = live_weathers[0] if live_weathers else {}

    forecasts = forecast_data.get("forecasts") or []
    forecast = forecasts[0] if forecasts else {}
    cast_list = forecast.get("casts") or []

    combined = {
        "cached": False,
        "city": forecast.get("city") or live.get("city") or city,
        "reportTime": live.get("reporttime") or forecast.get("reporttime"),
        "location": location,
        "live": {
            "temperature": live.get("temperature"),
            "humidity": live.get("humidity"),
            "weather": live.get("weather"),
            "windDirection": live.get("winddirection"),
            "windPower": live.get("windpower"),
        },
        "forecast": [
            {
                "date": item.get("date"),
                "week": item.get("week"),
                "dayTemp": item.get("daytemp"),
                "nightTemp": item.get("nighttemp"),
                "dayWeather": item.get("dayweather"),
                "nightWeather": item.get("nightweather"),
                "dayWind": item.get("daywind"),
                "nightWind": item.get("nightwind"),
            }
            for item in cast_list
        ],
    }

    _cache[cache_key] = (now, combined)
    return combined


def _store_history(city: str, data: Dict[str, Any]) -> None:
    """保持最近 5 个城市的数据，后进先出去重。"""
    city_key = city.strip().lower()
    filtered = [item for item in _history if item.get("city_key") != city_key]
    filtered.insert(0, {"city_key": city_key, "data": data})
    del filtered[5:]
    _history.clear()
    _history.extend(filtered)

    # 持久化
    fetched_at = int(time.time())
    fetched_date = datetime.utcfromtimestamp(fetched_at).strftime("%Y-%m-%d")
    conn = _get_db()
    conn.execute(
        "INSERT INTO weather_records (city, fetched_at, fetched_date, payload) VALUES (?, ?, ?, ?)",
        (city, fetched_at, fetched_date, json.dumps(data, ensure_ascii=False)),
    )
    conn.commit()
    conn.close()


@app.route("/")
def index() -> str:
    return render_template("index.html")


@app.route("/history")
def history_page() -> str:
    return render_template("history.html")


@app.route("/api/weather")
def api_weather():
    city = (request.args.get("city") or "").strip()
    if not city:
        return jsonify({"error": "city 参数必填"}), 400

    try:
        data = _fetch_weather(city=city)
        _store_history(city, data)
        resp = data.copy()
        resp["historySize"] = len(_history)
        return jsonify(resp)
    except requests.RequestException as exc:
        return jsonify({"error": f"请求高德 API 失败: {exc}"}), 502
    except Exception as exc:  # pylint: disable=broad-except
        return jsonify({"error": str(exc)}), 400


@app.route("/healthz")
def health():
    return jsonify({"status": "ok"})


@app.route("/api/history")
def api_history():
    return jsonify(
        {
            "count": len(_history),
            "items": [item["data"] for item in _history],
        }
    )


@app.route("/api/history/query")
def history_query():
    city = (request.args.get("city") or "").strip()
    date_str = (request.args.get("date") or "").strip()  # YYYY-MM-DD
    if not city or not date_str:
        return jsonify({"error": "city 和 date(YYYY-MM-DD) 必填"}), 400

    conn = _get_db()
    rows = conn.execute(
        "SELECT city, fetched_at, payload FROM weather_records WHERE city = ? AND fetched_date = ? ORDER BY fetched_at DESC",
        (city, date_str),
    ).fetchall()
    conn.close()

    results = []
    for row in rows:
        try:
            payload = json.loads(row["payload"])
        except Exception:
            payload = {"raw": row["payload"]}
        payload["fetched_at"] = row["fetched_at"]
        results.append(payload)

    return jsonify({"count": len(results), "items": results})


@app.route("/api/random-weather")
def random_weather():
    if _history:
        candidate_city = random.choice(_history)["data"].get("city")
    else:
        candidate_city = random.choice(_random_cities)

    try:
        data = _fetch_weather(city=candidate_city)
        _store_history(candidate_city, data)
        data["historySize"] = len(_history)
        return jsonify(data)
    except Exception as exc:  # pylint: disable=broad-except
        return jsonify({"error": str(exc)}), 500


@app.route("/api/static-map")
def static_map_image():
    if not AMAP_API_KEY:
        return jsonify({"error": "缺少 AMAP_API_KEY 环境变量"}), 500

    lat = request.args.get("lat")
    lng = request.args.get("lng")
    zoom = request.args.get("zoom")
    size = request.args.get("size", "750*300")
    scale = request.args.get("scale", "2")
    traffic = request.args.get("traffic", "0")
    markers = request.args.get("markers")

    if lat is None or lng is None:
        return jsonify({"error": "lat 和 lng 必填"}), 400
    if zoom is None:
        return jsonify({"error": "zoom 必填"}), 400

    try:
        lat_f = float(lat)
        lng_f = float(lng)
    except ValueError:
        return jsonify({"error": "lat/lng 必须是数字"}), 400
    try:
        zoom_val = int(zoom)
    except ValueError:
        return jsonify({"error": "zoom 必须是整数"}), 400
    if not (1 <= zoom_val <= 17):
        return jsonify({"error": "zoom 需在 1-17 之间"}), 400

    # 格式化经纬度到 6 位小数
    lng_str = f"{lng_f:.6f}"
    lat_str = f"{lat_f:.6f}"

    # 校验 scale
    scale_val = "2" if scale not in ("1", "2") else scale

    # 校验 size（最大 1024*1024）
    def _valid_size(raw: str) -> str:
        if "*" not in raw:
            return "750*300"
        w_str, h_str = raw.split("*", 1)
        try:
            w = min(1024, max(1, int(w_str)))
            h = min(1024, max(1, int(h_str)))
            return f"{w}*{h}"
        except ValueError:
            return "750*300"

    size_val = _valid_size(size)

    query = {
        "location": f"{lng_str},{lat_str}",
        "zoom": zoom_val,
        "size": size_val,
        "scale": scale_val,
        "key": AMAP_API_KEY,
        "traffic": "1" if traffic == "1" else "0",
    }

    if markers:
        query["markers"] = markers
    else:
        query["markers"] = f"mid,,A:{lng_str},{lat_str}"

    url = f"https://restapi.amap.com/v3/staticmap?{urlencode(query)}"
    try:
        resp = requests.get(url, timeout=8)
        resp.raise_for_status()
        content_type = resp.headers.get("Content-Type", "image/png")
        return Response(resp.content, status=resp.status_code, content_type=content_type)
    except requests.RequestException as exc:
        return jsonify({"error": f"获取静态地图失败: {exc}"}), 502


if __name__ == "__main__":
    _init_db()
    app.run(host="0.0.0.0", port=5000, debug=True)
