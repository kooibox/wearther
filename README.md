# 天气查询与可视化

一个简洁的天气查询页面，调用高德天气 API，通过城市名获取实时天气与未来预报，并以内存缓存提升访问效率。页面提供两张自绘 Canvas 图表：温度曲线以及日夜温差条形图，风格清晰、优雅。

## 快速开始
1. 安装依赖
   ```bash
   python -m venv .venv
   .venv\Scripts\activate
   pip install -r requirements.txt
   ```
2. 设置环境变量（需先在高德开放平台获取 key），后端从 `config.py` 读取
   ```bash
   set AMAP_API_KEY=你的key
   # 可选：缓存时长，秒，默认 120
   set WEATHER_CACHE_TTL=120
   # 可选：数据库文件路径
   set DB_PATH=weather.db
   ```
3. 运行
   ```bash
   python app.py
   ```
   打开 http://localhost:5000 查看页面。

## 功能概览
- 仅支持城市名查询（不再需要 adcode），后端 `/api/weather` 聚合实时 + 预报数据并缓存。
- 轻量可视化：纯 Canvas 绘制温度曲线，地图使用高德静态地图 API 定位到查询城市。
- 缓存历史：最近查询的 5 个城市缓存在内存，可在 `/history` 页面查看列表与聚合折线；`/api/history` 提供数据接口。
- 数据持久化：SQLite (`weather.db`) 按时间戳归档历史天气数据；新增 `/api/history/query` 支持“城市 + 日期(YYYY-MM-DD)”查询历史记录。
- 随机展示：页面加载时随机展示一个城市的天气（来自缓存或预设城市池）。
- 健康检查：`/healthz`。

## Docker 运行
```bash
docker build -t weather-app .
docker run -e AMAP_API_KEY=1eae90982b2863bedb112b2557087efd -p 5000:5000 weather-app

docker run -d --name weather \
  -e AMAP_API_KEY=1eae90982b2863bedb112b2557087efd \
  -e DB_PATH=/data/weather.db \
  -p 5001:5000 \
  -v /opt/weather-data:/data \
  weather-app
```

## 部署提示
- 默认缓存 2 分钟，可通过 `WEATHER_CACHE_TTL` 调整。
- 如需暴露到 80 端口，可使用 Nginx 反代到 Flask（示例：转发到 `http://127.0.0.1:5000`，开启 gzip 与静态缓存）。
# wearther
# wearther
