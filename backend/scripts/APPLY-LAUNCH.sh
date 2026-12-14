#!/usr/bin/env bash
# آماده‌سازی لانچ روی سرور artin — این اسکریپت را بعد از کپی فایل‌های جدید اجرا کنید.
set -euo pipefail

BACKEND="${BACKEND:-/home/azmoonik/backend}"
PROJECT="${PROJECT:-/home/azmoonik/project}"
WEBROOT="${WEBROOT:-/home/azmoonik/public_html}"

echo "==> بررسی NODE_ENV"
if [ "${NODE_ENV:-}" != "production" ]; then
  echo "هشدار: NODE_ENV الان production نیست. در ecosystem PM2 یا .env بک‌اند این را بگذارید:"
  echo "  NODE_ENV=production"
  echo "  JSON_BODY_LIMIT=2mb"
  echo "  DB_POOL_MAX=10"
  echo "  MAX_EXPENSIVE_CONCURRENCY=8"
  echo "  MAX_EXPENSIVE_CONCURRENCY_PER_IP=2"
fi

if [ -f "$BACKEND/server.js" ]; then
  echo "==> ری‌استارت بک‌اند"
  (cd "$BACKEND" && node -c server.js)
  pm2 restart azmoonik-backend --update-env || true
fi

if [ -f "$PROJECT/package.json" ]; then
  echo "==> بیلد فرانت"
  (cd "$PROJECT" && npm run build)
  if [ -d "$PROJECT/dist" ] && [ -d "$WEBROOT" ]; then
    cp -a "$PROJECT/dist/." "$WEBROOT/"
  fi
fi

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
if [ -x "$SCRIPT_DIR/FIX-SPA-404.sh" ]; then
  bash "$SCRIPT_DIR/FIX-SPA-404.sh"
elif [ -x "$BACKEND/scripts/FIX-SPA-404.sh" ]; then
  bash "$BACKEND/scripts/FIX-SPA-404.sh"
fi

echo "DONE. Ctrl+F5 بزنید. لاگ: pm2 logs azmoonik-backend --lines 80"
echo "سلامت API: curl -sS https://api.azmoonik.ir/api/health"
