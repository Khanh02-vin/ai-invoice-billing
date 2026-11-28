#!/usr/bin/env bash
# Deploy Quanh Ta lên 1 server tự chủ: 1 domain, Docker Compose + Caddy tự lấy
# cert Let's Encrypt. Không Tailscale, không tunnel, không dịch vụ bên thứ ba.
#
# Chạy 1 lần trên VPS mới sau khi clone:
#   chmod +x scripts/deploy.sh && sudo ./scripts/deploy.sh yourdomain.com
#
# Yêu cầu trước: DNS đã trỏ domain về IP máy này, port 80/443 đã mở.
set -euo pipefail

DOMAIN="${1:-}"
if [ -z "$DOMAIN" ]; then
  echo "Usage: sudo $0 yourdomain.com"
  exit 1
fi

# 0. DNS phải trỏ đúng máy này, nếu không Let's Encrypt sẽ không cấp cert.
if command -v dig >/dev/null 2>&1; then
  RESOLVED=$(dig +short "$DOMAIN" A | tail -1)
  PUBLIC_IP=$(curl -fsS --max-time 5 https://api.ipify.org || true)
  if [ -n "$RESOLVED" ] && [ -n "$PUBLIC_IP" ] && [ "$RESOLVED" != "$PUBLIC_IP" ]; then
    echo "CẢNH BÁO: $DOMAIN trỏ $RESOLVED nhưng IP máy này là $PUBLIC_IP."
    echo "Sửa bản ghi A trước khi chạy lại (Let's Encrypt cần trỏ đúng)."
    exit 1
  fi
fi

# 1. .env production: sinh secret thật + trỏ domain (không ghi đè .env đã có)
cp -n .env.example .env
SECRET=$(python3 -c 'import secrets, string; a=string.ascii_letters+string.digits; print("".join(secrets.choice(a) for _ in range(64)))')
DOMAIN="$DOMAIN" SECRET="$SECRET" python3 - <<'PY'
import os, re

domain, secret = os.environ["DOMAIN"], os.environ["SECRET"]
text = open(".env").read()

# Thay cả dòng (kể cả bản đang bị comment) để không còn secret mặc định.
def setv(key, value):
    global text
    pattern = rf"^#?\s*{key}=.*$"
    if re.search(pattern, text, flags=re.M):
        text = re.sub(pattern, f"{key}={value}", text, count=1, flags=re.M)
    else:
        text += f"\n{key}={value}\n"

setv("JWT_SECRET", secret)
setv("APP_ENV", "production")
setv("APP_DEBUG", "0")
setv("APP_URL", f"https://{domain}")
# Origin của app di động, KHÔNG phải domain web:
#   https://localhost     — Capacitor Android (androidScheme mặc định = https)
#   capacitor://localhost — Capacitor iOS
# Thiếu hai dòng này thì APK cài xong sẽ bị CORS chặn ở mọi request API.
setv("CORS_ORIGINS", f"https://{domain},https://localhost,capacitor://localhost")
setv("SITE_ADDRESS", domain)
open(".env", "w").write(text)
print("Đã set JWT_SECRET, APP_ENV=production, APP_URL, CORS_ORIGINS, SITE_ADDRESS")
PY

# 2. Build + chạy (Caddy tự xin cert HTTPS). Chỉ backend Rust + Caddy.
docker compose -f compose.prod.yml up -d --build

echo "=== Kiểm tra ==="
for _ in $(seq 1 30); do
  if curl -fsS --max-time 5 "https://$DOMAIN/health" >/dev/null 2>&1; then
    echo "✅ https://$DOMAIN/health trả 200 — app đã chạy."
    echo "Mở https://$DOMAIN, đăng ký tài khoản → ghi khoản chi đầu tiên."
    exit 0
  fi
  sleep 2
done

echo "Chưa thấy HTTPS trả lời. Xem log: docker compose -f compose.prod.yml logs frontend"
exit 1
