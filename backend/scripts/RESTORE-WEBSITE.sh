#!/usr/bin/env bash
# بازگرداندن صفحه اصلی آزمونیک به‌جای فهرست پوشه‌های LiteSpeed
set -euo pipefail

WEBROOT=""
for d in /home/azmoonik/public_html /home/azmoonik/www /home/azmoonik/project/dist; do
  if [ -d "$d" ]; then WEBROOT="$d"; break; fi
done
if [ -z "$WEBROOT" ]; then
  echo "public_html پیدا نشد"
  exit 1
fi
echo "WEBROOT=$WEBROOT"

cat > "$WEBROOT/.htaccess" <<'HT'
Options -Indexes
DirectoryIndex index.html
DirectorySlash Off

ErrorDocument 404 /index.html

RewriteEngine On
RewriteBase /

RewriteCond %{REQUEST_FILENAME} -f
RewriteRule ^ - [L]

RewriteCond %{REQUEST_URI} ^/cgi-bin/ [NC,OR]
RewriteCond %{REQUEST_URI} ^/\.well-known/
RewriteRule ^ - [L]

RewriteRule ^index\.html$ - [L]
RewriteRule ^ /index.html [L]
HT
echo "wrote $WEBROOT/.htaccess"

# پوشه‌های خالی همنام مسیرهای SPA باعث 404 لایک‌اسپید می‌شوند
for name in login logout admin app dashboard register verify select-role panel home about terms privacy blog contact faq; do
  if [ -d "$WEBROOT/$name" ] && [ ! -f "$WEBROOT/$name/index.html" ]; then
    echo "removing leftover dir $WEBROOT/$name"
    rm -rf "$WEBROOT/$name"
  fi
done

SRC=""
for d in /home/azmoonik/project /home/azmoonik/frontend; do
  if [ -f "$d/package.json" ]; then SRC="$d"; break; fi
done

if [ -n "$SRC" ]; then
  echo "building frontend in $SRC"
  cd "$SRC"
  if [ -f package.json ]; then
    npm run build
  fi
  if [ -d "$SRC/dist" ] && [ -f "$SRC/dist/index.html" ]; then
    cp -a "$SRC/dist/." "$WEBROOT/"
    echo "copied dist -> $WEBROOT"
  else
    echo "dist/index.html ساخته نشد. خروجی npm run build را ببینید."
  fi
else
  echo "سورس فرانت پیدا نشد"
fi

if [ -f "$WEBROOT/index.html" ]; then
  echo "OK index.html موجود است"
  ls -l "$WEBROOT/index.html" "$WEBROOT/.htaccess"
else
  echo "FAIL: هنوز index.html در $WEBROOT نیست"
  ls -la "$WEBROOT" | head
  exit 1
fi

echo "DONE. https://azmoonik.ir را با Ctrl+F5 باز کنید."
