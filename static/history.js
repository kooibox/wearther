const listEl = document.getElementById("history-list");
const emptyEl = document.getElementById("history-empty");
const chartCanvas = document.getElementById("history-chart");
const queryForm = document.getElementById("history-query-form");
const qCity = document.getElementById("q-city");
const qDate = document.getElementById("q-date");
const queryError = document.getElementById("history-error");
const queryResults = document.getElementById("history-results");

async function loadHistory() {
  const resp = await fetch("/api/history");
  const data = await resp.json();
  renderList(data.items || []);
  renderChart(data.items || []);
}

function renderList(items) {
  listEl.innerHTML = "";
  if (!items.length) {
    emptyEl.hidden = false;
    return;
  }
  emptyEl.hidden = true;

  items.forEach((item) => {
    const live = item.live || {};
    const forecast = (item.forecast || [])[0] || {};
    const weekMap = {
      "1": "星期一",
      "2": "星期二",
      "3": "星期三",
      "4": "星期四",
      "5": "星期五",
      "6": "星期六",
      "7": "星期日",
    };
    const weekText = weekMap[forecast.week] || `周${forecast.week || "-"}`;

    const card = document.createElement("div");
    card.className = "card history-card";
    card.innerHTML = `
      <div class="history-card__head">
        <div>
          <p class="label">城市</p>
          <h3>${item.city || "-"}</h3>
          <p class="meta">报告：${item.reportTime || "-"}</p>
        </div>
        <div class="tag">${live.temperature ? `${live.temperature}°C` : "--"} · ${live.weather || "-"}</div>
      </div>
      <p class="meta">湿度：${live.humidity ? `${live.humidity}%` : "-"}</p>
      <p class="meta">首日预报：${forecast.date || "-"} · ${weekText} · ${forecast.dayTemp || "-"}℃ / ${forecast.nightTemp || "-"}℃</p>
    `;
    listEl.appendChild(card);
  });
}

function renderChart(items) {
  clearCanvas(chartCanvas);
  if (!items.length) return;

  const { ctx, width, height } = setupCanvas(chartCanvas, 240);
  const padding = { top: 20, right: 20, bottom: 40, left: 50 };
  const innerW = width - padding.left - padding.right;
  const innerH = height - padding.top - padding.bottom;

  const pairs = items.map((item) => {
    const first = (item.forecast || [])[0] || {};
    return {
      city: item.city || "-",
      day: Number.parseFloat(first.dayTemp),
      night: Number.parseFloat(first.nightTemp),
    };
  });

  const temps = pairs.flatMap((p) => [p.day, p.night]).filter((n) => !Number.isNaN(n));
  if (!temps.length) return;
  const min = Math.min(...temps) - 2;
  const max = Math.max(...temps) + 2;

  const toX = (idx) => {
    if (pairs.length === 1) return padding.left + innerW / 2;
    return padding.left + (innerW * idx) / (pairs.length - 1);
  };
  const toY = (v) => padding.top + innerH - ((v - min) / (max - min)) * innerH;

  ctx.strokeStyle = "#e5e7eb";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padding.left, padding.top + innerH);
  ctx.lineTo(width - padding.right, padding.top + innerH);
  ctx.stroke();

  ctx.font = "12px Manrope, sans-serif";
  drawLine(ctx, pairs.map((p) => p.day), toX, toY, "#1f8eed", "白天");
  drawLine(ctx, pairs.map((p) => p.night), toX, toY, "#3ac7c2", "夜间");

  ctx.fillStyle = "#6b7280";
  pairs.forEach((p, idx) => {
    ctx.fillText(p.city, toX(idx) - 14, height - 14);
  });
}

function clearCanvas(canvas) {
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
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

function drawLine(ctx, values, toX, toY, color, label) {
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
  });

  ctx.fillText(label, toX(0), toY(values[0]) - 10);
}

loadHistory();

queryForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  queryError.hidden = true;
  queryResults.innerHTML = "";
  try {
    const city = qCity.value.trim();
    const date = qDate.value;
    if (!city || !date) {
      queryError.textContent = "请输入城市和日期";
      queryError.hidden = false;
      return;
    }
    const resp = await fetch(`/api/history/query?city=${encodeURIComponent(city)}&date=${encodeURIComponent(date)}`);
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || "查询失败");
    renderQueryResults(data.items || []);
  } catch (err) {
    queryError.textContent = err.message;
    queryError.hidden = false;
  }
});

function renderQueryResults(items) {
  queryResults.innerHTML = "";
  if (!items.length) {
    const div = document.createElement("div");
    div.className = "notice";
    div.textContent = "没有对应日期的记录";
    queryResults.appendChild(div);
    return;
  }

  items.forEach((item) => {
    const live = item.live || {};
    const card = document.createElement("div");
    card.className = "card history-card";
    const ts = item.fetched_at ? new Date(item.fetched_at * 1000).toLocaleString() : "";
    card.innerHTML = `
      <div class="history-card__head">
        <div>
          <p class="label">城市</p>
          <h3>${item.city || "-"}</h3>
          <p class="meta">记录时间：${ts}</p>
        </div>
        <div class="tag">${live.temperature ? `${live.temperature}°C` : "--"} · ${live.weather || "-"}</div>
      </div>
      <p class="meta">湿度：${live.humidity ? `${live.humidity}%` : "-"}</p>
    `;
    queryResults.appendChild(card);
  });
}
