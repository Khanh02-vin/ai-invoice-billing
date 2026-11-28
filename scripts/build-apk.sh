#!/usr/bin/env bash
# Build APK từ app web hiện tại.
#
# Backend phải là HTTPS thật (WebView không cho gọi HTTP từ trang https).
# Trước khi build, đặt địa chỉ backend public:
#
#   export VITE_API_BASE=https://quanhta.example.com
#   ./scripts/build-apk.sh              # bản debug, cài thử ngay
#   ./scripts/build-apk.sh --release    # bản phát hành, cần keystore (xem dưới)
#
# APK debug:   frontend/android/app/build/outputs/apk/debug/app-debug.apk
# APK release: frontend/android/app/build/outputs/apk/release/app-release.apk
#
# Bản release cần keystore cố định — tạo một lần bằng:
#   ./scripts/create-release-keystore.sh
set -euo pipefail
cd "$(dirname "$0")/.."
export JAVA_HOME="${JAVA_HOME:-/home/khanh/androidsdk/jdk-21.0.5+11}"
export ANDROID_HOME="${ANDROID_HOME:-/home/khanh/androidsdk}"
export PATH="$JAVA_HOME/bin:$PATH"

RELEASE=0
[ "${1:-}" = "--release" ] && RELEASE=1

if [ "$RELEASE" = "1" ] && [ ! -f frontend/android/keystore.properties ]; then
  echo "Chưa có frontend/android/keystore.properties."
  echo "Chạy trước: ./scripts/create-release-keystore.sh"
  exit 1
fi

API_BASE="${VITE_API_BASE:-}"
if [ -z "$API_BASE" ]; then
  echo "LỖI: chưa đặt VITE_API_BASE. APK sẽ không gọi được backend."
  echo "  VITE_API_BASE=https://<domain-thật> $0 ${1:-}"
  exit 1
fi

echo "==> Build web (VITE_API_BASE='${API_BASE}')"
VITE_API_BASE="$API_BASE" npm --prefix frontend run build

echo "==> Đồng bộ web vào project Android"
# cap phải chạy trong frontend/ (nơi có capacitor.config.ts) — chạy từ gốc repo
# thì Capacitor không thấy platform android.
(cd frontend && npx cap sync android)

cd frontend/android
if [ "$RELEASE" = "1" ]; then
  echo "==> Gradle assembleRelease (ký bằng keystore cố định)"
  ./gradlew assembleRelease --no-daemon
  OUT="app/build/outputs/apk/release/app-release.apk"
else
  echo "==> Gradle assembleDebug"
  ./gradlew assembleDebug --no-daemon
  OUT="app/build/outputs/apk/debug/app-debug.apk"
fi

echo
echo "APK: frontend/android/$OUT"
ls -lh "$OUT"
if [ "$RELEASE" = "1" ]; then
  "$ANDROID_HOME/build-tools/34.0.0/apksigner" verify --print-certs "$OUT" | head -4
fi
