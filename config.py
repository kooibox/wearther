import os

AMAP_API_KEY = os.getenv("AMAP_API_KEY", "1eae90982b2863bedb112b2557087efd")
# Default to 2 minutes unless overridden.
CACHE_TTL_SECONDS = int(os.getenv("WEATHER_CACHE_TTL", "120"))
