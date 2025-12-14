const form = document.getElementById("query-form");
const cityField = document.getElementById("city");
const submitBtn = document.getElementById("submit-btn");
const resetBtn = document.getElementById("reset-btn");
const errorBox = document.getElementById("error");

const cityNameEl = document.getElementById("city-name");
const reportTimeEl = document.getElementById("report-time");
const cachedFlagEl = document.getElementById("cached-flag");
const currentTempEl = document.getElementById("current-temp");
const currentWeatherEl = document.getElementById("current-weather");
const currentHumidityEl = document.getElementById("current-humidity");
const currentWindEl = document.getElementById("current-wind");
const forecastListEl = document.getElementById("forecast-list");

const tempCanvas = document.getElementById("temp-chart");
const mapImg = document.getElementById("city-map");

const WEEK_MAP = {
  "1": "星期一",
  "2": "星期二",
  "3": "星期三",
  "4": "星期四",
  "5": "星期五",
  "6": "星期六",
  "7": "星期日",
};

function setLoading(isLoading) {
  submitBtn.disabled = isLoading;
  submitBtn.textContent = isLoading ? "查询中..." : "查询";
}

function showError(message) {
  errorBox.hidden = false;
  errorBox.textContent = message;
}

function clearError() {
  errorBox.hidden = true;
  errorBox.textContent = "";
}

function resetView() {
  cityField.value = "";
  cityNameEl.textContent = "-";
  reportTimeEl.textContent = "-";
  cachedFlagEl.textContent = "否";
  currentTempEl.textContent = "-- °C";
  currentWeatherEl.textContent = "-";
  currentHumidityEl.textContent = "-";
  currentWindEl.textContent = "-";
  forecastListEl.innerHTML = "";
  clearCanvas(tempCanvas);
  clearMap();
  clearError();
}

function fetchWeather(city) {
  const params = new URLSearchParams({ city });
  return fetch(`/api/weather?${params.toString()}`).then(async (resp) => {
    const payload = await resp.json();
    if (!resp.ok) throw new Error(payload.error || "接口调用失败");
    return payload;
  });
}

function renderForecastList(items) {
  forecastListEl.innerHTML = "";
  if (!items || !items.length) {
    const li = document.createElement("li");
    li.className = "forecast-item";
    li.textContent = "暂无预报数据";
    forecastListEl.appendChild(li);
    return;
  }

  items.slice(0, 5).forEach((item) => {
    const li = document.createElement("li");
    li.className = "forecast-item";
    const weekText = WEEK_MAP[item.week] || `周${item.week || "-"}`;
    li.innerHTML = `
      <span>${item.date} · ${weekText}</span>
      <span>${item.dayTemp}℃ / ${item.nightTemp}℃ · ${item.dayWeather}</span>
    `;
    forecastListEl.appendChild(li);
  });
}

function renderData(data) {
  cityNameEl.textContent = data.city || "-";
  reportTimeEl.textContent = data.reportTime || "-";
  cachedFlagEl.textContent = data.cached ? "是" : "否";

  const live = data.live || {};
  currentTempEl.textContent = live.temperature ? `${live.temperature} °C` : "-- °C";
  currentWeatherEl.textContent = live.weather || "-";
  currentHumidityEl.textContent = live.humidity ? `湿度 ${live.humidity}%` : "-";
  const windDir = live.windDirection || "-";
  const windPower = live.windPower || "-";
  currentWindEl.textContent = `风向 ${windDir} · 风力 ${windPower}`;

  renderForecastList(data.forecast);
  drawTempChart(tempCanvas, data.forecast);
  updateMap(data.location);
}

function clearCanvas(canvas) {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
}

function setupCanvas(canvas, cssHeight) {
  const dpr = window.devicePixelRatio || 1;
  const width = canvas.clientWidth;
  const height = cssHeight || canvas.clientHeight;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  return { ctx, width, height };
}

function drawTempChart(canvas, items) {
  clearCanvas(canvas);
  if (!items || !items.length) return;
  const { ctx, width, height } = setupCanvas(canvas, 220);
  // 增加上下内边距，避免文字贴近网格线
  const padding = { top: 32, right: 20, bottom: 44, left: 40 };

  const xs = items.map((_, idx) => idx);
  const dayTemps = items.map((i) => Number.parseFloat(i.dayTemp));
  const nightTemps = items.map((i) => Number.parseFloat(i.nightTemp));
  const all = [...dayTemps, ...nightTemps].filter((n) => !Number.isNaN(n));
  const min = Math.min(...all) - 2;
  const max = Math.max(...all) + 2;

  const innerW = width - padding.left - padding.right;
  const innerH = height - padding.top - padding.bottom;
  ctx.font = "12px Manrope, sans-serif";

  const toX = (i) =>
    padding.left + (innerW * (xs[i] - xs[0])) / Math.max(xs.length - 1, 1);
  const toY = (v) => padding.top + innerH - ((v - min) / (max - min)) * innerH;

  ctx.lineWidth = 1;
  ctx.strokeStyle = "#e5e7eb";
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const y = padding.top + (innerH / 4) * i;
    ctx.moveTo(padding.left, y);
    ctx.lineTo(width - padding.right, y);
  }
  ctx.stroke();

  drawSmoothLine(ctx, items, dayTemps, toX, toY, "#1f8eed", "白天");
  drawSmoothLine(ctx, items, nightTemps, toX, toY, "#3ac7c2", "夜间");

  drawXAxis(ctx, items, toX, height - padding.bottom + 18);
}

function drawSmoothLine(ctx, items, values, toX, toY, color, label) {
  ctx.lineWidth = 2;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.beginPath();
  values.forEach((v, idx) => {
    const x = toX(idx);
    const y = toY(v);
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  values.forEach((v, idx) => {
    const x = toX(idx);
    const y = toY(v);
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillText(`${v}°`, x - 12, y - 14);
  });

  ctx.fillStyle = "#6b7280";
  ctx.fillText(label, toX(0), toY(values[0]) - 24);
}

function drawXAxis(ctx, items, toX, y) {
  ctx.fillStyle = "#6b7280";
  ctx.font = "12px Manrope, sans-serif";
  items.forEach((item, idx) => {
    const text = item.date.slice(5);
    ctx.fillText(text, toX(idx) - 14, y);
  });
}

function updateMap(location) {
  if (!location || location.lat === undefined || location.lng === undefined) {
    clearMap();
    return;
  }
  const params = new URLSearchParams({
    lat: location.lat,
    lng: location.lng,
    zoom: 8, // 城市级缩放
    size: "750*300",
    scale: "2",
    traffic: "0",
  });
  mapImg.src = `/api/static-map?${params.toString()}`;
  mapImg.alt = `静态地图：${location.lng}, ${location.lat}`;
}

function clearMap() {
  mapImg.src = "";
  mapImg.alt = "静态地图";
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  clearError();
  setLoading(true);
  try {
    const city = cityField.value.trim();
    if (!city) {
      showError("请输入城市名");
      setLoading(false);
      return;
    }
    const data = await fetchWeather(city);
    renderData(data);
  } catch (err) {
    showError(err.message);
    clearMap();
  } finally {
    setLoading(false);
  }
});

resetBtn.addEventListener("click", () => resetView());

// 页面打开随机加载一个城市
window.addEventListener("DOMContentLoaded", async () => {
  try {
    const resp = await fetch("/api/random-weather");
    const data = await resp.json();
    if (resp.ok) {
      renderData(data);
    }
  } catch (err) {
    console.error(err);
  }
});
