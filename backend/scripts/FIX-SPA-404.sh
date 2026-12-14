#!/usr/bin/env bash
set -euo pipefail

WEBROOT=""
for d in /home/azmoonik/public_html /home/azmoonik/www /home/azmoonik/project/dist; do
  if [ -d "$d" ] && [ -f "$d/index.html" ]; then WEBROOT="$d"; break; fi
done
if [ -z "$WEBROOT" ]; then
  echo "public_html/index.html پیدا نشد"
  exit 1
fi
echo "WEBROOT=$WEBROOT"

# اسکریپت کلادفلر را با JS خالی جایگزین کن تا HTML برنگردد
mkdir -p "$WEBROOT/cdn-cgi/challenge-platform/scripts/jsd"
printf ';\n' > "$WEBROOT/cdn-cgi/challenge-platform/scripts/jsd/main.js"

cat > "$WEBROOT/.htaccess" <<'HT'
Options -Indexes
DirectoryIndex index.html
DirectorySlash Off

<IfModule mod_headers.c>
  Header always set X-Content-Type-Options "nosniff"
  Header always set X-Frame-Options "SAMEORIGIN"
  Header always set Referrer-Policy "strict-origin-when-cross-origin"
  Header always set Strict-Transport-Security "max-age=15552000; includeSubDomains"
  Header always set X-XSS-Protection "0"
  Header always set Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=()"
</IfModule>

RewriteEngine On
RewriteBase /

RewriteCond %{REQUEST_FILENAME} -f
RewriteRule ^ - [L]

RewriteRule ^cdn-cgi/ - [R=404,L]

RewriteCond %{REQUEST_URI} \.(js|mjs|css|map|png|jpe?g|webp|gif|svg|ico|woff2?|ttf|eot)$ [NC]
RewriteRule ^ - [R=404,L]

RewriteCond %{REQUEST_URI} ^/cgi-bin/ [NC,OR]
RewriteCond %{REQUEST_URI} ^/\.well-known/
RewriteRule ^ - [L]

RewriteRule ^index\.html$ - [L]
RewriteCond %{REQUEST_FILENAME} !-f
RewriteRule ^ /index.html [L]
HT
echo "wrote $WEBROOT/.htaccess"

# اگر اسکریپت کلادفلر هنوز داخل index.html تزریق شده، حذفش کن
if grep -q 'cdn-cgi/challenge-platform' "$WEBROOT/index.html"; then
  python3 - <<PY
from pathlib import Path
p = Path("$WEBROOT/index.html")
t = p.read_text(encoding="utf-8", errors="ignore")
import re
t2 = re.sub(r"<script>\(function\(\)\{function c\(\).*?</script>", "", t, flags=re.S)
p.write_text(t2, encoding="utf-8")
print("stripped cloudflare script from index.html")
PY
fi

for name in login logout register verify forgot-password reset-password select-role admin about terms privacy blog contact faq app student teacher university dashboard panel home; do
  mkdir -p "$WEBROOT/$name"
  cp -f "$WEBROOT/index.html" "$WEBROOT/$name/index.html"
done
mkdir -p "$WEBROOT/app/take-class-exam"
cp -f "$WEBROOT/index.html" "$WEBROOT/app/take-class-exam/index.html"

echo "DONE. Ctrl+F5 بزنید."
